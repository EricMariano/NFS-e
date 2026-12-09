import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { PrestadoresModule } from './prestadores.module.js';

const valido = {
  cnpj: '12.345.678/0001-95',
  razaoSocial: 'Acme Tecnologia Ltda',
  nomeFantasia: 'Acme',
  codigoMunicipio: '3550308',
  inscricaoMunicipal: '123456',
  email: 'Fiscal@Acme.com',
  anexoPadrao: 'III',
  atividadeSnPadrao: 8,
};
let seq = 0;

describe('prestadores (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule],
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
      body: JSON.stringify({ nomeConta: 'Conta', email: `p${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    return r.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  const criar = (cookie: string, extra: object = {}) => chamar('/prestadores', { metodo: 'POST', cookie, corpo: { ...valido, ...extra } });

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/prestadores')).status).toBe(401);
  });

  it('cria normalizando CNPJ e e-mail, com padrões da DPS e certificado vazio', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const r = await criar(cookie);
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({
      cnpj: '12345678000195',
      email: 'fiscal@acme.com',
      opSimpNac: 3,
      regApTribSN: 1,
      anexoPadrao: 'III',
      atividadeSnPadrao: 8,
      certificadoId: null,
      certificadoTitular: null,
      certificadoValidoAte: null,
    });
  });

  const invalidos: [string, object][] = [
    ['CNPJ com DV errado', { cnpj: '12345678000196' }],
    ['município com UF inexistente', { codigoMunicipio: '9950308' }],
    ['CNPJ alfanumérico com DV errado', { cnpj: '12ABC34501DE34' }],
    ['município curto', { codigoMunicipio: '35503' }],
    ['anexo inexistente', { anexoPadrao: 'VI' }],
    ['atividade inexistente', { atividadeSnPadrao: 5 }],
    ['regApTribSN fora da faixa', { regApTribSN: 4 }],
    ['e-mail inválido', { email: 'x' }],
    ['opSimpNac enviado (MEI)', { opSimpNac: 2 }],
  ];
  for (const [nome, extra] of invalidos) {
    it(`rejeita ${nome} com 400`, async (ctx) => {
      if (!noAr) ctx.skip();
      const cookie = await novaConta();
      expect((await criar(cookie, extra)).status).toBe(400);
    });
  }

  it('CNPJ duplicado na mesma conta é 409; em outra conta é permitido', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await novaConta();
    const b = await novaConta();
    expect((await criar(a)).status).toBe(201);
    expect((await criar(a, { cnpj: '12345678000195' })).status).toBe(409);
    expect((await criar(b)).status).toBe(201);
  });

  it('isola contas: lista, leitura, edição e remoção de outra conta', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await novaConta();
    const b = await novaConta();
    const { corpo: p } = await criar(a, { cnpj: '11222333000181' });
    expect((await chamar('/prestadores', { cookie: b })).corpo).toEqual([]);
    expect((await chamar(`/prestadores/${p.id}`, { cookie: b })).status).toBe(404);
    expect((await chamar(`/prestadores/${p.id}`, { metodo: 'PATCH', cookie: b, corpo: { razaoSocial: 'Invasor' } })).status).toBe(404);
    expect((await chamar(`/prestadores/${p.id}`, { metodo: 'DELETE', cookie: b })).status).toBe(404);
    const dono = await chamar(`/prestadores/${p.id}`, { cookie: a });
    expect(dono.status).toBe(200);
    expect(dono.corpo.razaoSocial).toBe('Acme Tecnologia Ltda');
    expect((await chamar('/prestadores', { cookie: a })).corpo.map((x: any) => x.id)).toContain(p.id);
  });

  it('atualiza parcialmente, limpa opcionais, não troca CNPJ e remove', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const { corpo: p } = await criar(cookie, { cnpj: '00000000000191' });
    const url = `/prestadores/${p.id}`;
    const r = await chamar(url, { metodo: 'PATCH', cookie, corpo: { razaoSocial: 'Novo Nome', inscricaoMunicipal: null, anexoPadrao: 'V' } });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ razaoSocial: 'Novo Nome', inscricaoMunicipal: null, anexoPadrao: 'V', nomeFantasia: 'Acme', cnpj: '00000000000191' });
    expect(r.corpo.atualizadoEm >= p.atualizadoEm).toBe(true);
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { cnpj: '11222333000181' } })).status).toBe(400);
    expect((await chamar(url, { metodo: 'PATCH', cookie, corpo: { razaoSocial: null } })).status).toBe(400);
    expect((await chamar(url, { metodo: 'DELETE', cookie })).status).toBe(204);
    expect((await chamar(url, { cookie })).status).toBe(404);
    expect((await chamar('/prestadores/nao-e-uuid', { cookie })).status).toBe(400);
  });
});
