import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { notas, outbox, prestadores, seriesDps } from '../db/schema.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { montarIdDps } from './id-dps.js';
import { NotasModule } from './notas.module.js';
import { NotasService } from './notas.service.js';

const nfse = [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }];
const calculadoraFalsa = {
  classificacoesCbsIbs: async () =>
    ['000001'].map((codigo) => ({
      codigo, descricao: 'D', descricaoTratamentoTributario: 'T', exigeGrupoDesoneracao: false,
      percentualReducaoCbs: '0.0', percentualReducaoIbsUf: '0.0', percentualReducaoIbsMun: '0.0', tiposDfeClassificacao: nfse,
    })),
  nbsLista: async () => [],
  nbsAplicaveis: async () => [],
  classificacoesPorNbs: async () => [],
};

/** CNPJ numérico válido e único por chamada: o Id da DPS é global (CNPJ + município + série + número). */
function cnpjNovo(): string {
  const base = `${String(++seqCnpj).padStart(8, '0')}0001`;
  const dv = (d: string) => {
    let soma = 0;
    let peso = 2;
    for (let i = d.length - 1; i >= 0; i--) {
      soma += (d.charCodeAt(i) - 48) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const r = soma % 11;
    return String(r < 2 ? 0 : 11 - r);
  };
  const d1 = dv(base);
  return base + d1 + dv(base + d1);
}
let seqCnpj = 10_000;
const prestadorValido = {  razaoSocial: 'Acme Tecnologia Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III' };
const servicoValido = { descricao: 'Desenvolvimento de software sob demanda', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301' };
const tomadorPj = {
  tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda',
  endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' } },
};
let seq = 0;

describe('notas (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let servicoNotas: NotasService;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule, TomadoresModule, NotasModule],
    })
      .overrideProvider(CalculadoraRegularClient)
      .useValue(calculadoraFalsa)
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
    servicoNotas = modulo.get(NotasService);
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
  });

  async function chamar(caminho: string, o: { metodo?: string; corpo?: unknown; cookie?: string } = {}) {
    const r = await fetch(base + caminho, {
      method: o.metodo ?? 'GET',
      headers: { ...(o.corpo !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) },
      body: o.corpo !== undefined ? JSON.stringify(o.corpo) : undefined,
    });
    const t = await r.text();
    return { status: r.status, corpo: t ? (JSON.parse(t) as any) : undefined };
  }
  async function novaConta() {
    const r = await fetch(base + '/auth/cadastro', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nomeConta: 'Conta', email: `n${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    return { cookie: r.headers.getSetCookie()[0]!.split(';')[0]! };
  }

  /** Conta com Prestador (certificado válido, gravado direto: o upload real é do emissor), Serviço confirmado e Tomador. */
  async function cenario(extra: { certificado?: 'ok' | 'sem' | 'vencido'; confirmar?: boolean; serieDps?: number; cnpj?: string } = {}) {
    const { cookie } = await novaConta();
    const cnpj = extra.cnpj ?? cnpjNovo();
    const p = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { ...prestadorValido, cnpj, ...(extra.serieDps ? { serieDps: extra.serieDps } : {}) } });
    expect(p.status).toBe(201);
    const cert = extra.certificado ?? 'ok';
    if (cert !== 'sem') {
      await banco.db
        .update(prestadores)
        .set({ certificadoId: 'cert-teste', certificadoTitular: 'ACME', certificadoValidoAte: new Date(Date.now() + (cert === 'ok' ? 1 : -1) * 86_400_000 * 30) })
        .where(eq(prestadores.id, p.corpo.id));
    }
    const s = await chamar('/servicos', { metodo: 'POST', cookie, corpo: { ...servicoValido, prestadorId: p.corpo.id } });
    expect(s.status).toBe(201);
    if (extra.confirmar !== false) expect((await chamar(`/servicos/${s.corpo.id}/confirmar`, { metodo: 'POST', cookie })).status).toBe(201);
    const t = await chamar('/tomadores', { metodo: 'POST', cookie, corpo: tomadorPj });
    expect(t.status).toBe(201);
    return { cookie, cnpj, prestadorId: p.corpo.id as string, servicoId: s.corpo.id as string, tomadorId: t.corpo.id as string };
  }
  const corpoNota = (c: { prestadorId: string; servicoId: string; tomadorId: string }, extra: object = {}) => ({
    prestadorId: c.prestadorId, servicoId: c.servicoId, tomadorId: c.tomadorId, competencia: '2026-11-30', valorServico: '1500.00', ...extra,
  });

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/notas')).status).toBe(401);
    expect((await chamar('/notas', { metodo: 'POST', corpo: {} })).status).toBe(401);
  });

  it('cria a nota enfileirada com Id da DPS, fotografia e outbox', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const r = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { valorServico: '1500.5' }) });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({
      status: 'enfileirada', origem: 'manual', serie: 1, numero: 1, valorServico: '1500.50', competencia: '2026-11-30',
      descricao: servicoValido.descricao, recorrenciaId: null, chaveAcesso: null, errosSefin: null,
      idDps: montarIdDps({ codigoMunicipio: '3550308', cnpj: c.cnpj, serie: 1, numero: 1 }),
    });
    expect(r.corpo.fotografia).toMatchObject({ prestador: { cnpj: c.cnpj }, tomador: { cnpj: '11222333000181' }, servico: { nbs: '115022000', confirmado: true } });
    const [o] = await banco.db.select().from(outbox).where(eq(outbox.chaveAgregacao, r.corpo.idDps));
    expect(o).toMatchObject({ tipo: 'emitir_nfse', publicadoEm: null, tentativas: 0, ultimoErro: null });
    expect(o!.payload).toMatchObject({ notaId: r.corpo.id, idDps: r.corpo.idDps });
    // descrição própria
    const d = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { descricao: 'Sprint de dezembro' }) });
    expect(d.corpo).toMatchObject({ descricao: 'Sprint de dezembro', numero: 2 });
  });

  it('editar o cadastro depois não muda a fotografia da nota', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const n = (await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) })).corpo;
    expect((await chamar(`/tomadores/${c.tomadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { nome: 'Outro Nome SA' } })).status).toBe(200);
    expect((await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { razaoSocial: 'Nova Razão Ltda' } })).status).toBe(200);
    const lido = await chamar(`/notas/${n.id}`, { cookie: c.cookie });
    expect(lido.corpo.fotografia.tomador.nome).toBe('Cliente Exemplo Ltda');
    expect(lido.corpo.fotografia.prestador.razaoSocial).toBe('Acme Tecnologia Ltda');
  });

  it('numeração concorrente: 20 inserções paralelas dão 1..20 sem repetição nem buraco', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { cookie: _ , ...ids } = c;
    const conta = (await banco.db.select({ contaId: prestadores.contaId }).from(prestadores).where(eq(prestadores.id, c.prestadorId)))[0]!.contaId;
    const criadas = await Promise.all(Array.from({ length: 20 }, () => servicoNotas.criar(conta, corpoNota(ids))));
    const numeros = criadas.map((n) => n.numero).sort((a, b) => a - b);
    expect(numeros).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(criadas.map((n) => n.idDps)).size).toBe(20);
    const [s] = await banco.db.select().from(seriesDps).where(eq(seriesDps.cnpj, c.cnpj));
    expect(s!.proximoNumero).toBe(21);
  });

  it('mesmo CNPJ em contas diferentes divide a sequência e nunca repete o Id da DPS', async (ctx) => {
    if (!noAr) ctx.skip();
    const cnpj = cnpjNovo();
    const a = await cenario({ cnpj });
    const b = await cenario({ cnpj });
    expect(a.prestadorId).not.toBe(b.prestadorId);
    const rs = await Promise.all(
      Array.from({ length: 10 }, (_, i) => chamar('/notas', { metodo: 'POST', cookie: (i % 2 ? a : b).cookie, corpo: corpoNota(i % 2 ? a : b) })),
    );
    expect(rs.map((r) => r.status)).toEqual(Array(10).fill(201));
    expect(rs.map((r) => r.corpo.numero).sort((x: number, y: number) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(rs.map((r) => r.corpo.idDps)).size).toBe(10);
    const [s] = await banco.db.select().from(seriesDps).where(eq(seriesDps.cnpj, cnpj));
    expect(s!.proximoNumero).toBe(11);
  });

  it('numeração concorrente também pela API HTTP', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const rs = await Promise.all(Array.from({ length: 8 }, () => chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) })));
    expect(rs.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(rs.map((r) => r.corpo.numero).sort((a: number, b: number) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('cada série tem numeração própria e a série padrão do Prestador vale', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario({ serieDps: 7 });
    const a = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    expect(a.corpo).toMatchObject({ serie: 7, numero: 1 });
    expect(a.corpo.idDps).toBe(montarIdDps({ codigoMunicipio: '3550308', cnpj: c.cnpj, serie: 7, numero: 1 }));
    expect((await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { serieDps: 8 } })).corpo.serieDps).toBe(8);
    const b = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    expect(b.corpo).toMatchObject({ serie: 8, numero: 1 });
    expect((await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { serieDps: 0 } })).status).toBe(400);
    expect((await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { serieDps: 50000 } })).status).toBe(400);
    expect((await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { serieDps: null } })).status).toBe(400);
  });

  it('atomicidade: falha ao gravar o outbox não deixa nota nem consome o número', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    await banco.db.execute(sql`alter table outbox add constraint falha_de_teste check (false) not valid`);
    try {
      const r = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
      expect(r.status).toBe(500);
    } finally {
      await banco.db.execute(sql`alter table outbox drop constraint falha_de_teste`);
    }
    const doPrestador = await banco.db.select().from(notas).where(eq(notas.prestadorId, c.prestadorId));
    expect(doPrestador).toHaveLength(0);
    expect(await banco.db.select().from(seriesDps).where(eq(seriesDps.cnpj, c.cnpj))).toHaveLength(0);
    // sem buraco: a próxima nota é a número 1
    const ok = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    expect(ok.status).toBe(201);
    expect(ok.corpo.numero).toBe(1);
    expect(await banco.db.select().from(outbox).where(eq(outbox.chaveAgregacao, ok.corpo.idDps))).toHaveLength(1);
  });

  it('valida entrada: valor, competência e ids', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    for (const ruim of [
      { valorServico: '0' }, { valorServico: '0.00' }, { valorServico: '-5' }, { valorServico: '10.123' }, { valorServico: '10,50' }, { valorServico: 1500 },
      { competencia: '2026-02-30' }, { competencia: '30/11/2026' }, { competencia: '2026-11' }, { prestadorId: 'x' }, { tomadorId: 'x' }, { servicoId: 'x' }, { descricao: 'ab' }, { extra: 1 },
    ]) {
      expect((await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, ruim) })).status, JSON.stringify(ruim)).toBe(400);
    }
    expect(await banco.db.select().from(notas).where(eq(notas.prestadorId, c.prestadorId))).toHaveLength(0);
  });

  it('recusa competência futura (422) e aceita hoje', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const futura = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { competencia: '2999-01-01' }) });
    expect(futura.status).toBe(422);
    expect(futura.corpo.codigo).toBe('COMPETENCIA_FUTURA');
    const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
    expect((await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { competencia: hoje }) })).status).toBe(201);
  });

  it('exige certificado válido do Prestador', async (ctx) => {
    if (!noAr) ctx.skip();
    const sem = await cenario({ certificado: 'sem' });
    const a = await chamar('/notas', { metodo: 'POST', cookie: sem.cookie, corpo: corpoNota(sem) });
    expect([a.status, a.corpo.codigo]).toEqual([422, 'PRESTADOR_SEM_CERTIFICADO']);
    const vencido = await cenario({ certificado: 'vencido' });
    const b = await chamar('/notas', { metodo: 'POST', cookie: vencido.cookie, corpo: corpoNota(vencido) });
    expect([b.status, b.corpo.codigo]).toEqual([422, 'CERTIFICADO_VENCIDO']);
  });

  it('exige Serviço confirmado e do mesmo Prestador', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario({ confirmar: false });
    const a = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    expect([a.status, a.corpo.codigo]).toEqual([422, 'SERVICO_NAO_CONFIRMADO']);
    // confirmar, depois alterar a classificação zera a confirmação
    await chamar(`/servicos/${c.servicoId}/confirmar`, { metodo: 'POST', cookie: c.cookie });
    expect((await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) })).status).toBe(201);
    await chamar(`/servicos/${c.servicoId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { nbs: '115022001' } });
    expect((await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) })).corpo.codigo).toBe('SERVICO_NAO_CONFIRMADO');

    // Serviço de outro Prestador da mesma conta
    const c2 = await cenario();
    const outro = await chamar('/prestadores', { metodo: 'POST', cookie: c2.cookie, corpo: { ...prestadorValido, cnpj: cnpjNovo() } });
    const sOutro = await chamar('/servicos', { metodo: 'POST', cookie: c2.cookie, corpo: { ...servicoValido, prestadorId: outro.corpo.id } });
    await chamar(`/servicos/${sOutro.corpo.id}/confirmar`, { metodo: 'POST', cookie: c2.cookie });
    const b = await chamar('/notas', { metodo: 'POST', cookie: c2.cookie, corpo: corpoNota(c2, { servicoId: sOutro.corpo.id }) });
    expect([b.status, b.corpo.codigo]).toEqual([422, 'SERVICO_DE_OUTRO_PRESTADOR']);
  });

  it('Tomador igual ao Prestador é recusado (E0202)', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const t = await chamar('/tomadores', { metodo: 'POST', cookie: c.cookie, corpo: { ...tomadorPj, cnpj: c.cnpj, nome: 'Eu mesmo' } });
    expect(t.status).toBe(201);
    const r = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { tomadorId: t.corpo.id }) });
    expect([r.status, r.corpo.codigo]).toEqual([422, 'TOMADOR_IGUAL_AO_PRESTADOR']);
  });

  it('isolamento entre contas', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await cenario();
    const b = await cenario();
    const nA = (await chamar('/notas', { metodo: 'POST', cookie: a.cookie, corpo: corpoNota(a) })).corpo;
    expect((await chamar(`/notas/${nA.id}`, { cookie: b.cookie })).status).toBe(404);
    expect((await chamar('/notas', { cookie: b.cookie })).corpo).toMatchObject({ itens: [], total: 0 });
    // ids de outra conta em qualquer campo: 404
    for (const troca of [{ prestadorId: a.prestadorId }, { tomadorId: a.tomadorId }, { servicoId: a.servicoId }]) {
      expect((await chamar('/notas', { metodo: 'POST', cookie: b.cookie, corpo: corpoNota(b, troca) })).status, JSON.stringify(troca)).toBe(404);
    }
    expect((await chamar(`/notas/${nA.id}`, { cookie: a.cookie })).status).toBe(200);
  });

  it('lista com filtros e paginação; detalhe 404 e 400', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    for (const comp of ['2026-10-05', '2026-11-10', '2026-11-20', '2026-12-01']) {
      expect((await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { competencia: comp }) })).status).toBe(201);
    }
    const todas = await chamar('/notas?limite=3', { cookie: c.cookie });
    expect(todas.corpo).toMatchObject({ total: 4, pagina: 1, limite: 3 });
    expect(todas.corpo.itens.map((n: any) => n.numero)).toEqual([4, 3, 2]);
    expect(todas.corpo.itens[0].fotografia).toBeUndefined();
    expect((await chamar('/notas?limite=3&pagina=2', { cookie: c.cookie })).corpo.itens.map((n: any) => n.numero)).toEqual([1]);
    expect((await chamar('/notas?competencia=2026-11', { cookie: c.cookie })).corpo.total).toBe(2);
    expect((await chamar('/notas?competencia=2026-12', { cookie: c.cookie })).corpo.total).toBe(1);
    expect((await chamar('/notas?status=enfileirada', { cookie: c.cookie })).corpo.total).toBe(4);
    expect((await chamar('/notas?status=emitida', { cookie: c.cookie })).corpo.total).toBe(0);
    expect((await chamar(`/notas?prestadorId=${c.prestadorId}`, { cookie: c.cookie })).corpo.total).toBe(4);
    expect((await chamar('/notas?prestadorId=00000000-0000-4000-8000-000000000000', { cookie: c.cookie })).corpo.total).toBe(0);
    for (const ruim of ['status=x', 'competencia=2026-13', 'pagina=0', 'limite=101', 'prestadorId=x', 'limite=abc']) {
      expect((await chamar(`/notas?${ruim}`, { cookie: c.cookie })).status, ruim).toBe(400);
    }
    expect((await chamar('/notas/00000000-0000-4000-8000-000000000000', { cookie: c.cookie })).status).toBe(404);
    expect((await chamar('/notas/x', { cookie: c.cookie })).status).toBe(400);
  });

  it('cadastro com notas não pode ser removido (409)', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    for (const url of [`/prestadores/${c.prestadorId}`, `/tomadores/${c.tomadorId}`, `/servicos/${c.servicoId}`]) {
      expect((await chamar(url, { metodo: 'DELETE', cookie: c.cookie })).status, url).toBe(409);
    }
  });
});
