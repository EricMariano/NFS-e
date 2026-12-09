import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { NOME_COOKIE_SESSAO } from '../auth/cookie.js';

export function construirDocumento(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('NFS-e API')
    .setDescription('API do micro-SaaS de NFS-e com simulador de IBS/CBS.')
    .setVersion('0.1.0')
    .addApiKey({ type: 'apiKey', in: 'cookie', name: NOME_COOKIE_SESSAO, description: 'Sessão aberta por POST /auth/login ou /auth/cadastro.' }, 'sessao')
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Swagger UI em /docs, só fora de produção. */
export function montarSwaggerUi(app: INestApplication, env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV === 'production') return;
  SwaggerModule.setup('docs', app, construirDocumento(app));
}
