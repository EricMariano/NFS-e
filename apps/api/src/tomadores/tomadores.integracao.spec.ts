import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { TomadoresModule } from './tomadores.module.js';

const enderecoNacional = { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040-020' } };
const enderecoExterior = {
  logradouro: 'Market Street', numero: '1', bairro: 'Downtown',
  exterior: { pais: 'us', codigoPostal: '94105', cidade: 'San Francisco', estadoProvinciaRegiao: 'California' },
};
const pj = { tipo: 'pj', cnpj: '11.222.333/0001-81', nome: 'Cliente Exemplo Ltda', email: 'Fin@Cliente.com', telefone: '(21) 3333-4444', endereco: enderecoNacional };
const pf = { tipo: 'pf', cpf: '529.982.247-25', nome: 'Maria da Silva' };
const exterior = { tipo: 'exterior', nif: '123456789', nome: 'Acme Inc', endereco: enderecoExterior };
let seq = 0;

describe('tomadores (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, TomadoresModule],
    })
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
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
      body: JSON.stringify({ nomeConta: 'Conta', email: `t${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    return r.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  const criar = (cookie: string, corpo: object) => chamar('/tomadores', { metodo: 'POST', cookie, corpo });

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/tomadores')).status).toBe(401);
  });

  it('PJ: normaliza CNPJ, e-mail, telefone e CEP', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const r = await criar(cookie, pj);
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({
      tipo: 'pj', cnpj: '11222333000181', cpf: null, nif: null, motivoSemNif: null, email: 'fin@cliente.com', telefone: '2133334444',
      endereco: { logradouro: 'Rua Exemplo', numero: '100', complemento: null, bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' }, exterior: null },
    });
    expect((await chamar(`/tomadores/${r.corpo.id}`, { cookie })).corpo).toEqual(r.corpo);
  });

  it('PJ com CNPJ alfanumérico (DV da Receita)', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const r = await criar(cookie, { ...pj, cnpj: '12.abc.345/01de-35' });
    expect(r.status).toBe(201);
    expect(r.corpo.cnpj).toBe('12ABC34501DE35');
    expect((await criar(cookie, { ...pj, cnpj: '12ABC34501DE34' })).status).toBe(400);
  });

  it('PF: sem endereço ou com endereço nacional; CPF normalizado', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const r = await criar(cookie, pf);
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ tipo: 'pf', cpf: '52998224725', cnpj: null, endereco: null });
    const r2 = await criar(cookie, { tipo: 'pf', cpf: '11144477735', nome: 'João', endereco: enderecoNacional });
    expect(r2.status).toBe(201);
    expect(r2.corpo.endereco.nacional.municipio).toBe('3304557');
  });

  it('exterior: NIF ou motivo de não ter, país em maiúsculo e endereço no exterior', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const r = await criar(cookie, exterior);
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({
      tipo: 'exterior', nif: '123456789', motivoSemNif: null, cnpj: null, cpf: null,
      endereco: { nacional: null, exterior: { pais: 'US', codigoPostal: '94105', cidade: 'San Francisco', estadoProvinciaRegiao: 'California' } },
    });
    const r2 = await criar(cookie, { tipo: 'exterior', motivoSemNif: 1, nome: 'Sem NIF Ltd', endereco: enderecoExterior });
    expect(r2.status).toBe(201);
    expect(r2.corpo).toMatchObject({ nif: null, motivoSemNif: 1 });
  });

  const recusados: [string, object, object][] = [
    ['CNPJ com DV errado', pj, { cnpj: '11222333000182' }],
    ['CPF com DV errado', pf, { cpf: '52998224724' }],
    ['pj sem endereço', pj, { endereco: undefined }],
    ['pj com CPF junto', pj, { cpf: '52998224725' }],
    ['tipo desconhecido', pj, { tipo: 'mei' }],
    ['exterior sem NIF nem motivo', exterior, { nif: undefined }],
    ['exterior com NIF e motivo', exterior, { motivoSemNif: 1 }],
    ['cNaoNIF 0 (E0226)', { ...exterior, nif: undefined }, { motivoSemNif: 0 }],
    ['exterior sem endereço (E0242)', exterior, { endereco: undefined }],
    ['exterior com país BR (E0246)', exterior, { endereco: { ...enderecoExterior, exterior: { ...enderecoExterior.exterior, pais: 'BR' } } }],
    ['exterior com endereço nacional', exterior, { endereco: enderecoNacional }],
    ['endereço com nacional e exterior', pj, { endereco: { ...enderecoNacional, exterior: enderecoExterior.exterior } }],
    ['município de UF inexistente', pj, { endereco: { ...enderecoNacional, nacional: { municipio: '9900000', cep: '20040020' } } }],
    ['CEP curto', pj, { endereco: { ...enderecoNacional, nacional: { municipio: '3304557', cep: '2004002' } } }],
    ['nome ausente', pj, { nome: undefined }],
    ['e-mail inválido', pj, { email: 'sem-arroba' }],
    ['telefone curto', pj, { telefone: '123' }],
    ['campo desconhecido', pj, { foo: 1 }],
  ];
  for (const [nome, base_, mudanca] of recusados) {
    it(`recusa: ${nome}`, async (ctx) => {
      if (!noAr) ctx.skip();
      const cookie = await novaConta();
      expect((await criar(cookie, { ...base_, ...mudanca })).status).toBe(400);
    });
  }

  it('município com DV convencional errado mas UF válida é aceito', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const r = await criar(cookie, { ...pj, endereco: { ...enderecoNacional, nacional: { municipio: '3550309', cep: '01001000' } } });
    expect(r.status).toBe(201);
  });

  it('documento repetido na conta dá 409; em outra conta é permitido', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await novaConta();
    const b = await novaConta();
    expect((await criar(a, pj)).status).toBe(201);
    expect((await criar(a, pj)).status).toBe(409);
    expect((await criar(a, pf)).status).toBe(201);
    expect((await criar(a, pf)).status).toBe(409);
    expect((await criar(b, pj)).status).toBe(201);
  });

  it('lista com filtro por tipo, ordenada por nome', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    await criar(cookie, pj);
    await criar(cookie, pf);
    await criar(cookie, exterior);
    const todos = (await chamar('/tomadores', { cookie })).corpo as { nome: string }[];
    expect(todos.map((t) => t.nome)).toEqual(['Acme Inc', 'Cliente Exemplo Ltda', 'Maria da Silva']);
    const so = (await chamar('/tomadores?tipo=exterior', { cookie })).corpo as { tipo: string }[];
    expect(so.map((t) => t.tipo)).toEqual(['exterior']);
    expect((await chamar('/tomadores?tipo=xx', { cookie })).status).toBe(400);
  });

  it('PATCH mescla e confere as regras do tipo sobre o resultado', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const { corpo: e } = await criar(cookie, exterior);
    const url = `/tomadores/${e.id}`;
    // troca NIF por motivo: precisa limpar o NIF
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { motivoSemNif: 2 } })).status).toBe(400);
    const ok = await chamar(url, { metodo: 'PATCH', cookie, corpo: { nif: null, motivoSemNif: 2, nome: 'Acme Corp' } });
    expect(ok.status).toBe(200);
    expect(ok.corpo).toMatchObject({ nif: null, motivoSemNif: 2, nome: 'Acme Corp', email: null });
    expect(ok.corpo.endereco.exterior.pais).toBe('US');
    // endereço nacional no exterior, tipo imutável, nome nulo, campo de outro tipo
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { endereco: enderecoNacional } })).status).toBe(400);
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { tipo: 'pj' } })).status).toBe(400);
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { nome: null } })).status).toBe(400);
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { cnpj: '11222333000181' } })).status).toBe(400);
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: {} })).status).toBe(200);

    const { corpo: p } = await criar(cookie, pj);
    const urlPj = `/tomadores/${p.id}`;
    expect((await chamar(urlPj, { metodo: 'PATCH', cookie, corpo: { endereco: null } })).status).toBe(400); // pj exige endereço
    const novo = await chamar(urlPj, { metodo: 'PATCH', cookie, corpo: { cnpj: '12abc34501de35', email: null, telefone: '' } });
    expect(novo.corpo).toMatchObject({ cnpj: '12ABC34501DE35', email: null, telefone: null });

    const { corpo: f } = await criar(cookie, { ...pf, endereco: enderecoNacional });
    const semEnd = await chamar(`/tomadores/${f.id}`, { metodo: 'PATCH', cookie, corpo: { endereco: null } });
    expect(semEnd.corpo.endereco).toBeNull();
  });

  it('PATCH para documento já usado na conta dá 409', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    await criar(cookie, pj);
    const { corpo: outro } = await criar(cookie, { ...pj, cnpj: '00000000000191' });
    expect((await chamar(`/tomadores/${outro.id}`, { metodo: 'PATCH', cookie, corpo: { cnpj: '11222333000181' } })).status).toBe(409);
  });

  it('isola contas: outra conta não vê, altera nem remove', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await novaConta();
    const b = await novaConta();
    const { corpo: t } = await criar(a, pj);
    const url = `/tomadores/${t.id}`;
    expect((await chamar(url, { cookie: b })).status).toBe(404);
    expect((await chamar(url, { metodo: 'PATCH', cookie: b, corpo: { nome: 'Invadido' } })).status).toBe(404);
    expect((await chamar(url, { metodo: 'DELETE', cookie: b })).status).toBe(404);
    expect((await chamar('/tomadores', { cookie: b })).corpo).toEqual([]);
    expect((await chamar(url, { cookie: a })).corpo.nome).toBe('Cliente Exemplo Ltda');
    expect((await chamar('/tomadores/nao-e-uuid', { cookie: a })).status).toBe(400);
  });

  it('remove', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const { corpo: t } = await criar(cookie, pf);
    expect((await chamar(`/tomadores/${t.id}`, { metodo: 'DELETE', cookie })).status).toBe(204);
    expect((await chamar(`/tomadores/${t.id}`, { cookie })).status).toBe(404);
  });
});
