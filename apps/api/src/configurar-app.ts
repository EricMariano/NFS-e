import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';

/** Configuração HTTP comum a `main.ts` e aos testes de integração. */
export function configurarApp(app: INestApplication) {
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // Atrás de proxy reverso, TRUST_PROXY=1 faz req.ip ser o IP real do cliente (limite de login).
  const proxy = process.env.TRUST_PROXY;
  if (proxy) (app as NestExpressApplication).set('trust proxy', /^\d+$/.test(proxy) ? Number(proxy) : proxy);
}
