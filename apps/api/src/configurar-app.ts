import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { FiltroExcecoes, middlewareCorrelacao } from './log/http.js';

/** Configuração HTTP comum a `main.ts` e aos testes de integração. */
export function configurarApp(app: INestApplication) {
  // Primeiro de todos: o id de correlação vale para o resto da cadeia e para o log de acesso.
  app.use(middlewareCorrelacao);
  app.useGlobalFilters(new FiltroExcecoes(app.get(HttpAdapterHost).httpAdapter));
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // Atrás de proxy reverso, TRUST_PROXY=1 faz req.ip ser o IP real do cliente (limite de login).
  const proxy = process.env.TRUST_PROXY;
  if (proxy) (app as NestExpressApplication).set('trust proxy', /^\d+$/.test(proxy) ? Number(proxy) : proxy);
}
