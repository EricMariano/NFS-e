import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../configurar-app.js';
import { construirDocumento } from './documento.js';

/**
 * Gera o OpenAPI como texto, sem abrir porta HTTP. O Pool do pg só conecta na
 * primeira consulta, então não precisa de Postgres no ar.
 */
export async function gerarOpenApiJson(): Promise<string> {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    configurarApp(app);
    await app.init();
    return JSON.stringify(construirDocumento(app), null, 2) + '\n';
  } finally {
    await app.close();
  }
}
