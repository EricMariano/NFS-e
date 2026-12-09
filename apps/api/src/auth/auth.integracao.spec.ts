import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { sessoes } from '../db/schema.js';
import { AuthModule } from './auth.module.js';
import { INTERVALO_RENOVACAO_MS, MAX_FALHAS_LOGIN } from './auth.service.js';
import { NOME_COOKIE_SESSAO } from './cookie.js';
import { ContaId } from './sessao.js';
import { Publico } from './publico.decorator.js';

@Controller('teste')
class TesteController {
  @Get('conta')
  conta(@ContaId() contaId: string) {
    return { contaId };
  }

  @Publico()
  @Get('aberta')
  aberta() {
    return { ok: true };
  }
}

const SENHA = 'senha-de-teste-123';
let seq = 0;
const novoEmail = () => `Usuario${++seq}@Exemplo.com`;

describe('autenticação (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule],
      controllers: [TesteController],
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

  async function chamar(caminho: string, opcoes: { metodo?: string; corpo?: unknown; cookie?: string } = {}) {
    const r = await fetch(base + caminho, {
      method: opcoes.metodo ?? 'GET',
      headers: {
        ...(opcoes.corpo !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opcoes.cookie ? { cookie: opcoes.cookie } : {}),
      },
      body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
    });
    const texto = await r.text();
    return { status: r.status, corpo: texto ? (JSON.parse(texto) as Record<string, any>) : undefined, headers: r.headers };
  }
  const cookieDe = (h: Headers) => h.getSetCookie().find((c) => c.startsWith(`${NOME_COOKIE_SESSAO}=`))!;
  const paraEnvio = (setCookie: string) => setCookie.split(';')[0]!;
  const cadastrar = (email = novoEmail(), nomeConta = 'Minha empresa') =>
    chamar('/auth/cadastro', { metodo: 'POST', corpo: { nomeConta, email, senha: SENHA } });

  it('fluxo cadastro → eu → logout → eu (401) → login → eu', async (ctx) => {
    if (!noAr) ctx.skip();
    const email = novoEmail();
    const cad = await cadastrar(email);
    expect(cad.status).toBe(201);
    expect(cad.corpo).toMatchObject({ usuario: { email: email.toLowerCase() }, conta: { nome: 'Minha empresa' } });
    expect(JSON.stringify(cad.corpo)).not.toMatch(/senha|hash/i);

    const setCookie = cookieDe(cad.headers);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).not.toMatch(/Secure/i); // fora de produção
    const cookie = paraEnvio(setCookie);

    const eu = await chamar('/auth/eu', { cookie });
    expect(eu.status).toBe(200);
    expect(eu.corpo?.usuario.email).toBe(email.toLowerCase());

    const out = await chamar('/auth/logout', { metodo: 'POST', cookie });
    expect(out.status).toBe(204);
    expect((await chamar('/auth/eu', { cookie })).status).toBe(401);

    const login = await chamar('/auth/login', { metodo: 'POST', corpo: { email: email.toUpperCase(), senha: SENHA } });
    expect(login.status).toBe(200);
    const eu2 = await chamar('/auth/eu', { cookie: paraEnvio(cookieDe(login.headers)) });
    expect(eu2.status).toBe(200);
    expect(eu2.corpo?.conta.id).toBe(cad.corpo?.conta.id);
  });

  it('o token do cookie não é gravado no banco (só o hash)', async (ctx) => {
    if (!noAr) ctx.skip();
    const cad = await cadastrar();
    const token = paraEnvio(cookieDe(cad.headers)).split('=')[1]!;
    const linhas = await banco.db.select().from(sessoes);
    expect(linhas.some((l) => l.idHash === token)).toBe(false);
  });

  it('login rotaciona: a sessão anterior do navegador deixa de valer e o token é novo', async (ctx) => {
    if (!noAr) ctx.skip();
    const email = novoEmail();
    const cad = await cadastrar(email);
    const antigo = paraEnvio(cookieDe(cad.headers));
    const login = await chamar('/auth/login', { metodo: 'POST', cookie: antigo, corpo: { email, senha: SENHA } });
    const novo = paraEnvio(cookieDe(login.headers));
    expect(novo).not.toBe(antigo);
    expect((await chamar('/auth/eu', { cookie: antigo })).status).toBe(401);
    expect((await chamar('/auth/eu', { cookie: novo })).status).toBe(200);
  });

  it('rota protegida sem sessão ou com cookie inválido devolve 401; rota pública abre', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/teste/conta')).status).toBe(401);
    expect((await chamar('/auth/eu')).status).toBe(401);
    expect((await chamar('/teste/conta', { cookie: `${NOME_COOKIE_SESSAO}=forjado` })).status).toBe(401);
    expect((await chamar('/teste/aberta')).status).toBe(200);
  });

  it('@ContaId entrega a conta da sessão, e contas diferentes não se misturam', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await cadastrar();
    const b = await cadastrar();
    const ra = await chamar('/teste/conta', { cookie: paraEnvio(cookieDe(a.headers)) });
    const rb = await chamar('/teste/conta', { cookie: paraEnvio(cookieDe(b.headers)) });
    expect(ra.corpo?.contaId).toBe(a.corpo?.conta.id);
    expect(rb.corpo?.contaId).toBe(b.corpo?.conta.id);
    expect(ra.corpo?.contaId).not.toBe(rb.corpo?.contaId);
  });

  it('e-mail duplicado (mesmo com caixa diferente) devolve 409', async (ctx) => {
    if (!noAr) ctx.skip();
    const email = novoEmail();
    expect((await cadastrar(email)).status).toBe(201);
    expect((await cadastrar(email.toUpperCase())).status).toBe(409);
  });

  it('valida a entrada: senha curta, e-mail inválido e campos extras dão 400', async (ctx) => {
    if (!noAr) ctx.skip();
    const post = (corpo: unknown) => chamar('/auth/cadastro', { metodo: 'POST', corpo });
    expect((await post({ nomeConta: 'X Ltda', email: novoEmail(), senha: 'curta' })).status).toBe(400);
    expect((await post({ nomeConta: 'X Ltda', email: 'nao-e-email', senha: SENHA })).status).toBe(400);
    expect((await post({ nomeConta: 'X Ltda', email: novoEmail(), senha: SENHA, contaId: 'x' })).status).toBe(400);
  });

  it('senha errada e e-mail inexistente dão a mesma resposta 401', async (ctx) => {
    if (!noAr) ctx.skip();
    const email = novoEmail();
    await cadastrar(email);
    const errada = await chamar('/auth/login', { metodo: 'POST', corpo: { email, senha: 'outra-senha-xyz' } });
    const inexistente = await chamar('/auth/login', { metodo: 'POST', corpo: { email: novoEmail(), senha: SENHA } });
    expect(errada.status).toBe(401);
    expect(inexistente.status).toBe(401);
    expect(errada.corpo?.message).toBe(inexistente.corpo?.message);
  });

  it('bloqueia o login após falhas repetidas (429), mesmo com a senha certa, e é por e-mail', async (ctx) => {
    if (!noAr) ctx.skip();
    const email = novoEmail();
    await cadastrar(email);
    const tentar = (e: string, senha: string) => chamar('/auth/login', { metodo: 'POST', corpo: { email: e, senha } });
    for (let i = 0; i < MAX_FALHAS_LOGIN; i++) expect((await tentar(email, 'errada-errada-1')).status).toBe(401);
    expect((await tentar(email, SENHA)).status).toBe(429);
    // outro e-mail não é afetado
    const outro = novoEmail();
    await cadastrar(outro);
    expect((await tentar(outro, SENHA)).status).toBe(200);
  });

  it('login bem-sucedido zera as falhas anteriores', async (ctx) => {
    if (!noAr) ctx.skip();
    const email = novoEmail();
    await cadastrar(email);
    const tentar = (senha: string) => chamar('/auth/login', { metodo: 'POST', corpo: { email, senha } });
    for (let i = 0; i < MAX_FALHAS_LOGIN - 1; i++) await tentar('errada-errada-1');
    expect((await tentar(SENHA)).status).toBe(200);
    for (let i = 0; i < MAX_FALHAS_LOGIN - 1; i++) expect((await tentar('errada-errada-1')).status).toBe(401);
    expect((await tentar(SENHA)).status).toBe(200);
  });

  it('sessão expirada devolve 401', async (ctx) => {
    if (!noAr) ctx.skip();
    const cad = await cadastrar();
    const cookie = paraEnvio(cookieDe(cad.headers));
    await banco.db.update(sessoes).set({ expiraEm: new Date(Date.now() - 1000) });
    expect((await chamar('/auth/eu', { cookie })).status).toBe(401);
  });

  it('renova a expiração e o cookie quando a sessão está em uso há mais de uma hora', async (ctx) => {
    if (!noAr) ctx.skip();
    const cad = await cadastrar();
    const cookie = paraEnvio(cookieDe(cad.headers));
    const antigo = new Date(Date.now() - INTERVALO_RENOVACAO_MS - 60_000);
    await banco.db
      .update(sessoes)
      .set({ ultimoUsoEm: antigo, expiraEm: new Date(Date.now() + 60_000) })
      .where(eq(sessoes.contaId, cad.corpo?.conta.id));
    const r = await chamar('/auth/eu', { cookie });
    expect(r.status).toBe(200);
    expect(cookieDe(r.headers)).toContain(cookie.split('=')[1]!);
    const [s] = await banco.db.select().from(sessoes).where(eq(sessoes.contaId, cad.corpo?.conta.id));
    expect(s!.expiraEm.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  });

  it('logout sem sessão é idempotente', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/auth/logout', { metodo: 'POST' })).status).toBe(204);
  });
});
