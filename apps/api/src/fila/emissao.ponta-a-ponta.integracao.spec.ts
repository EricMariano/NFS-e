import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { notas, prestadores } from '../db/schema.js';
import { EmissorClient } from '../emissor/emissor.client.js';
import { NotasModule } from '../notas/notas.module.js';
import { PreviaIbsCbsService } from '../notas/previa-ibs-cbs.service.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import { SimplesModule } from '../simples/simples.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { NOME_FILA_EMISSAO, lerConfigFila, type JobEmissao } from './config.js';
import { ConsumidorEmissao } from './consumidor-emissao.js';
import { ProcessadorEmissaoNfse } from './processador-emissao.nfse.js';
import { PublicadorOutbox } from './publicador-outbox.js';
import { calculadoraFalsa, emissorFalso, emitidaFalsa } from './servidores-falsos.js';

/**
 * Ponta a ponta local: API HTTP real, outbox, publicador, fila BullMQ (Redis), worker com o processador de emissão
 * em processo e EMISSOR FALSO (nunca o real: o real transmitiria para a Sefin de produção restrita; isso é a F7.3).
 * Pulado se Postgres ou Redis não responderem.
 */
const config = lerConfigFila();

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
const esperar = async (cond: () => Promise<boolean>, ms = 15_000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

describe('emissão ponta a ponta (API + outbox + fila + worker + emissor falso)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let emissor: Awaited<ReturnType<typeof emissorFalso>>;
  let calculadora: Awaited<ReturnType<typeof calculadoraFalsa>>;
  let processador: ProcessadorEmissaoNfse;
  const abertos: { close: () => Promise<unknown> }[] = [];
  let prefixo = '';
  let seq = 0;

  beforeAll(async () => {
    noAr = (await postgresDisponivel()) && (await redisDisponivel());
    if (!noAr) return;
    emissor = await emissorFalso();
    calculadora = await calculadoraFalsa();
    const configFalsa = new ConfigService({ EMISSOR_URL: emissor.url, CALCULADORA_SIMPLES_URL: calculadora.url });
    banco = await criarBancoTeste();
    const regular = { classificacoesCbsIbs: async () => [{ codigo: '000001', descricao: 'D', descricaoTratamentoTributario: 'T', exigeGrupoDesoneracao: false, percentualReducaoCbs: '0.0', percentualReducaoIbsUf: '0.0', percentualReducaoIbsMun: '0.0', tiposDfeClassificacao: [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }] }], nbsLista: async () => [], nbsAplicaveis: async () => [], classificacoesPorNbs: async () => [] };
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule, TomadoresModule, SimplesModule, NotasModule],
    })
      .overrideProvider(CalculadoraRegularClient).useValue(regular)
      .overrideProvider(CalculadoraSimplesClient).useValue(new CalculadoraSimplesClient(configFalsa))
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
    processador = new ProcessadorEmissaoNfse(banco.db, new EmissorClient(configFalsa), modulo.get(PreviaIbsCbsService), modulo.get(AliquotaEfetivaService));
  });
  afterEach(async () => {
    for (const a of abertos.splice(0).reverse()) await a.close().catch(() => undefined);
    if (prefixo) {
      const q = new Queue(NOME_FILA_EMISSAO, { connection: config.redis, prefix: prefixo });
      await q.obliterate({ force: true }).catch(() => undefined);
      await q.close();
    }
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
    await emissor?.fechar();
    await calculadora?.fechar();
  });

  const subirWorker = (p: Pick<ProcessadorEmissaoNfse, 'processar' | 'aoEsgotarTentativas'> = processador) => {
    prefixo = `teste-${randomBytes(6).toString('hex')}`;
    const fila = new Queue<JobEmissao>(NOME_FILA_EMISSAO, { connection: config.redis, prefix: prefixo });
    const consumidor = new ConsumidorEmissao(p, { redis: config.redis, prefixo, concorrencia: 1 });
    const publicador = new PublicadorOutbox(banco.db, fila, { intervaloMs: 100, lote: 10 });
    abertos.push(fila, { close: () => consumidor.parar() }, { close: () => publicador.parar() });
    return { fila, consumidor, publicador };
  };

  async function chamar(caminho: string, o: { metodo?: string; corpo?: unknown; cookie?: string } = {}) {
    const r = await fetch(base + caminho, {
      method: o.metodo ?? 'GET',
      headers: { ...(o.corpo !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) },
      body: o.corpo !== undefined ? JSON.stringify(o.corpo) : undefined,
    });
    const t = await r.text();
    return { status: r.status, corpo: t ? (JSON.parse(t) as any) : undefined, headers: r.headers };
  }

  async function criarNotaPelaApi() {
    const r = await chamar('/auth/cadastro', { metodo: 'POST', corpo: { nomeConta: 'Conta', email: `pp${++seq}-${randomBytes(3).toString('hex')}@exemplo.com`, senha: 'senha-de-teste-123' } });
    const cookie = r.headers.getSetCookie()[0]!.split(';')[0]!;
    const cnpj = `${String(Date.now() % 1e8).padStart(8, '0')}0001`;
    const dv = (d: string) => { let s = 0; let p = 2; for (let i = d.length - 1; i >= 0; i--) { s += (d.charCodeAt(i) - 48) * p; p = p === 9 ? 2 : p + 1; } const m = s % 11; return String(m < 2 ? 0 : 11 - m); };
    const d1 = dv(cnpj);
    const cnpjValido = cnpj + d1 + dv(cnpj + d1);
    const p = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { cnpj: cnpjValido, razaoSocial: 'Acme Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III', atividadeSnPadrao: 9 } });
    expect(p.status).toBe(201);
    await banco.db.update(prestadores).set({ certificadoId: 'cert-teste', certificadoTitular: 'ACME', certificadoValidoAte: new Date('2030-01-01T00:00:00Z') }).where(eq(prestadores.id, p.corpo.id));
    const s = await chamar('/servicos', { metodo: 'POST', cookie, corpo: { prestadorId: p.corpo.id, descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301' } });
    await chamar(`/servicos/${s.corpo.id}/confirmar`, { metodo: 'POST', cookie });
    const t = await chamar('/tomadores', { metodo: 'POST', cookie, corpo: { tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda', endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' } } } });
    const n = await chamar('/notas', { metodo: 'POST', cookie, corpo: { prestadorId: p.corpo.id, servicoId: s.corpo.id, tomadorId: t.corpo.id, competencia: '2026-11-30', valorServico: '1500.00' } });
    expect(n.status).toBe(201);
    return { cookie, nota: n.corpo };
  }

  it('POST /notas → outbox → fila → worker → emissor falso → nota emitida (visível em GET /notas/:id)', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, nota } = await criarNotaPelaApi();
    expect(nota.status).toBe('enfileirada');
    emissor.estado.respostas = [emitidaFalsa(nota.idDps)];
    const w = subirWorker();
    await w.consumidor.iniciar();
    w.publicador.iniciar();
    expect(await esperar(async () => (await chamar(`/notas/${nota.id}`, { cookie })).corpo.status === 'emitida')).toBe(true);
    const lida = (await chamar(`/notas/${nota.id}`, { cookie })).corpo;
    expect(lida).toMatchObject({ status: 'emitida', numeroNfse: '77', sha256: 'a'.repeat(64) });
    expect(lida.ibsCbsPrevia).toMatchObject({ disponivel: false });
    expect(lida.ibsCbsOficial).toMatchObject({ totCIBS: { gCBS: { vCBS: '33.30' } } });
    expect(emissor.emissoes().filter((e) => e.corpo.dps.numero === nota.numero && e.corpo.dps.prestador.cnpj === lida.fotografia.prestador.cnpj)).toHaveLength(1);
  });

  it('o worker chama o hook de esgotamento: última tentativa falha e a nota vira erro', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, nota } = await criarNotaPelaApi();
    emissor.estado.respostas = [{ status: 502, corpo: { status: 'FALHA_TRANSITORIA' } }];
    const w = subirWorker();
    await w.consumidor.iniciar();
    // um job de uma tentativa só: a primeira falha já é a última
    await w.fila.add('emitir_nfse', { notaId: nota.id, contaId: 'x', idDps: nota.idDps }, { jobId: nota.idDps, attempts: 1 });
    expect(await esperar(async () => (await chamar(`/notas/${nota.id}`, { cookie })).corpo.status === 'erro')).toBe(true);
    const lida = (await banco.db.select().from(notas).where(eq(notas.id, nota.id)))[0]!;
    expect(lida.errosSefin).toMatchObject([{ codigo: 'EMISSAO_TENTATIVAS_ESGOTADAS' }]);
  });
});
