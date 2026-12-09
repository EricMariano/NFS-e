import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ClassificacoesService } from './classificacoes.service.js';
import { ServicosModule } from './servicos.module.js';
import { ServicosService } from './servicos.service.js';

const nfse = [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }];
let calculadoraNoAr = true;
const calculadoraFalsa = {
  classificacoesCbsIbs: async () => {
    if (!calculadoraNoAr) throw new TypeError('fetch failed');
    return ['000001', '200001', '410004'].map((codigo) => ({
      codigo, descricao: `Desc ${codigo}`, descricaoTratamentoTributario: 'T', exigeGrupoDesoneracao: false,
      percentualReducaoCbs: '0.0', percentualReducaoIbsUf: '0.0', percentualReducaoIbsMun: '0.0', tiposDfeClassificacao: nfse,
    }));
  },
  nbsLista: async () => [{ codigo: '115022000', descricao: 'Serviços de programação' }],
  nbsAplicaveis: async () => [{ codigo: '115022000', descricao: 'Serviços de programação' }],
  classificacoesPorNbs: async () => ['000001'],
};

const prestadorValido = { razaoSocial: 'Acme Tecnologia Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III' };
const servicoValido = {
  descricao: 'Desenvolvimento de software sob demanda',
  nbs: '115022000',
  cTribNac: '010101',
  cClassTrib: '000001',
  cst: '000',
  cIndOp: '100301',
};
let seq = 0;

describe('servicos (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let servicos: ServicosService;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule],
    })
      .overrideProvider(CalculadoraRegularClient)
      .useValue(calculadoraFalsa)
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
    servicos = modulo.get(ServicosService);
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
      body: JSON.stringify({ nomeConta: 'Conta', email: `s${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    return r.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  async function contaComPrestador() {
    const cookie = await novaConta();
    const p = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { ...prestadorValido, cnpj: '12345678000195' } });
    expect(p.status).toBe(201);
    return { cookie, prestadorId: p.corpo.id as string };
  }
  const criar = (cookie: string, prestadorId: string, extra: object = {}) =>
    chamar('/servicos', { metodo: 'POST', cookie, corpo: { ...servicoValido, prestadorId, ...extra } });

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/servicos')).status).toBe(401);
    expect((await chamar('/servicos/apoio/nbs')).status).toBe(401);
  });

  it('cria sem confirmação, com padrões', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    const r = await criar(cookie, prestadorId);
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ prestadorId, nbs: '115022000', cst: '000', cIndOp: '100301', indFinal: 0, tribISSQN: 1, cAtivSN: null, confirmadoEm: null, confirmado: false });
  });

  it('valida formatos, CST coerente e cClassTrib na lista da calculadora', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    for (const ruim of [{ nbs: '12345678' }, { cTribNac: '1234567' }, { cClassTrib: '00001' }, { cst: '00' }, { cIndOp: '1003' }, { indFinal: 2 }, { tribISSQN: 5 }, { cAtivSN: 99 }, { descricao: 'x' }]) {
      expect((await criar(cookie, prestadorId, ruim)).status, JSON.stringify(ruim)).toBe(400);
    }
    const cstDivergente = await criar(cookie, prestadorId, { cst: '200' });
    expect(cstDivergente.status).toBe(400);
    const inexistente = await criar(cookie, prestadorId, { cClassTrib: '000999' });
    expect(inexistente.status).toBe(400);
    expect(inexistente.corpo.message).toMatch(/não existe na lista/);
    const semCTribNac = await criar(cookie, prestadorId, { cTribNac: '999999' });
    expect(semCTribNac.status).toBe(400);
    expect(semCTribNac.corpo.message).toMatch(/lista nacional de serviços/);
    // cIndOp pode faltar (exportação, sem tributação)
    const exportacao = await criar(cookie, prestadorId, { cClassTrib: '410004', cst: '410', cIndOp: null, tribISSQN: 3 });
    expect(exportacao.status).toBe(201);
    expect(exportacao.corpo.cIndOp).toBeNull();
  });

  it('valida o cIndOp contra o Anexo VII e lista os indicadores', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    const ruim = await criar(cookie, prestadorId, { cIndOp: '999999' });
    expect(ruim.status).toBe(400);
    expect(ruim.corpo.message).toMatch(/Anexo VII/);
    const ok = await criar(cookie, prestadorId, { cIndOp: '100302' });
    expect(ok.status).toBe(201);
    expect((await chamar(`/servicos/${ok.corpo.id}`, { metodo: 'PATCH', cookie, corpo: { cIndOp: '999999' } })).status).toBe(400);
    expect((await chamar(`/servicos/${ok.corpo.id}`, { metodo: 'PATCH', cookie, corpo: { cIndOp: '100301' } })).status).toBe(200);

    const lista = await chamar('/servicos/apoio/indicadores-operacao', { cookie });
    expect(lista.status).toBe(200);
    expect(lista.corpo.length).toBeGreaterThan(30);
    expect(lista.corpo.find((i: { codigo: string }) => i.codigo === '100301')).toMatchObject({ indNFSe: true, tipoOperacao: expect.any(String) });
  });

  it('com a calculadora fora do ar, valida só o formato', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    calculadoraNoAr = false;
    app.get(ClassificacoesService).limparCache();
    try {
      expect((await criar(cookie, prestadorId, { cClassTrib: '000999' })).status).toBe(201);
      expect((await chamar('/servicos/apoio/classificacoes', { cookie })).status).toBe(502);
    } finally {
      calculadoraNoAr = true;
      app.get(ClassificacoesService).limparCache();
    }
  });

  it('serviço só em Prestador da própria conta', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await contaComPrestador();
    const b = await novaConta();
    expect((await criar(b, a.prestadorId)).status).toBe(404);
  });

  it('isola contas: lista, detalhe, edição, confirmação e remoção', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await contaComPrestador();
    const b = await novaConta();
    const s = await criar(a.cookie, a.prestadorId);
    const id = s.corpo.id;
    expect((await chamar('/servicos', { cookie: b })).corpo).toEqual([]);
    expect((await chamar(`/servicos/${id}`, { cookie: b })).status).toBe(404);
    expect((await chamar(`/servicos/${id}`, { cookie: b, metodo: 'PATCH', corpo: { descricao: 'Invasão' } })).status).toBe(404);
    expect((await chamar(`/servicos/${id}/confirmar`, { cookie: b, metodo: 'POST' })).status).toBe(404);
    expect((await chamar(`/servicos/${id}`, { cookie: b, metodo: 'DELETE' })).status).toBe(404);
    expect((await chamar(`/servicos/${id}`, { cookie: a.cookie })).status).toBe(200);
    await expect(servicos.garantirServicoConfirmado(await contaDe(b), id)).rejects.toMatchObject({ status: 404 });
  });

  async function contaDe(cookie: string) {
    return (await chamar('/auth/eu', { cookie })).corpo.conta.id as string;
  }

  it('filtra a lista por Prestador', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    const outro = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { ...prestadorValido, cnpj: '11222333000181' } });
    await criar(cookie, prestadorId);
    await criar(cookie, outro.corpo.id, { descricao: 'Outro serviço' });
    expect((await chamar('/servicos', { cookie })).corpo).toHaveLength(2);
    const so = await chamar(`/servicos?prestadorId=${outro.corpo.id}`, { cookie });
    expect(so.corpo.map((x: any) => x.descricao)).toEqual(['Outro serviço']);
  });

  it('confirmar grava confirmadoEm; campo de classificação zera; descrição não', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    const id = (await criar(cookie, prestadorId)).corpo.id;
    const conf = await chamar(`/servicos/${id}/confirmar`, { cookie, metodo: 'POST' });
    expect(conf.status).toBe(201);
    expect(conf.corpo.confirmado).toBe(true);
    expect(conf.corpo.confirmadoEm).toBeTruthy();

    const desc = await chamar(`/servicos/${id}`, { cookie, metodo: 'PATCH', corpo: { descricao: 'Nova descrição do serviço' } });
    expect(desc.corpo.confirmadoEm).toBe(conf.corpo.confirmadoEm);
    // mesmo valor: não zera
    const igual = await chamar(`/servicos/${id}`, { cookie, metodo: 'PATCH', corpo: { nbs: '115022000' } });
    expect(igual.corpo.confirmado).toBe(true);

    const casos: [string, object][] = [
      ['nbs', { nbs: '115022100' }],
      ['cTribNac', { cTribNac: '010201' }],
      ['cClassTrib+cst', { cClassTrib: '200001', cst: '200' }],
      ['cIndOp', { cIndOp: '100302' }],
      ['cAtivSN', { cAtivSN: 8 }],
      ['tribISSQN', { tribISSQN: 2 }],
    ];
    for (const [nome, corpo] of casos) {
      await chamar(`/servicos/${id}/confirmar`, { cookie, metodo: 'POST' });
      const r = await chamar(`/servicos/${id}`, { cookie, metodo: 'PATCH', corpo });
      expect(r.status, nome).toBe(200);
      expect(r.corpo.confirmadoEm, nome).toBeNull();
    }
  });

  it('garantirServicoConfirmado: 422 sem confirmação, passa confirmado, recusa outro Prestador', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    const contaId = await contaDe(cookie);
    const id = (await criar(cookie, prestadorId)).corpo.id;
    await expect(servicos.garantirServicoConfirmado(contaId, id)).rejects.toMatchObject({ status: 422, response: { codigo: 'SERVICO_NAO_CONFIRMADO' } });
    await chamar(`/servicos/${id}/confirmar`, { cookie, metodo: 'POST' });
    await expect(servicos.garantirServicoConfirmado(contaId, id, prestadorId)).resolves.toMatchObject({ id, confirmado: true });
    await expect(servicos.garantirServicoConfirmado(contaId, id, '00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({
      response: { codigo: 'SERVICO_DE_OUTRO_PRESTADOR' },
    });
    // alteração de classificação volta a bloquear
    await chamar(`/servicos/${id}`, { cookie, metodo: 'PATCH', corpo: { nbs: '115022100' } });
    await expect(servicos.garantirServicoConfirmado(contaId, id)).rejects.toMatchObject({ status: 422 });
  });

  it('remove', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie, prestadorId } = await contaComPrestador();
    const id = (await criar(cookie, prestadorId)).corpo.id;
    expect((await chamar(`/servicos/${id}`, { cookie, metodo: 'DELETE' })).status).toBe(204);
    expect((await chamar(`/servicos/${id}`, { cookie })).status).toBe(404);
  });

  it('endpoints de apoio', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const cl = await chamar('/servicos/apoio/classificacoes', { cookie });
    expect(cl.status).toBe(200);
    expect(cl.corpo.map((c: any) => c.cClassTrib)).toEqual(['000001', '200001', '410004']);
    expect(cl.corpo[0]).toMatchObject({ cst: '000', tratamento: 'T' });
    expect((await chamar('/servicos/apoio/classificacoes?nbs=115022000', { cookie })).corpo).toHaveLength(1);
    expect((await chamar('/servicos/apoio/classificacoes?nbs=123', { cookie })).status).toBe(400);
    expect((await chamar('/servicos/apoio/nbs?q=programa', { cookie })).corpo).toEqual([{ codigo: '115022000', descricao: 'Serviços de programação' }]);
    expect((await chamar('/servicos/apoio/nbs?cClassTrib=000001', { cookie })).status).toBe(200);
    const trib = await chamar('/servicos/apoio/tributacao-nacional?q=PROGRAMACAO', { cookie });
    expect(trib.status).toBe(200);
    expect(trib.corpo).toContainEqual({ codigo: '010201', descricao: 'Programação.' });
    expect((await chamar('/servicos/apoio/tributacao-nacional?q=010101', { cookie })).corpo[0].codigo).toBe('010101');
    expect((await chamar('/servicos/apoio/tributacao-nacional?limite=0', { cookie })).status).toBe(400);
  });
});
