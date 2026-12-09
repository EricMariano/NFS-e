import { Logger } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  FUSO_RECORRENCIAS, ID_AGENDADOR_RECORRENCIAS, JOB_GERAR_RECORRENCIAS, NOME_FILA_RECORRENCIAS, type ConfigFila,
} from './config.js';

/** O que o agendador chama a cada execução: `GeradorRecorrencias.gerar` (interface mínima, para teste). */
export type GeraRecorrencias = { gerar(data?: Date): Promise<unknown> };

/**
 * Job diário das recorrências (F5.1), só no worker. Usa um job scheduler do BullMQ (idempotente: subir
 * vários workers ou reiniciar mantém um único agendamento) e enfileira também uma execução ao subir,
 * para recuperar dias em que o worker esteve fora. Rodar de novo no mesmo dia é inofensivo: a unicidade
 * (recorrência, mês) impede nota duplicada.
 */
export class AgendadorRecorrencias {
  private readonly log = new Logger(AgendadorRecorrencias.name);
  private fila?: Queue;
  private worker?: Worker;

  constructor(
    private readonly gerador: GeraRecorrencias,
    private readonly config: Pick<ConfigFila, 'redis' | 'prefixo' | 'recorrenciasCron'>,
  ) {}

  async iniciar() {
    const opcoes = { connection: this.config.redis, prefix: this.config.prefixo };
    this.fila = new Queue(NOME_FILA_RECORRENCIAS, opcoes);
    this.fila.on('error', (e) => this.log.error(`Fila de recorrências: ${e.message}`));
    this.worker = new Worker(NOME_FILA_RECORRENCIAS, async () => this.gerador.gerar(), { ...opcoes, concurrency: 1 });
    this.worker.on('error', (e) => this.log.error(`Worker de recorrências: ${e.message}`));
    this.worker.on('failed', (job, e) => this.log.warn(`Job de recorrências ${job?.id} falhou: ${e.message}`));
    await this.worker.waitUntilReady();

    const limpeza = { removeOnComplete: { age: 7 * 86_400, count: 50 }, removeOnFail: { age: 7 * 86_400, count: 50 } };
    await this.fila.upsertJobScheduler(
      ID_AGENDADOR_RECORRENCIAS,
      { pattern: this.config.recorrenciasCron, tz: FUSO_RECORRENCIAS },
      { name: JOB_GERAR_RECORRENCIAS, data: {}, opts: { ...limpeza, attempts: 3, backoff: { type: 'exponential', delay: 30_000 } } },
    );
    // Recuperação: dias perdidos com o worker parado. Passa pela mesma fila, com as mesmas tentativas.
    await this.fila.add(JOB_GERAR_RECORRENCIAS, { origem: 'inicio' }, { ...limpeza, attempts: 3, backoff: { type: 'exponential', delay: 30_000 } });
    this.log.log(`Recorrências agendadas: "${this.config.recorrenciasCron}" (${FUSO_RECORRENCIAS}) e uma execução na subida.`);
  }

  async parar() {
    await this.worker?.close();
    await this.fila?.close();
  }
}
