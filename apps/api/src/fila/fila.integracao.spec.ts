import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { Queue, Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoTeste, postgresDisponivel, urlBancoTeste, type BancoTeste } from '../db/banco-teste.js';
import { contas, notas, outbox, prestadores, servicos, tomadores } from '../db/schema.js';
import { CANAL_OUTBOX, NOME_FILA_EMISSAO, lerConfigFila, type JobEmissao } from './config.js';
import { ConsumidorEmissao } from './consumidor-emissao.js';
import { OuvinteOutbox } from './ouvinte-outbox.js';
import { ProcessadorEmissao } from './processador-emissao.js';
import { ProcessadorEmissaoPadrao } from './processador-emissao.padrao.js';
import { PublicadorOutbox } from './publicador-outbox.js';

const config = lerConfigFila();

/** True se o Redis responde PING (conexão TCP crua; pula os testes se não). */
function redisDisponivel(): Promise<boolean> {
  const { host, port } = config.redis as { host: string; port: number };
  return new Promise((resolve) => {
    const sock = connect({ host, port });
    const fim = (ok: boolean) => { sock.destroy(); resolve(ok); };
    sock.setTimeout(1500, () => fim(false));
    sock.on('error', () => fim(false));
    sock.on('connect', () => sock.write('PING\r\n'));
    sock.on('data', (d) => fim(d.toString().startsWith('+PONG')));
  });
}

const esperar = async (cond: () => Promise<boolean>, ms = 8000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

describe('fila de emissão (integração com Redis e Postgres)', () => {
  let noAr = false;
  let banco: BancoTeste;
  const abertos: { close: () => Promise<unknown> }[] = [];
  let prefixo = '';
  let seq = 0;

  beforeAll(async () => {
    noAr = (await postgresDisponivel()) && (await redisDisponivel());
    if (noAr) banco = await criarBancoTeste();
  });
  afterEach(async () => {
    // Fecha na ordem inversa da abertura: publicador e ouvinte antes da fila. Fechar a fila
    // primeiro deixava um `fila.add` em andamento pendurado e o `pub.parar()` nunca voltava.
    for (const a of abertos.splice(0).reverse()) await a.close().catch(() => undefined);
    if (prefixo) {
      // limpa as chaves do prefixo aleatório do teste
      const q = new Queue(NOME_FILA_EMISSAO, { connection: config.redis, prefix: prefixo });
      await q.obliterate({ force: true }).catch(() => undefined);
      await q.close();
    }
  });
  afterAll(async () => {
    await banco?.encerrar();
  });

  const novaFila = () => {
    prefixo = `teste-${randomBytes(6).toString('hex')}`;
    const fila = new Queue<JobEmissao>(NOME_FILA_EMISSAO, { connection: config.redis, prefix: prefixo });
    abertos.push(fila);
    return fila;
  };
  const publicador = (fila: Queue<JobEmissao>, lote = 50) => new PublicadorOutbox(banco.db, fila, { intervaloMs: 60_000, lote });
  const idDps = () => `DPS3550308211222333000181${String(++seq).padStart(5, '0')}${String(seq).padStart(15, '0')}`.slice(0, 45);
  const linha = async (id: string, payload: Partial<JobEmissao> = {}) => {
    const [o] = await banco.db.insert(outbox).values({ tipo: 'emitir_nfse', chaveAgregacao: id, payload: { notaId: 'n', contaId: 'c', idDps: id, ...payload } }).returning();
    return o!;
  };

  it('a mesma linha publicada duas vezes gera um só job', async (ctx) => {
    if (!noAr) ctx.skip();
    const fila = novaFila();
    const id = idDps();
    const o = await linha(id);
    const pub = publicador(fila);
    expect(await pub.publicarPendentes()).toBe(1);
    // simula falha entre o add e o commit: a linha volta a ficar pendente
    await banco.db.update(outbox).set({ publicadoEm: null }).where(eq(outbox.id, o.id));
    expect(await pub.publicarPendentes()).toBe(1);
    expect(await fila.getJobCounts('waiting', 'delayed', 'active')).toMatchObject({ waiting: 1 });
    const job = await fila.getJob(id);
    expect(job?.data).toMatchObject({ idDps: id });
    expect(job?.opts).toMatchObject({ attempts: 5, backoff: { type: 'exponential', delay: 5000 } });
    const [depois] = await banco.db.select().from(outbox).where(eq(outbox.id, o.id));
    expect(depois!.publicadoEm).not.toBeNull();
    // nada pendente: segunda chamada não publica nada
    expect(await pub.publicarPendentes()).toBe(0);
  });

  it('dois publicadores concorrentes não publicam em dobro', async (ctx) => {
    if (!noAr) ctx.skip();
    const fila = novaFila();
    const ids = Array.from({ length: 30 }, () => idDps());
    for (const id of ids) await linha(id);
    const adds: string[] = [];
    const espia = { add: async (nome: string, dados: JobEmissao, opts: { jobId: string }) => { adds.push(opts.jobId); await new Promise((r) => setTimeout(r, 5)); return fila.add(nome, dados, opts as never); } };
    const a = new PublicadorOutbox(banco.db, espia as never, { intervaloMs: 60_000, lote: 10 });
    const b = new PublicadorOutbox(banco.db, espia as never, { intervaloMs: 60_000, lote: 10 });
    let total = 0;
    while (true) {
      const [x, y] = await Promise.all([a.publicarPendentes(), b.publicarPendentes()]);
      total += x + y;
      if (x + y === 0) break;
    }
    expect(total).toBe(30);
    expect(adds).toHaveLength(30);
    expect(new Set(adds).size).toBe(30);
    expect((await fila.getJobCounts('waiting')).waiting).toBe(30);
  });

  it('erro ao enfileirar incrementa tentativas e grava o último erro; depois publica', async (ctx) => {
    if (!noAr) ctx.skip();
    const fila = novaFila();
    const id = idDps();
    const o = await linha(id);
    const quebrada = { add: async () => { throw new Error('redis fora do ar'); } };
    expect(await new PublicadorOutbox(banco.db, quebrada as never, { intervaloMs: 60_000, lote: 5 }).publicarPendentes()).toBe(0);
    const [r] = await banco.db.select().from(outbox).where(eq(outbox.id, o.id));
    expect(r).toMatchObject({ tentativas: 1, ultimoErro: 'redis fora do ar', publicadoEm: null });
    expect(await publicador(fila).publicarPendentes()).toBe(1);
    const [ok] = await banco.db.select().from(outbox).where(eq(outbox.id, o.id));
    expect(ok).toMatchObject({ tentativas: 1, ultimoErro: null });
    expect(ok!.publicadoEm).not.toBeNull();
  });

  it('NOTIFY acorda o publicador antes do intervalo', async (ctx) => {
    if (!noAr) ctx.skip();
    const fila = novaFila();
    const pub = publicador(fila); // intervalo de 60 s: só o NOTIFY explica a publicação rápida
    pub.iniciar();
    abertos.push({ close: () => pub.parar() });
    await new Promise((r) => setTimeout(r, 200)); // primeiro ciclo (vazio) já passou
    const canal = `outbox_teste_${randomBytes(4).toString('hex')}`;
    const ouvinte = new OuvinteOutbox(urlBancoTeste(), canal, () => pub.acordar());
    await ouvinte.iniciar();
    abertos.push({ close: () => ouvinte.parar() });
    const id = idDps();
    await linha(id);
    const pool = new Pool({ connectionString: urlBancoTeste(), max: 1 });
    abertos.push({ close: () => pool.end() });
    await pool.query('select pg_notify($1, $2)', [canal, id]);
    expect(await esperar(async () => (await fila.getJob(id)) !== undefined, 5000)).toBe(true);
    expect(CANAL_OUTBOX).toBe('outbox_novo');
  });

  it('o job chega ao processador e a nota vira processando', async (ctx) => {
    if (!noAr) ctx.skip();
    const fila = novaFila();
    const [conta] = await banco.db.insert(contas).values({ nome: 'c' }).returning();
    const [p] = await banco.db.insert(prestadores).values({ contaId: conta!.id, cnpj: '11222333000181', razaoSocial: 'R', codigoMunicipio: '3550308', email: 'a@a.com', anexoPadrao: 'III' }).returning();
    const [t] = await banco.db.insert(tomadores).values({ contaId: conta!.id, tipo: 'pj', cnpj: '99888777000161', nome: 'Cliente', logradouro: 'Rua', numero: '1', bairro: 'Centro', municipio: '3304557', cep: '20040020' } as never).returning();
    const [s] = await banco.db.insert(servicos).values({ contaId: conta!.id, prestadorId: p!.id, descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301' } as never).returning();
    const id = idDps();
    const [n] = await banco.db.insert(notas).values({
      contaId: conta!.id, prestadorId: p!.id, tomadorId: t!.id, servicoId: s!.id, competencia: '2026-11-30', valorServico: '100.00',
      descricao: 'Serviço de teste', dhEmi: new Date(), serie: 1, numero: 1, idDps: id, status: 'enfileirada', origem: 'manual', fotografia: {},
    } as never).returning();
    await linha(id, { notaId: n!.id, contaId: conta!.id });

    const processador: ProcessadorEmissao = new ProcessadorEmissaoPadrao(banco.db);
    const vistos: string[] = [];
    const consumidor = new ConsumidorEmissao(
      { processar: async (j) => { vistos.push(j.idDps); await processador.processar(j); } },
      { redis: config.redis, prefixo, concorrencia: 1 },
    );
    await consumidor.iniciar();
    abertos.push({ close: () => consumidor.parar() });
    expect(await publicador(fila).publicarPendentes()).toBe(1);
    expect(await esperar(async () => (await banco.db.select().from(notas).where(eq(notas.id, n!.id)))[0]!.status === 'processando')).toBe(true);
    expect(vistos).toEqual([id]);
  });

  it('job que falha é reenfileirado com backoff e esgota as tentativas', async (ctx) => {
    if (!noAr) ctx.skip();
    const fila = novaFila();
    const id = idDps();
    await fila.add('emitir_nfse', { notaId: 'n', contaId: 'c', idDps: id }, { jobId: id, attempts: 2, backoff: { type: 'exponential', delay: 50 } });
    let chamadas = 0;
    const w = new Worker(NOME_FILA_EMISSAO, async () => { chamadas++; throw new Error('transitório'); }, { connection: config.redis, prefix: prefixo });
    w.on('error', () => undefined);
    abertos.push(w);
    expect(await esperar(async () => (await fila.getJobCounts('failed')).failed === 1)).toBe(true);
    expect(chamadas).toBe(2);
  });
});
