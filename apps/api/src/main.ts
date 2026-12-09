import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarApp } from './configurar-app.js';
import { DB, type Db } from './db/db.module.js';
import { montarSwaggerUi } from './openapi/documento.js';
import { origensPermitidas } from './seguranca/csrf.js';
import { LoggerNest } from './log/log.js';
import { aplicarMigracoes, deveMigrarNoInicio } from './db/migrar.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: new LoggerNest() });
  configurarApp(app);
  montarSwaggerUi(app);
  app.enableCors({ origin: origensPermitidas(), credentials: true });
  app.enableShutdownHooks();
  if (deveMigrarNoInicio()) await aplicarMigracoes(app.get<Db>(DB));
  await app.listen(Number(process.env.PORT ?? 3000));
}

void bootstrap();
