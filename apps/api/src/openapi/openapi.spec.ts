import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { CAMINHO_OPENAPI } from './caminho.js';
import { montarSwaggerUi } from './documento.js';
import { gerarOpenApiJson } from './gerar.js';

describe('OpenAPI', () => {
  it('packages/contratos/openapi.json está atualizado (rode `pnpm --filter @nfse/api openapi:gerar`)', async () => {
    const atual = readFileSync(CAMINHO_OPENAPI, 'utf8');
    expect(await gerarOpenApiJson()).toBe(atual);
  });

  it('documenta o cookie de sessão e os DTOs de auth', () => {
    const doc = JSON.parse(readFileSync(CAMINHO_OPENAPI, 'utf8'));
    expect(doc.components.securitySchemes.sessao).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'nfse_sessao' });
    expect(doc.components.schemas.CadastroDto.required).toEqual(['nomeConta', 'email', 'senha']);
    expect(doc.paths['/auth/eu'].get.security).toEqual([{ sessao: [] }]);
    expect(doc.paths['/auth/login'].post.security).toBeUndefined();
  });

  async function servir(env: NodeJS.ProcessEnv) {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = modulo.createNestApplication({ logger: false });
    montarSwaggerUi(app, env);
    await app.listen(0);
    return { app, base: await app.getUrl() };
  }

  it('serve /docs fora de produção e não em produção', async () => {
    const dev = await servir({ NODE_ENV: 'development' });
    const prod = await servir({ NODE_ENV: 'production' });
    try {
      expect((await fetch(`${dev.base}/docs`)).status).toBe(200);
      expect((await fetch(`${prod.base}/docs`)).status).not.toBe(200);
    } finally {
      await dev.app.close();
      await prod.app.close();
    }
  });
});
