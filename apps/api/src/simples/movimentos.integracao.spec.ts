import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Decimal } from 'decimal.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { notas, servicos, tomadores } from '../db/schema.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { AliquotaEfetivaService } from './aliquota-efetiva.service.js';
import { calcularAliquotaEfetiva } from './aliquota-efetiva.js';
import { SimplesModule } from './simples.module.js';

const prestadorValido = {
  cnpj: '12.345.678/0001-95',
  razaoSocial: 'Acme Tecnologia Ltda',
  codigoMunicipio: '3550308',
  email: 'fiscal@acme.com',
  anexoPadrao: 'III',
  atividadeSnPadrao: 9,
};
let seq = 0;
let seqNota = 0;

describe('receita, folha e alíquota efetiva (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let servicoAliquota: AliquotaEfetivaService;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, SimplesModule],
    })
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
    servicoAliquota = modulo.get(AliquotaEfetivaService);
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
      body: JSON.stringify({ nomeConta: 'Conta', email: `m${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    const cookie = r.headers.getSetCookie()[0]!.split(';')[0]!;
    const corpo = (await r.json()) as { conta: { id: string } };
    return { cookie, contaId: corpo.conta.id };
  }
  /** Conta com um Prestador (atividade 09, Fator R). */
  async function cenario(extra: object = {}) {
    const { cookie, contaId } = await novaConta();
    const p = await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { ...prestadorValido, ...extra } });
    expect(p.status).toBe(201);
    return { cookie, contaId, id: p.corpo.id as string };
  }
  const lancar = (c: { cookie: string; id: string }, competencia: string, receitaBruta: string, folha = '0') =>
    chamar(`/prestadores/${c.id}/movimentos/${competencia}`, { metodo: 'PUT', cookie: c.cookie, corpo: { receitaBruta, folha } });

  /** Insere direto uma nota no estado pedido (o fluxo de emissão é de outro módulo). */
  async function inserirNota(c: { contaId: string; id: string }, o: { valor: string; status?: string; emitidaEm?: string }) {
    const [tomador] = await banco.db
      .insert(tomadores)
      .values({ contaId: c.contaId, tipo: 'pj', cnpj: `11222333${String(++seqNota).padStart(6, '0')}`, nome: 'Cliente' })
      .returning();
    const [servico] = await banco.db
      .insert(servicos)
      .values({ contaId: c.contaId, prestadorId: c.id, descricao: 'Software', nbs: '115022000', cTribNac: '010101', cst: '000', cClassTrib: '000001' })
      .returning();
    ++seqNota;
    await banco.db.insert(notas).values({
      contaId: c.contaId,
      prestadorId: c.id,
      tomadorId: tomador!.id,
      servicoId: servico!.id,
      competencia: '2027-01-15',
      valorServico: o.valor,
      descricao: 'Software',
      dhEmi: new Date(o.emitidaEm ?? '2027-01-15T12:00:00-03:00'),
      serie: 1,
      numero: seqNota,
      idDps: `DPS3550308299999999999999${String(seqNota).padStart(20, '0')}`.slice(0, 45),
      status: o.status ?? 'emitida',
      fotografia: {},
      emitidaEm: o.status === 'enfileirada' || o.status === 'rejeitada' ? null : new Date(o.emitidaEm ?? '2027-01-15T12:00:00-03:00'),
    });
  }

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    const id = '00000000-0000-4000-8000-000000000001';
    expect((await chamar(`/prestadores/${id}/movimentos`)).status).toBe(401);
    expect((await chamar(`/prestadores/${id}/aliquota-efetiva?competencia=2027-03`)).status).toBe(401);
    expect((await chamar(`/prestadores/${id}/conferencias-das/2027-03`, { metodo: 'PUT', corpo: {} })).status).toBe(401);
  });

  it('guarda as datas de início de atividade e de opção no Prestador e recusa data inexistente', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario({ dataInicioAtividade: '2024-03-15', dataOpcaoSimples: '2024-04-01' });
    const p = await chamar(`/prestadores/${c.id}`, { cookie: c.cookie });
    expect(p.corpo).toMatchObject({ dataInicioAtividade: '2024-03-15', dataOpcaoSimples: '2024-04-01' });
    const limpo = await chamar(`/prestadores/${c.id}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { dataOpcaoSimples: null } });
    expect(limpo.corpo).toMatchObject({ dataInicioAtividade: '2024-03-15', dataOpcaoSimples: null });
    const ruim = await chamar(`/prestadores/${c.id}`, { metodo: 'PATCH', cookie: c.cookie, corpo: { dataInicioAtividade: '2024-02-31' } });
    expect(ruim.status).toBe(400);
    const semDatas = await cenario();
    expect((await chamar(`/prestadores/${semDatas.id}`, { cookie: semDatas.cookie })).corpo).toMatchObject({ dataInicioAtividade: null, dataOpcaoSimples: null });
  });

  it('upsert por competência: substitui, normaliza casas, lista por intervalo e remove', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const a = await lancar(c, '2026-05', '1000', '300.5');
    expect(a.status).toBe(200);
    expect(a.corpo).toMatchObject({ competencia: '2026-05', receitaBruta: '1000.00', folha: '300.50', origemReceita: 'manual' });
    const b = await chamar(`/prestadores/${c.id}/movimentos/2026-05`, { metodo: 'PUT', cookie: c.cookie, corpo: { receitaBruta: '2000.00', folha: '0', origemReceita: 'notas' } });
    expect(b.corpo).toMatchObject({ receitaBruta: '2000.00', folha: '0.00', origemReceita: 'notas' });
    await lancar(c, '2026-06', '10.00');
    await lancar(c, '2026-07', '20.00');

    const todos = await chamar(`/prestadores/${c.id}/movimentos`, { cookie: c.cookie });
    expect(todos.corpo.map((m: any) => m.competencia)).toEqual(['2026-05', '2026-06', '2026-07']); // um só registro por competência
    const faixa = await chamar(`/prestadores/${c.id}/movimentos?de=2026-06&ate=2026-06`, { cookie: c.cookie });
    expect(faixa.corpo.map((m: any) => m.competencia)).toEqual(['2026-06']);

    expect((await chamar(`/prestadores/${c.id}/movimentos/2026-05`, { metodo: 'DELETE', cookie: c.cookie })).status).toBe(204);
    expect((await chamar(`/prestadores/${c.id}/movimentos/2026-05`, { metodo: 'DELETE', cookie: c.cookie })).status).toBe(404);
    expect((await chamar(`/prestadores/${c.id}/movimentos`, { cookie: c.cookie })).corpo).toHaveLength(2);
  });

  it('recusa valores e competências inválidos', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    for (const corpo of [
      { receitaBruta: '-1', folha: '0' },
      { receitaBruta: '1.005', folha: '0' },
      { receitaBruta: '1,50', folha: '0' },
      { receitaBruta: 10, folha: '0' },
      { receitaBruta: '10' },
      { receitaBruta: '10', folha: '0', origemReceita: 'outra' },
    ]) {
      expect((await chamar(`/prestadores/${c.id}/movimentos/2026-05`, { metodo: 'PUT', cookie: c.cookie, corpo })).status).toBe(400);
    }
    expect((await lancar(c, '2026-13', '10')).status).toBe(400);
    expect((await chamar(`/prestadores/${c.id}/movimentos?de=2026-1`, { cookie: c.cookie })).status).toBe(400);
    expect((await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-3`, { cookie: c.cookie })).status).toBe(400);
    expect((await chamar(`/prestadores/${c.id}/aliquota-efetiva`, { cookie: c.cookie })).status).toBe(400);
  });

  it('sugere a receita pela soma das notas emitidas no mês e não grava nada', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    const outro = await cenario();
    await inserirNota(c, { valor: '1000.10', emitidaEm: '2027-01-02T10:00:00-03:00' });
    await inserirNota(c, { valor: '2000.20', emitidaEm: '2027-01-31T23:30:00-03:00' }); // ainda janeiro em Brasília (já é fevereiro em UTC)
    await inserirNota(c, { valor: '500.00', emitidaEm: '2027-02-01T00:30:00-03:00' }); // fevereiro
    await inserirNota(c, { valor: '700.00', status: 'rejeitada', emitidaEm: '2027-01-10T10:00:00-03:00' }); // não emitida
    await inserirNota(c, { valor: '900.00', status: 'enfileirada', emitidaEm: '2027-01-11T10:00:00-03:00' });
    await inserirNota(outro, { valor: '9999.00', emitidaEm: '2027-01-12T10:00:00-03:00' }); // outro Prestador

    const jan = await chamar(`/prestadores/${c.id}/movimentos/2027-01/sugestao`, { cookie: c.cookie });
    expect(jan.corpo).toEqual({ competencia: '2027-01', receitaSugerida: '3000.30', quantidadeNotas: 2 });
    const fev = await chamar(`/prestadores/${c.id}/movimentos/2027-02/sugestao`, { cookie: c.cookie });
    expect(fev.corpo).toMatchObject({ receitaSugerida: '500.00', quantidadeNotas: 1 });
    const dez = await chamar(`/prestadores/${c.id}/movimentos/2026-12/sugestao`, { cookie: c.cookie });
    expect(dez.corpo).toMatchObject({ receitaSugerida: '0.00', quantidadeNotas: 0 });
    // Só sugere: o usuário decide.
    expect((await chamar(`/prestadores/${c.id}/movimentos`, { cookie: c.cookie })).corpo).toEqual([]);
  });

  it('calcula ponta a ponta com movimentos (RBT12 = 720.000,00 em 2027-03, caso da pesquisa)', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    // Janela de 2027-03: fev/2026 a jan/2027. Fator R = 201.600 / 720.000 = 0,28.
    await lancar(c, '2026-02', '720000.00', '201600.00');
    const r = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-03`, { cookie: c.cookie });
    expect(r.status).toBe(200);
    expect(r.corpo.memoria).toMatchObject({
      rbt12: '720000',
      folhaSomada: '201600',
      faixa: 3,
      anexoAplicado: 'III',
      fatorR: { atingeLimite: true },
      janela: { inicio: '2026-02', fim: '2027-01' },
    });
    expect(r.corpo.aliquotasEfetivas.fatorR).toBe(true);
    expect(r.corpo.aliquotasEfetivas.anexoIII.pCBSSN).toMatch(/^1\.8133/);
    expect(r.corpo.mesesSemLancamento).toHaveLength(11);
    expect(r.corpo.mesesSemLancamento).not.toContain('2026-02');
    expect(r.corpo.avisos.join(' ')).toMatch(/sem lançamento/);
    expect(r.corpo.memoriaLegivel.length).toBeGreaterThan(5);
    expect(r.corpo.statusConferencia).toBe('sem_conferencia');
    expect(r.corpo.conferencia).toBeNull();

    // Mesmo resultado do módulo puro com a mesma entrada.
    const direto = calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: { '2026-02': '720000.00' }, folhaMensal: { '2026-02': '201600.00' }, cAtivSN: '09' });
    expect(r.corpo.aliquotasEfetivas).toEqual(JSON.parse(JSON.stringify(direto.aliquotasEfetivas)));
    // O serviço injetável devolve o mesmo para outros módulos.
    expect(await servicoAliquota.obterAliquotasEfetivas(c.contaId, c.id, '2027-03')).toEqual(direto.aliquotasEfetivas);

    // Sem folha, o Fator R cai e a atividade 09 passa ao Anexo V.
    await lancar(c, '2026-02', '720000.00', '0');
    const v = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-03`, { cookie: c.cookie });
    expect(v.corpo.aliquotasEfetivas.fatorR).toBe(false);
    expect(v.corpo.memoria.anexoAplicado).toBe('V');
  });

  it('usa a data de início de atividade do Cadastro (3º mês de atividade em 2027)', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario({ dataInicioAtividade: '2027-03-02' });
    await lancar(c, '2027-03', '8000.00', '2000.00');
    await lancar(c, '2027-04', '7000.00');
    // PA 05/2027: RBT12 = 8.000 / (3 − 2) × 12 = 96.000 (exemplo do P&R 5.4.2).
    const r = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-05`, { cookie: c.cookie });
    expect(r.status).toBe(200);
    expect(r.corpo.memoria).toMatchObject({ rbt12: '96000', inicioAtividade: { mesDeAtividade: 3 }, faixa: 1 });
    expect(r.corpo.avisos.join(' ')).not.toMatch(/Sem a data de início/);
    // Competência anterior ao início: entrada inválida.
    const antes = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-02`, { cookie: c.cookie });
    expect(antes.status).toBe(422);
    expect(antes.corpo.codigo).toBe('ENTRADA_INVALIDA');
  });

  it('em 2026 devolve a memória sem aliquotasEfetivas e avisa', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    await lancar(c, '2026-01', '100000.00');
    const r = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2026-06`, { cookie: c.cookie });
    expect(r.status).toBe(200);
    expect(r.corpo.aliquotasEfetivas).toBeUndefined();
    expect(r.corpo.avisos.join(' ')).toMatch(/2026/);
    expect(await servicoAliquota.obterAliquotasEfetivas(c.contaId, c.id, '2026-06')).toBeUndefined();
  });

  it('responde 422 com o código quando está fora do escopo ou acima do limite da EPP', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    await lancar(c, '2026-02', '4000000.00');
    const fora = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-03`, { cookie: c.cookie });
    expect(fora.status).toBe(422);
    expect(fora.corpo).toMatchObject({ statusCode: 422, codigo: 'FORA_DO_ESCOPO' });
    await lancar(c, '2026-02', '5000000.00');
    const acima = await chamar(`/prestadores/${c.id}/aliquota-efetiva?competencia=2027-03`, { cookie: c.cookie });
    expect(acima.status).toBe(422);
    expect(acima.corpo.codigo).toBe('ACIMA_DO_LIMITE_EPP');
    await expect(servicoAliquota.obterAliquotasEfetivas(c.contaId, c.id, '2027-03')).rejects.toMatchObject({ status: 422 });
  });

  it('confere o extrato do DAS: confere dentro de 0,01 p.p., diverge acima e substitui a informada', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario();
    await lancar(c, '2026-02', '720000.00', '201600.00');
    const url = `/prestadores/${c.id}/aliquota-efetiva?competencia=2027-03`;
    const calculada = new Decimal((await chamar(url, { cookie: c.cookie })).corpo.memoria.anexos.III.aliquotaEfetiva);
    const informar = (valor: Decimal, valorDas?: string) =>
      chamar(`/prestadores/${c.id}/conferencias-das/2027-03`, { metodo: 'PUT', cookie: c.cookie, corpo: { aliquotaInformada: valor.toFixed(4), ...(valorDas ? { valorDas } : {}) } });

    const salvo = await informar(calculada.toDecimalPlaces(4), '1234.5');
    expect(salvo.status).toBe(200);
    expect(salvo.corpo).toMatchObject({ competencia: '2027-03', valorDas: '1234.50' });
    const ok = (await chamar(url, { cookie: c.cookie })).corpo;
    expect(ok.statusConferencia).toBe('confere');
    expect(ok.conferencia).toMatchObject({ anexoConferido: 'III', aliquotaCalculada: calculada.toFixed(4), aliquotaInformada: calculada.toFixed(4), valorDas: '1234.50' });
    expect(Math.abs(Number(ok.conferencia.diferenca))).toBeLessThan(0.0001);

    // Diferença de 0,008 confere; de 0,5 diverge, e a diferença é calculada − informada.
    await informar(calculada.plus('0.008'));
    expect((await chamar(url, { cookie: c.cookie })).corpo.statusConferencia).toBe('confere');
    await informar(calculada.minus('0.5'));
    const div = (await chamar(url, { cookie: c.cookie })).corpo;
    expect(div.statusConferencia).toBe('diverge');
    expect(div.conferencia.status).toBe('diverge');
    expect(div.conferencia.diferenca).toBe('0.5000');
    expect(div.conferencia.valorDas).toBeNull(); // regravou sem valor do DAS

    // Alíquota fora de 0 a 100 ou com mais de 4 casas é recusada.
    for (const aliquotaInformada of ['100.0001', '-1', '7.12345', 'abc']) {
      const r = await chamar(`/prestadores/${c.id}/conferencias-das/2027-03`, { metodo: 'PUT', cookie: c.cookie, corpo: { aliquotaInformada } });
      expect(r.status).toBe(400);
    }
  });

  it('isola as contas: nada do Prestador de outra conta aparece nem muda', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await cenario();
    const b = await cenario();
    await lancar(a, '2026-02', '720000.00', '201600.00');
    await inserirNota(a, { valor: '10.00', emitidaEm: '2027-01-12T10:00:00-03:00' });
    const intruso = { cookie: b.cookie };
    const alvo = `/prestadores/${a.id}`;

    expect((await chamar(`${alvo}/movimentos`, intruso)).status).toBe(404);
    expect((await chamar(`${alvo}/movimentos/2027-01/sugestao`, intruso)).status).toBe(404);
    expect((await lancar({ ...intruso, id: a.id }, '2026-03', '1')).status).toBe(404);
    expect((await chamar(`${alvo}/movimentos/2026-02`, { metodo: 'DELETE', ...intruso })).status).toBe(404);
    expect((await chamar(`${alvo}/aliquota-efetiva?competencia=2027-03`, intruso)).status).toBe(404);
    const conf = await chamar(`${alvo}/conferencias-das/2027-03`, { metodo: 'PUT', ...intruso, corpo: { aliquotaInformada: '1.0000' } });
    expect(conf.status).toBe(404);
    await expect(servicoAliquota.obterAliquotasEfetivas(b.contaId, a.id, '2027-03')).rejects.toMatchObject({ status: 404 });

    // Nada mudou para o dono; a conta B não enxerga o lançamento nem com Prestador próprio.
    const dono = await chamar(`${alvo}/movimentos`, { cookie: a.cookie });
    expect(dono.corpo).toHaveLength(1);
    expect((await chamar(`${alvo}/aliquota-efetiva?competencia=2027-03`, { cookie: a.cookie })).corpo.conferencia).toBeNull();
    expect((await chamar(`/prestadores/${b.id}/movimentos`, intruso)).corpo).toEqual([]);
    expect((await chamar(`/prestadores/${b.id}/aliquota-efetiva?competencia=2027-03`, intruso)).corpo.memoria.rbt12).toBe('0');
  });
});
