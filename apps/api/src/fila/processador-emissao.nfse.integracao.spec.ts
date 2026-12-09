import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { notas, prestadores, seriesDps } from '../db/schema.js';
import { EmissorClient, ErroEmissor } from '../emissor/emissor.client.js';
import { NotasModule } from '../notas/notas.module.js';
import { NotasService } from '../notas/notas.service.js';
import { PreviaIbsCbsService } from '../notas/previa-ibs-cbs.service.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import { SimplesModule } from '../simples/simples.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import type { JobEmissao } from './config.js';
import { ProcessadorEmissaoNfse } from './processador-emissao.nfse.js';
import { calculadoraFalsa, calculoFalso, emissorFalso, emitidaFalsa, XML_NFSE_COM_IBSCBS, type RespostaFalsa } from './servidores-falsos.js';

const nfse = [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }];
const regularFalsa = {
  classificacoesCbsIbs: async () =>
    ['000001'].map((codigo) => ({
      codigo, descricao: 'D', descricaoTratamentoTributario: 'T', exigeGrupoDesoneracao: false,
      percentualReducaoCbs: '0.0', percentualReducaoIbsUf: '0.0', percentualReducaoIbsMun: '0.0', tiposDfeClassificacao: nfse,
    })),
  nbsLista: async () => [],
  nbsAplicaveis: async () => [],
  classificacoesPorNbs: async () => [],
};

let seqCnpj = 70_000;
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
let seq = 0;
const AGORA_2027 = new Date('2027-03-20T15:00:00Z');

describe('ProcessadorEmissaoNfse (emissor e calculadora falsos)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let servicoNotas: NotasService;
  let processador: ProcessadorEmissaoNfse;
  let emissor: Awaited<ReturnType<typeof emissorFalso>>;
  let calculadora: Awaited<ReturnType<typeof calculadoraFalsa>>;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    emissor = await emissorFalso();
    calculadora = await calculadoraFalsa();
    const configFalsa = new ConfigService({ EMISSOR_URL: emissor.url, CALCULADORA_SIMPLES_URL: calculadora.url });
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule, TomadoresModule, SimplesModule, NotasModule],
    })
      .overrideProvider(CalculadoraRegularClient)
      .useValue(regularFalsa)
      .overrideProvider(CalculadoraSimplesClient)
      .useValue(new CalculadoraSimplesClient(configFalsa))
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
    servicoNotas = modulo.get(NotasService);
    processador = new ProcessadorEmissaoNfse(banco.db, new EmissorClient(configFalsa), modulo.get(PreviaIbsCbsService), modulo.get(AliquotaEfetivaService));
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
    await emissor?.fechar();
    await calculadora?.fechar();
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

  /** Conta com Prestador (certificado válido até 2030, gravado direto), Serviço confirmado e Tomador do tipo pedido. */
  async function cenario(tomador: 'pj' | 'exterior' = 'pj') {
    const r = await fetch(base + '/auth/cadastro', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nomeConta: 'Conta', email: `e${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    const cookie = r.headers.getSetCookie()[0]!.split(';')[0]!;
    const cnpj = cnpjNovo();
    const p = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { cnpj, razaoSocial: 'Acme Tecnologia Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III', atividadeSnPadrao: 9 } });
    expect(p.status).toBe(201);
    await banco.db
      .update(prestadores)
      .set({ certificadoId: 'cert-teste', certificadoTitular: 'ACME', certificadoValidoAte: new Date('2030-01-01T00:00:00Z') })
      .where(eq(prestadores.id, p.corpo.id));
    const s = await chamar('/servicos', {
      metodo: 'POST', cookie,
      corpo: { prestadorId: p.corpo.id, descricao: 'Desenvolvimento de software sob demanda', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301' },
    });
    expect(s.status).toBe(201);
    expect((await chamar(`/servicos/${s.corpo.id}/confirmar`, { metodo: 'POST', cookie })).status).toBe(201);
    const t = await chamar('/tomadores', {
      metodo: 'POST', cookie,
      corpo:
        tomador === 'pj'
          ? { tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda', endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' } } }
          : { tipo: 'exterior', nif: '123456789', nome: 'Acme Inc', endereco: { logradouro: 'Market Street', numero: '1', bairro: 'Downtown', exterior: { pais: 'US', codigoPostal: '94105', cidade: 'San Francisco', estadoProvinciaRegiao: 'California' } } },
    });
    expect(t.status).toBe(201);
    const [pr] = await banco.db.select({ contaId: prestadores.contaId }).from(prestadores).where(eq(prestadores.id, p.corpo.id));
    return { cookie, contaId: pr!.contaId, cnpj, prestadorId: p.corpo.id as string, servicoId: s.corpo.id as string, tomadorId: t.corpo.id as string };
  }
  type Cenario = Awaited<ReturnType<typeof cenario>>;

  /** Cria a nota direto pelo serviço (com relógio de 2027 quando a competência pede) e devolve o job que o publicador geraria. */
  async function novaNota(c: Cenario, competencia: string, agora = new Date(), extra: object = {}) {
    const n = await servicoNotas.criar(c.contaId, { prestadorId: c.prestadorId, servicoId: c.servicoId, tomadorId: c.tomadorId, competencia, valorServico: '1500.00', ...extra }, { origem: 'manual' }, agora);
    const job: JobEmissao = { notaId: n.id, contaId: c.contaId, idDps: n.idDps };
    return { nota: n, job };
  }
  const ler = async (id: string) => (await banco.db.select().from(notas).where(eq(notas.id, id)))[0]!;
  const prepararFalsos = (respostas: RespostaFalsa[], xml?: string | null) => {
    emissor.estado.respostas = respostas;
    if (xml !== undefined) emissor.estado.xml = xml;
  };
  // Estado padrão dos falsos a cada teste: XML oficial presente e calculadora devolvendo o cálculo do item.
  beforeEach(() => {
    if (!noAr) return;
    emissor.limpar();
    calculadora.limpar();
    emissor.estado.xml = XML_NFSE_COM_IBSCBS;
    calculadora.estado.resposta = { status: 200, corpo: calculoFalso };
  });

  it('emissão feliz: grava chave, número, objeto, sha256, prévia e o IBS/CBS oficial do XML', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2027-03-15', AGORA_2027);
    prepararFalsos([emitidaFalsa(nota.idDps)]);
    await processador.processar(job);

    const n = await ler(nota.id);
    expect(n).toMatchObject({ status: 'emitida', numeroNfse: '77', chaveObjeto: `nfse/${nota.idDps}.xml`, sha256: 'a'.repeat(64), errosSefin: null });
    expect(n.chaveAcesso).toBe(`NFS${'1'.repeat(47)}`);
    expect(n.emitidaEm?.toISOString()).toBe('2027-03-20T12:00:05.000Z');
    expect(n.pTotTribSn).toMatch(/^\d+\.\d{2}$/);
    expect(n.ibsCbsPrevia).toMatchObject({ disponivel: true, motivo: null, baseCalculo: '1500.00', cbs: { aliquota: '2.22', valor: '33.30' }, ibs: { aliquota: '0.03', valor: '0.45' }, total: '33.75' });
    expect(n.ibsCbsOficial).toMatchObject({ verCalcIBSCBS: '1.0.0', totCIBS: { gCBS: { vCBS: '33.30' }, gIBS: { vIBSTot: '0.45' } } });

    // contrato com o emissor: certificado da fotografia e DPS com os valores da nota
    const [req] = emissor.emissoes();
    expect(req!.corpo.certificadoId).toBe('cert-teste');
    expect(req!.corpo.dps).toMatchObject({
      serie: 1, numero: nota.numero, competencia: '2027-03-15', emitidaEm: nota.dhEmi,
      prestador: { cnpj: c.cnpj, municipioEmissor: '3550308', regApTribSN: 1 },
      tomador: { cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda' },
      servico: { codigoTributacaoNacional: '010101', nbs: '115022000', municipioPrestacao: '3550308' },
      valores: { valorServico: '1500.00', tribIssqn: 1, percentualTotalTributosSn: n.pTotTribSn },
      ibsCbs: { indFinal: 0, cIndOp: '100301', cst: '000', cClassTrib: '000001' },
    });
    // a calculadora recebeu as alíquotas efetivas da F3 e a base da nota
    const [op] = calculadora.chamadas();
    expect(op!.corpo).toMatchObject({ tpDoc: '91', opSimpNac: '3', data: '2027-03-15', itens: [{ cAtivSN: '09', cClassTrib: '000001', baseCalculo: '1500.00' }] });
    expect(op!.corpo.aliquotasEfetivas.anexoIII.pCBSSN).toBeTypeOf('string');
  });

  it('reprocessar nota emitida (ou com resultado definitivo) não chama o emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([emitidaFalsa(nota.idDps)]);
    await processador.processar(job);
    expect(emissor.emissoes()).toHaveLength(1);
    await processador.processar(job);
    await processador.processar(job);
    expect(emissor.emissoes()).toHaveLength(1);
    expect((await ler(nota.id)).status).toBe('emitida');

    for (const status of ['rejeitada', 'erro']) {
      const outra = await novaNota(c, '2026-11-30');
      await banco.db.update(notas).set({ status }).where(eq(notas.id, outra.nota.id));
      await processador.processar(outra.job);
      expect((await ler(outra.nota.id)).status).toBe(status);
    }
    expect(emissor.emissoes()).toHaveLength(1);
  });

  it('rejeição da Sefin: status rejeitada com os erros, sem retentar', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([
      { status: 422, corpo: { idDps: nota.idDps, status: 'REJEITADA', errosSefin: [{ codigo: 'E0014', descricao: 'CNPJ inexistente', complemento: 'prest' }], tentativas: 1 } },
    ]);
    await expect(processador.processar(job)).resolves.toBeUndefined();
    const n = await ler(nota.id);
    expect(n.status).toBe('rejeitada');
    expect(n.errosSefin).toEqual([{ codigo: 'E0014', descricao: 'CNPJ inexistente', complemento: 'prest' }]);
    expect(n.chaveAcesso).toBeNull();
  });

  it('falha transitória lança (BullMQ retenta); na segunda tentativa emite com a MESMA DPS', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([{ status: 502, corpo: { idDps: nota.idDps, status: 'FALHA_TRANSITORIA' } }, emitidaFalsa(nota.idDps)]);
    await expect(processador.processar(job)).rejects.toBeInstanceOf(ErroEmissor);
    expect((await ler(nota.id)).status).toBe('processando');
    // entre as tentativas o Prestador muda o cadastro e há novos lançamentos: a DPS não pode mudar
    await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { razaoSocial: 'Outra Razão Ltda', email: 'novo@acme.com' } });
    await processador.processar(job);
    expect((await ler(nota.id)).status).toBe('emitida');
    const [a, b] = emissor.emissoes();
    expect(emissor.emissoes()).toHaveLength(2);
    expect(b!.corpo).toEqual(a!.corpo);
  });

  it('rede fora do ar também lança para retentar', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { job } = await novaNota(c, '2026-11-30');
    const fora = new ConfigService({ EMISSOR_URL: 'http://127.0.0.1:9/api' });
    const p = new ProcessadorEmissaoNfse(banco.db, new EmissorClient(fora), { calcular: async () => ({}) } as never, { calcular: async () => ({ memoria: { anexoAplicado: 'III', anexos: { III: { aliquotaEfetiva: '6.00' } } } }) } as never);
    await expect(p.processar(job)).rejects.toBeInstanceOf(ErroEmissor);
  });

  it('esgotadas as tentativas: nota em erro com o último motivo; nota emitida não é tocada', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([{ status: 502, corpo: { status: 'FALHA_TRANSITORIA' } }]);
    await expect(processador.processar(job)).rejects.toBeInstanceOf(ErroEmissor);
    await processador.aoEsgotarTentativas(job, new ErroEmissor(502, 'FALHA_TRANSITORIA'));
    const n = await ler(nota.id);
    expect(n.status).toBe('erro');
    expect(n.errosSefin).toEqual([{ codigo: 'EMISSAO_TENTATIVAS_ESGOTADAS', descricao: 'Esgotadas as tentativas de emissão. Último motivo: emissor: 502 FALHA_TRANSITORIA.' }]);

    const outra = await novaNota(c, '2026-11-30');
    prepararFalsos([emitidaFalsa(outra.nota.idDps)]);
    await processador.processar(outra.job);
    await processador.aoEsgotarTentativas(outra.job, new Error('x'));
    expect((await ler(outra.nota.id)).status).toBe('emitida');
  });

  it('conflito de numeração: status erro com o código e os campos divergentes, sem retentar', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([
      { status: 409, corpo: { idDps: nota.idDps, status: 'CONFLITO_NUMERACAO', codigo: 'DPS_NUMERO_JA_USADO', camposDivergentes: ['valores.vServ', 'toma.xNome'], errosSefin: [] } },
    ]);
    await expect(processador.processar(job)).resolves.toBeUndefined();
    const n = await ler(nota.id);
    expect(n.status).toBe('erro');
    expect(n.errosSefin).toEqual([
      { codigo: 'DPS_NUMERO_JA_USADO', descricao: 'O número desta DPS já foi usado por outra operação com conteúdo diferente.', complemento: 'Campos divergentes: valores.vServ, toma.xNome' },
    ]);
    expect(emissor.emissoes()).toHaveLength(1);
  });

  it('DPS_CONTEUDO_DIVERGENTE e DPS_INVALIDA: status erro, sem retentar', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const a = await novaNota(c, '2026-11-30');
    prepararFalsos([{ status: 409, corpo: { codigo: 'DPS_CONTEUDO_DIVERGENTE' } }]);
    await expect(processador.processar(a.job)).resolves.toBeUndefined();
    expect(await ler(a.nota.id)).toMatchObject({ status: 'erro', errosSefin: [{ codigo: 'DPS_CONTEUDO_DIVERGENTE' }] });

    const b = await novaNota(c, '2026-11-30');
    prepararFalsos([{ status: 422, corpo: { codigo: 'DPS_INVALIDA', erros: [{ campo: 'tomador.nome', mensagem: 'não deve estar em branco' }] } }]);
    await expect(processador.processar(b.job)).resolves.toBeUndefined();
    expect(await ler(b.nota.id)).toMatchObject({ status: 'erro', errosSefin: [{ codigo: 'DPS_INVALIDA', descricao: 'não deve estar em branco', complemento: 'tomador.nome' }] });
  });

  it('competência de 2026 emite sem prévia (motivo registrado) e sem chamar a calculadora', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([emitidaFalsa(nota.idDps)]);
    await processador.processar(job);
    const n = await ler(nota.id);
    expect(n.status).toBe('emitida');
    expect(n.ibsCbsPrevia).toMatchObject({ disponivel: false, motivo: 'Em 2026 o Simples não recolhe IBS/CBS na NFS-e.', cbs: null, ibs: null, total: null });
    expect(calculadora.chamadas()).toHaveLength(0);
    // pTotTribSN existe mesmo assim (é campo da DPS, calculado da alíquota efetiva do Simples)
    expect(n.pTotTribSn).toMatch(/^\d+\.\d{2}$/);
  });

  it('calculadora fora do ar ou recusando não bloqueia a emissão: o motivo vai na prévia', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    calculadora.estado.resposta = { status: 500, corpo: { erro: 'x' } };
    const a = await novaNota(c, '2027-03-15', AGORA_2027);
    prepararFalsos([emitidaFalsa(a.nota.idDps)]);
    await processador.processar(a.job);
    const n = await ler(a.nota.id);
    expect(n.status).toBe('emitida');
    expect(n.ibsCbsPrevia).toMatchObject({ disponivel: false, motivo: 'A calculadora oficial recusou o cálculo (HTTP 500).' });

    calculadora.estado.resposta = { status: 200, corpo: { objetos: [{ nObj: 1, estadoItem: 'INCONSISTENCIA_ENTRADA', erros: [{ code: 'X', title: 'NBS inválida' }] }] } };
    const b = await novaNota(c, '2027-03-15', AGORA_2027);
    prepararFalsos([emitidaFalsa(b.nota.idDps)]);
    await processador.processar(b.job);
    expect((await ler(b.nota.id)).ibsCbsPrevia).toMatchObject({ disponivel: false, motivo: 'A calculadora não calculou o item: NBS inválida.' });
  });

  it('sem o XML oficial a nota continua emitida, com ibsCbsOficial vazio', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([emitidaFalsa(nota.idDps)], null);
    await processador.processar(job);
    expect(await ler(nota.id)).toMatchObject({ status: 'emitida', ibsCbsOficial: null });
  });

  it('a DPS sai da FOTOGRAFIA: editar Tomador, Prestador e Serviço depois não muda o corpo enviado', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    expect((await chamar(`/tomadores/${c.tomadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { nome: 'Outro Nome SA' } })).status).toBe(200);
    expect((await chamar(`/prestadores/${c.prestadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { email: 'novo@acme.com' } })).status).toBe(200);
    expect((await chamar(`/servicos/${c.servicoId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { nbs: '115022000', descricao: 'Descrição nova do serviço' } })).status).toBeLessThan(500);
    prepararFalsos([emitidaFalsa(nota.idDps)]);
    await processador.processar(job);
    const [req] = emissor.emissoes();
    expect(req!.corpo.dps.tomador.nome).toBe('Cliente Exemplo Ltda');
    expect(req!.corpo.dps.prestador.email).toBe('a@acme.com');
    expect(req!.corpo.dps.servico.descricao).toBe('Desenvolvimento de software sob demanda');
  });

  it('Tomador do exterior: DPS de exportação com comExt e NIF', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario('exterior');
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([emitidaFalsa(nota.idDps)]);
    await processador.processar(job);
    const [req] = emissor.emissoes();
    expect(req!.corpo.dps.tomador).toMatchObject({ nif: '123456789', nome: 'Acme Inc', endereco: { exterior: { pais: 'US' } } });
    expect(req!.corpo.dps.tomador.cnpj).toBeUndefined();
    expect(req!.corpo.dps.servico.comercioExterior).toMatchObject({ moeda: '220', modoPrestacao: '1' });
  });

  it('logs sem dados sensíveis', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const { nota, job } = await novaNota(c, '2026-11-30');
    prepararFalsos([emitidaFalsa(nota.idDps)]);
    const linhas: string[] = [];
    const { Logger } = await import('@nestjs/common');
    const original = Logger.prototype.log;
    Logger.prototype.log = function (m: unknown) { linhas.push(String(m)); };
    try {
      await processador.processar(job);
    } finally {
      Logger.prototype.log = original;
    }
    const todo = linhas.join('\n');
    expect(todo).not.toContain('11222333000181');
    expect(todo).not.toContain('<?xml');
  });

  // POST /notas/previa e GET /notas
  const corpoNota = (c: Cenario, extra: object = {}) => ({ prestadorId: c.prestadorId, servicoId: c.servicoId, tomadorId: c.tomadorId, competencia: '2026-11-30', valorServico: '1500.00', ...extra });

  it('POST /notas/previa: valida como POST /notas, devolve o motivo em 2026 e não grava nada', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    expect((await chamar('/notas/previa', { metodo: 'POST', corpo: corpoNota(c) })).status).toBe(401);
    const antes = (await banco.db.select().from(notas).where(eq(notas.prestadorId, c.prestadorId))).length;
    const r = await chamar('/notas/previa', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ disponivel: false, motivo: 'Em 2026 o Simples não recolhe IBS/CBS na NFS-e.', competencia: '2026-11-30', cbs: null, ibs: null, total: null });
    // mesmas validações
    expect((await chamar('/notas/previa', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { valorServico: '0' }) })).status).toBe(400);
    expect((await chamar('/notas/previa', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { competencia: '2999-01-01' }) })).corpo).toMatchObject({ codigo: 'COMPETENCIA_FUTURA' });
    expect((await chamar('/notas/previa', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c, { tomadorId: '00000000-0000-4000-8000-000000000000' }) })).status).toBe(404);
    // nada gravado: nem nota, nem número da DPS
    expect((await banco.db.select().from(notas).where(eq(notas.prestadorId, c.prestadorId))).length).toBe(antes);
    expect((await banco.db.select().from(seriesDps).where(eq(seriesDps.cnpj, c.cnpj))).length).toBe(0);
  });

  it('previa de 2027+ devolve CBS, IBS e total da calculadora', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const p = await servicoNotas.previa(c.contaId, corpoNota(c, { competencia: '2027-03-15' }) as never, AGORA_2027);
    expect(p).toEqual({ disponivel: true, motivo: null, competencia: '2027-03-15', baseCalculo: '1500.00', cbs: { aliquota: '2.22', valor: '33.30' }, ibs: { aliquota: '0.03', valor: '0.45' }, total: '33.75' });
    expect((await banco.db.select().from(seriesDps).where(eq(seriesDps.cnpj, c.cnpj))).length).toBe(0);
  });

  it('GET /notas traz o nome do Tomador da fotografia, mesmo depois de editar o cadastro', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const criada = await chamar('/notas', { metodo: 'POST', cookie: c.cookie, corpo: corpoNota(c) });
    expect(criada.status).toBe(201);
    await chamar(`/tomadores/${c.tomadorId}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { nome: 'Outro Nome SA' } });
    const lista = await chamar('/notas', { cookie: c.cookie });
    expect(lista.corpo.itens).toHaveLength(1);
    expect(lista.corpo.itens[0]).toMatchObject({ id: criada.corpo.id, tomadorNome: 'Cliente Exemplo Ltda' });
  });
});
