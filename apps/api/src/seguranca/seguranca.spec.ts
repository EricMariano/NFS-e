import { Body, Controller, Get, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarApp } from '../configurar-app.js';
import { Publico } from '../auth/publico.decorator.js';
import { origensPermitidas } from './csrf.js';

// Controller sem guard de sessão: o foco aqui são Origin, headers, limites e tamanho de corpo.
@Controller()
class EcoController {
  @Publico() @Get('eco') ler() { return { ok: true }; }
  @Publico() @Post('eco') escrever(@Body() corpo: unknown) { return { ok: true, corpo: typeof corpo }; }
  @Publico() @Post('auth/login') login() { return { ok: true }; }
  @Publico() @Post('auth/cadastro') cadastro() { return { ok: true }; }
  @Publico() @Post('prestadores/:id/certificado') cert() { return { ok: true }; }
}

describe('segurança HTTP', () => {
  let app: INestApplication;
  let base: string;
  const WEB = 'https://app.exemplo.com';

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ controllers: [EcoController] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app, {
      origensPermitidas: [WEB, 'http://localhost:5180/'],
      limites: {
        login: { max: 3, janelaMs: 60_000 },
        cadastro: { max: 2, janelaMs: 60_000 },
        certificado: { max: 2, janelaMs: 60_000 },
      },
    });
    await app.listen(0);
    base = await app.getUrl();
  });
  afterAll(async () => { await app?.close(); });

  const post = (caminho: string, headers: Record<string, string> = {}, corpo: unknown = {}) =>
    fetch(base + caminho, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(corpo) });

  it('CSRF: POST com Origin de outro site é 403; da SPA ou sem Origin passa', async () => {
    expect((await post('/eco', { origin: 'https://malicioso.example' })).status).toBe(403);
    expect((await post('/eco', { origin: 'null' })).status).toBe(403);
    expect((await post('/eco', { referer: 'https://malicioso.example/pagina' })).status).toBe(403);
    expect((await post('/eco', { origin: WEB })).status).toBe(201);
    expect((await post('/eco', { origin: 'http://localhost:5180' })).status).toBe(201);
    expect((await post('/eco', { referer: `${WEB}/notas` })).status).toBe(201);
    expect((await post('/eco')).status).toBe(201);
  });

  it('CSRF: GET não é verificado', async () => {
    expect((await fetch(base + '/eco', { headers: { origin: 'https://malicioso.example' } })).status).toBe(200);
  });

  it('ORIGENS_PERMITIDAS tem precedência sobre WEB_ORIGIN', () => {
    expect(origensPermitidas({ ORIGENS_PERMITIDAS: 'https://a.com, https://b.com/', WEB_ORIGIN: 'https://c.com' })).toEqual(['https://a.com', 'https://b.com']);
    expect(origensPermitidas({ WEB_ORIGIN: 'https://c.com' })).toEqual(['https://c.com']);
  });

  it('headers de segurança nas respostas', async () => {
    const r = await fetch(base + '/eco');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    const csp = r.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(r.headers.get('x-powered-by')).toBeNull();
  });

  it('corpo JSON acima de 100 KB é 413; malformado é 400', async () => {
    const grande = await post('/eco', {}, { x: 'a'.repeat(101 * 1024) });
    expect(grande.status).toBe(413);
    const ruim = await fetch(base + '/eco', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{nao-json' });
    expect(ruim.status).toBe(400);
  });

  it('rate limit: login, cadastro e certificado respondem 429 com Retry-After', async () => {
    for (const [caminho, max] of [['/auth/login', 3], ['/auth/cadastro', 2], ['/prestadores/x/certificado', 2]] as const) {
      for (let i = 0; i < max; i++) expect((await post(caminho)).status).toBe(201);
      const r = await post(caminho);
      expect(r.status).toBe(429);
      expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    }
    expect((await post('/eco')).status).toBe(201); // outras rotas não são limitadas
  });
});
