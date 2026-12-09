import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { cookieSeguro } from './auth/cookie.js';
import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { FiltroExcecoes, middlewareCorrelacao } from './log/http.js';
import { criarMiddlewareCsrf } from './seguranca/csrf.js';
import { aplicarLimites, limitesPadrao, type LimitesApi } from './seguranca/limite.js';

/** Corpo JSON máximo (o upload do certificado é multipart e tem limite próprio). */
export const LIMITE_JSON = '100kb';

export type OpcoesApp = { limites?: LimitesApi; origensPermitidas?: string[] };

/** Headers de segurança. A API só devolve JSON; o Swagger UI (/docs, fora de produção) precisa de scripts inline. */
export function middlewareHeaders(env: NodeJS.ProcessEnv = process.env) {
  const api = helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: cookieSeguro(env) ? { maxAge: 15552000, includeSubDomains: true } : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  const docs = helmet({ contentSecurityPolicy: false, strictTransportSecurity: false });
  return (req: Request, res: Response, next: NextFunction) => (req.path.startsWith('/docs') ? docs(req, res, next) : api(req, res, next));
}

/** Configuração HTTP comum a `main.ts` e aos testes de integração. */
export function configurarApp(app: INestApplication, opcoes: OpcoesApp = {}) {
  // Primeiro de todos: o id de correlação vale para o resto da cadeia e para o log de acesso.
  app.use(middlewareCorrelacao);
  app.useGlobalFilters(new FiltroExcecoes(app.get(HttpAdapterHost).httpAdapter));
  app.use(middlewareHeaders());
  app.use(cookieParser());
  app.use(criarMiddlewareCsrf(opcoes.origensPermitidas));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // Atrás de proxy reverso, TRUST_PROXY=1 faz req.ip ser o IP real do cliente (limite de login).
  const proxy = process.env.TRUST_PROXY;
  if (proxy) (app as NestExpressApplication).set('trust proxy', /^\d+$/.test(proxy) ? Number(proxy) : proxy);
  aplicarLimites((caminho, ...h) => app.use(caminho, ...h), opcoes.limites ?? limitesPadrao());
  (app as NestExpressApplication).useBodyParser('json', { limit: LIMITE_JSON });
}
