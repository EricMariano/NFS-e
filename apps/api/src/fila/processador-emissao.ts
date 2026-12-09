import type { JobEmissao } from './config.js';

/**
 * Ponto de plugar a emissão (F4.3). O consumidor chama `processar` para cada job; se lançar
 * erro, o BullMQ reenfileira com backoff exponencial até esgotar as tentativas.
 * Deve ser idempotente: o mesmo job pode chegar mais de uma vez.
 */
export abstract class ProcessadorEmissao {
  abstract processar(job: JobEmissao): Promise<void>;
}
