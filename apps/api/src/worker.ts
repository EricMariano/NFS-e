import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { LoggerNest } from './log/log.js';
import { WorkerModule } from './fila/worker.module.js';

/** Processo do worker: publica o outbox e consome a fila `emissao`. Não abre porta HTTP. */
async function bootstrap() {
  process.env.LOG_SERVICO ??= 'worker';
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: new LoggerNest() });
  // SIGTERM/SIGINT: fecha ouvinte, publicador, worker BullMQ e o pool, nesta ordem.
  app.enableShutdownHooks();
}

void bootstrap();
