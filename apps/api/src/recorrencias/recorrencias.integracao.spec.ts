import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { notas, outbox, prestadores, recorrencias, servicos } from '../db/schema.js';
import { hojeNoBrasil } from '../notas/regras.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { GeradorRecorrencias } from './gerador.js';
import { RecorrenciasModule } from './recorrencias.module.js';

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

/** CNPJ numérico válido e único por chamada (o Id da DPS é global). */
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
let seqCnpj = 50_000;
let seq = 0;
const prestadorValido = { razaoSocial: 'Acme Tecnologia Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III' };
const servicoValido = { descricao: 'Desenvolvimento de software sob demanda', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301' };
const tomadorPj = {
  tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda',
  endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' } },
};

// Datas fixas (America/Sao_Paulo = UTC-3): 10/12/2026 12:00 e 20/12/2026 12:00.
const DIA_10 = new Date('2026-12-10T15:00:00Z');
const DIA_20 = new Date('2026-12-20T15:00:00Z');
const JAN_05 = new Date('2027-01-05T15:00:00Z');

describe('recorrências (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let gerador: GeradorRecorrencias;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule, TomadoresModule, RecorrenciasModule],
    })
      .overrideProvider(CalculadoraRegularClient)
      .useValue(calculadoraFalsa)
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
    gerador = modulo.get(GeradorRecorrencias);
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

  /** Conta com Prestador (certificado válido por décadas, gravado direto), Serviço confirmado e Tomador. */
  async function cenario() {
    const r = await fetch(base + '/auth/cadastro', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nomeConta: 'Conta', email: `r${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    const cookie = r.headers.getSetCookie()[0]!.split(';')[0]!;
    const p = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { ...prestadorValido, cnpj: cnpjNovo() } });
    expect(p.status).toBe(201);
    await banco.db
      .update(prestadores)
      .set({ certificadoId: 'cert-teste', certificadoTitular: 'ACME', certificadoValidoAte: new Date('2100-01-01T00:00:00Z') })
      .where(eq(prestadores.id, p.corpo.id));
    const s = await chamar('/servicos', { metodo: 'POST', cookie, corpo: { ...servicoValido, prestadorId: p.corpo.id } });
    expect((await chamar(`/servicos/${s.corpo.id}/confirmar`, { metodo: 'POST', cookie })).status).toBe(201);
    const t = await chamar('/tomadores', { metodo: 'POST', cookie, corpo: tomadorPj });
    expect(t.status).toBe(201);
    return { cookie, prestadorId: p.corpo.id as string, servicoId: s.corpo.id as string, tomadorId: t.corpo.id as string, cnpj: p.corpo.cnpj as string };
  }
  const corpo = (c: { prestadorId: string; servicoId: string; tomadorId: string }, extra: object = {}) => ({
    prestadorId: c.prestadorId, servicoId: c.servicoId, tomadorId: c.tomadorId, valorServico: '2500.00', diaEmissao: 5, inicio: '2026-01', ...extra,
  });
  const criar = async (c: Awaited<ReturnType<typeof cenario>>, extra: object = {}) => {
    const r = await chamar('/recorrencias', { metodo: 'POST', cookie: c.cookie, corpo: corpo(c, extra) });
    expect(r.status).toBe(201);
    return r.corpo.id as string;
  };
  const notasDe = (id: string) => banco.db.select().from(notas).where(eq(notas.recorrenciaId, id));

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/recorrencias')).status).toBe(401);
    expect((await chamar('/recorrencias/00000000-0000-4000-8000-000000000000/gerar-agora', { metodo: 'POST' })).status).toBe(401);
  });

  it('CRUD: cria, lista, detalha, atualiza e apaga', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const r = await chamar('/recorrencias', { metodo: 'POST', cookie: c.cookie, corpo: corpo(c, { valorServico: '1500.5', descricao: 'Mensalidade do contrato', fim: '2026-12' }) });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ valorServico: '1500.50', descricao: 'Mensalidade do contrato', diaEmissao: 5, inicio: '2026-01', fim: '2026-12', ativa: true, ultimaExecucao: null, ultimoErro: null });
    expect((await chamar('/recorrencias', { cookie: c.cookie })).corpo).toHaveLength(1);
    expect((await chamar(`/recorrencias?prestadorId=${c.prestadorId}`, { cookie: c.cookie })).corpo).toHaveLength(1);
    expect((await chamar(`/recorrencias/${r.corpo.id}`, { cookie: c.cookie })).corpo.id).toBe(r.corpo.id);

    const u = await chamar(`/recorrencias/${r.corpo.id}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { valorServico: '3000', fim: null, descricao: null, diaEmissao: 28 } });
    expect(u.status).toBe(200);
    expect(u.corpo).toMatchObject({ valorServico: '3000.00', fim: null, descricao: null, diaEmissao: 28 });

    expect((await chamar(`/recorrencias/${r.corpo.id}`, { metodo: 'DELETE', cookie: c.cookie })).status).toBe(204);
    expect((await chamar(`/recorrencias/${r.corpo.id}`, { cookie: c.cookie })).status).toBe(404);
  });

  it('valida entrada e vínculos como a nota', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const post = (extra: object) => chamar('/recorrencias', { metodo: 'POST', cookie: c.cookie, corpo: corpo(c, extra) });
    expect((await post({ diaEmissao: 29 })).status).toBe(400);
    expect((await post({ diaEmissao: 0 })).status).toBe(400);
    expect((await post({ inicio: '2026-13' })).status).toBe(400);
    expect((await post({ fim: '2025-12' })).status).toBe(400);
    expect((await post({ valorServico: '0' })).status).toBe(400);
    expect((await post({ valorServico: '10,5' })).status).toBe(400);

    // Serviço de outro Prestador da mesma conta
    const p2 = await chamar('/prestadores', { metodo: 'POST', cookie: c.cookie, corpo: { ...prestadorValido, cnpj: cnpjNovo() } });
    const s2 = await chamar('/servicos', { metodo: 'POST', cookie: c.cookie, corpo: { ...servicoValido, prestadorId: p2.corpo.id } });
    const outro = await post({ servicoId: s2.corpo.id });
    expect(outro.status).toBe(422);
    expect(outro.corpo.codigo).toBe('SERVICO_DE_OUTRO_PRESTADOR');

    // Tomador igual ao Prestador (mesmo CNPJ)
    const t2 = await chamar('/tomadores', { metodo: 'POST', cookie: c.cookie, corpo: { ...tomadorPj, cnpj: c.cnpj, nome: 'Eu mesmo' } });
    expect(t2.status).toBe(201);
    const igual = await post({ tomadorId: t2.corpo.id });
    expect(igual.status).toBe(422);
    expect(igual.corpo.codigo).toBe('TOMADOR_IGUAL_AO_PRESTADOR');

    // PATCH revalida os vínculos
    const id = await criar(c);
    expect((await chamar(`/recorrencias/${id}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { tomadorId: t2.corpo.id } })).status).toBe(422);
    expect((await chamar(`/recorrencias/${id}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { fim: '2025-01' } })).status).toBe(400);
  });

  it('isola as contas: cadastros alheios dão 404 e a lista é só da conta', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await cenario();
    const b = await cenario();
    const ida = await criar(a);
    expect((await chamar('/recorrencias', { cookie: b.cookie })).corpo).toEqual([]);
    for (const [metodo, caminho, corpoReq] of [
      ['GET', `/recorrencias/${ida}`, undefined],
      ['PATCH', `/recorrencias/${ida}`, { ativa: false }],
      ['DELETE', `/recorrencias/${ida}`, undefined],
      ['POST', `/recorrencias/${ida}/gerar-agora`, undefined],
    ] as const) {
      expect((await chamar(caminho, { metodo, cookie: b.cookie, corpo: corpoReq })).status, `${metodo} ${caminho}`).toBe(404);
    }
    // Prestador/Serviço/Tomador da conta A não servem para a conta B
    expect((await chamar('/recorrencias', { metodo: 'POST', cookie: b.cookie, corpo: corpo(a) })).status).toBe(404);
    // a geração em lote grava a nota na conta da recorrência
    await gerador.gerar(DIA_10);
    expect((await chamar('/notas', { cookie: b.cookie })).corpo.total).toBe(0);
    expect((await chamar('/notas', { cookie: a.cookie })).corpo.total).toBe(1);
  });

  it('rodar o gerador duas vezes no mesmo dia cria uma nota; no mês seguinte, outra', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const id = await criar(c, { descricao: 'Mensalidade de dezembro' });
    const r1 = await gerador.gerar(DIA_10);
    const r2 = await gerador.gerar(DIA_10);
    expect(r1).toMatchObject({ avaliadas: expect.any(Number), geradas: expect.any(Number) });
    expect(r2.geradas).toBe(0);
    const geradas = await notasDe(id);
    expect(geradas).toHaveLength(1);
    expect(geradas[0]).toMatchObject({
      origem: 'recorrencia', recorrenciaCompetencia: '2026-12-01', competencia: '2026-12-10', valorServico: '2500.00',
      descricao: 'Mensalidade de dezembro', status: 'enfileirada', contaId: expect.any(String),
    });
    const [o] = await banco.db.select().from(outbox).where(eq(outbox.chaveAgregacao, geradas[0]!.idDps));
    expect(o?.tipo).toBe('emitir_nfse');
    const [rec] = await banco.db.select().from(recorrencias).where(eq(recorrencias.id, id));
    expect(rec).toMatchObject({ ultimoErro: null });
    expect(rec!.ultimaExecucao).not.toBeNull();

    await gerador.gerar(JAN_05);
    const todas = await notasDe(id);
    expect(todas.map((n) => n.recorrenciaCompetencia).sort()).toEqual(['2026-12-01', '2027-01-01']);
    expect(new Set(todas.map((n) => n.numero)).size).toBe(2);
  });

  it('chamadas simultâneas do gerador também criam uma só nota', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const id = await criar(c);
    await Promise.all([gerador.gerar(DIA_10), gerador.gerar(DIA_10), gerador.gerar(DIA_10)]);
    expect(await notasDe(id)).toHaveLength(1);
  });

  it('não gera fora do intervalo, desativada ou antes do dia de emissão', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const futura = await criar(c, { inicio: '2027-01' });
    const encerrada = await criar(c, { fim: '2026-11' });
    const inativa = await criar(c, { ativa: false });
    const diaFuturo = await criar(c, { diaEmissao: 20 });
    const noMesmoDia = await criar(c, { diaEmissao: 10 });
    await gerador.gerar(DIA_10);
    for (const id of [futura, encerrada, inativa, diaFuturo]) expect(await notasDe(id), id).toHaveLength(0);
    expect(await notasDe(noMesmoDia)).toHaveLength(1);
    // o dia 20 chegou
    await gerador.gerar(DIA_20);
    expect(await notasDe(diaFuturo)).toHaveLength(1);
    expect(await notasDe(inativa)).toHaveLength(0);
  });

  it('erro em uma recorrência não impede as outras e fica registrado; sucesso limpa o erro', async (ctx) => {
    if (!noAr) ctx.skip();
    const ruim = await cenario();
    const boa = await cenario();
    const vencido = await cenario();
    const idRuim = await criar(ruim);
    const idBoa = await criar(boa);
    const idVencido = await criar(vencido);
    await banco.db.update(servicos).set({ confirmadoEm: null }).where(eq(servicos.id, ruim.servicoId));
    await banco.db.update(prestadores).set({ certificadoValidoAte: new Date('2026-12-01T00:00:00Z') }).where(eq(prestadores.id, vencido.prestadorId));

    const resumo = await gerador.gerar(DIA_10);
    expect(resumo.falhas).toBeGreaterThanOrEqual(2);
    expect(await notasDe(idRuim)).toHaveLength(0);
    expect(await notasDe(idVencido)).toHaveLength(0);
    expect(await notasDe(idBoa)).toHaveLength(1);

    const lida = (await chamar(`/recorrencias/${idRuim}`, { cookie: ruim.cookie })).corpo;
    expect(lida.ultimoErro).toContain('SERVICO_NAO_CONFIRMADO');
    expect(lida.ultimaExecucao).toBe(DIA_10.toISOString());
    expect((await chamar(`/recorrencias/${idVencido}`, { cookie: vencido.cookie })).corpo.ultimoErro).toContain('CERTIFICADO_VENCIDO');
    expect((await chamar(`/recorrencias/${idBoa}`, { cookie: boa.cookie })).corpo.ultimoErro).toBeNull();

    // O usuário corrige e o próximo ciclo gera a nota e limpa o erro.
    expect((await chamar(`/servicos/${ruim.servicoId}/confirmar`, { metodo: 'POST', cookie: ruim.cookie })).status).toBe(201);
    await gerador.gerar(DIA_20);
    expect(await notasDe(idRuim)).toHaveLength(1);
    expect((await chamar(`/recorrencias/${idRuim}`, { cookie: ruim.cookie })).corpo.ultimoErro).toBeNull();
  });

  it('DELETE com notas geradas dá 409 com dica; desativar funciona', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const id = await criar(c);
    await gerador.gerar(DIA_10);
    expect(await notasDe(id)).toHaveLength(1);
    const d = await chamar(`/recorrencias/${id}`, { metodo: 'DELETE', cookie: c.cookie });
    expect(d.status).toBe(409);
    expect(d.corpo.message).toContain('Desative');
    const p = await chamar(`/recorrencias/${id}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { ativa: false } });
    expect(p.corpo.ativa).toBe(false);
  });

  it('gerar-agora cria a nota do mês uma vez e valida inativa e fora do período', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const id = await criar(c, { diaEmissao: 28, inicio: '2020-01' });
    const a = await chamar(`/recorrencias/${id}/gerar-agora`, { metodo: 'POST', cookie: c.cookie });
    expect(a.status).toBe(200);
    expect(a.corpo.criada).toBe(true);
    expect(a.corpo.nota).toMatchObject({ origem: 'recorrencia', recorrenciaId: id, competencia: hojeNoBrasil(), status: 'enfileirada' });
    const b = await chamar(`/recorrencias/${id}/gerar-agora`, { metodo: 'POST', cookie: c.cookie });
    expect(b.corpo).toMatchObject({ criada: false });
    expect(b.corpo.nota.id).toBe(a.corpo.nota.id);
    expect(await notasDe(id)).toHaveLength(1);

    const futura = await criar(c, { inicio: '2999-01' });
    const f = await chamar(`/recorrencias/${futura}/gerar-agora`, { metodo: 'POST', cookie: c.cookie });
    expect(f.status).toBe(422);
    expect(f.corpo.codigo).toBe('RECORRENCIA_FORA_DO_PERIODO');
    const inativa = await criar(c, { inicio: '2020-01', ativa: false });
    expect((await chamar(`/recorrencias/${inativa}/gerar-agora`, { metodo: 'POST', cookie: c.cookie })).corpo.codigo).toBe('RECORRENCIA_INATIVA');

    // falha de validação volta como 422 e fica registrada
    const semConfirmar = await criar(c, { inicio: '2020-01' });
    await banco.db.update(servicos).set({ confirmadoEm: null }).where(eq(servicos.id, c.servicoId));
    const e = await chamar(`/recorrencias/${semConfirmar}/gerar-agora`, { metodo: 'POST', cookie: c.cookie });
    expect(e.status).toBe(422);
    expect(e.corpo.codigo).toBe('SERVICO_NAO_CONFIRMADO');
    expect((await chamar(`/recorrencias/${semConfirmar}`, { cookie: c.cookie })).corpo.ultimoErro).toContain('SERVICO_NAO_CONFIRMADO');
  });
});
