import { Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import { NOME_FILA_EMISSAO, type ConfigFila, type JobEmissao } from './config.js';
import { comCorrelacao, normalizarCorrelacao } from '../log/contexto.js';
import type { ProcessadorEmissao } from './processador-emissao.js';

/** Worker BullMQ da fila `emissao`; delega cada job ao `ProcessadorEmissao`. */
export class ConsumidorEmissao {
  private readonly log = new Logger(ConsumidorEmissao.name);
  private worker?: Worker<JobEmissao>;

  constructor(
    private readonly processador: ProcessadorEmissao,
    private readonly config: Pick<ConfigFila, 'redis' | 'prefixo' | 'concorrencia'>,
  ) {}

  iniciar() {
    this.worker = new Worker<JobEmissao>(NOME_FILA_EMISSAO, (job) => comCorrelacao(normalizarCorrelacao(job.data.correlationId), () => this.processador.processar(job.data)), {
      connection: this.config.redis,
      prefix: this.config.prefixo,
      concurrency: this.config.concorrencia,
    });
    this.worker.on('error', (e) => this.log.error(`Worker: ${e.message}`));
    this.worker.on('failed', (job, e) => {
      comCorrelacao(normalizarCorrelacao(job?.data.correlationId), () => this.log.warn(`Job ${job?.id} falhou (tentativa ${job?.attemptsMade}/${job?.opts.attempts}): ${e instanceof Error ? e.constructor.name : 'erro'}`));
      // Última tentativa: deixa o processador fechar a nota em `erro` com o último motivo.
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
        void comCorrelacao(normalizarCorrelacao(job.data.correlationId), () => this.processador.aoEsgotarTentativas?.(job.data, e))?.catch((x: Error) => this.log.error(`Job ${job.id}: não registrou o esgotamento (${x.constructor.name})`));
      }
    });
    return this.worker.waitUntilReady();
  }

  /** Espera os jobs em andamento terminarem e fecha a conexão. */
  async parar() {
    await this.worker?.close();
  }
}
