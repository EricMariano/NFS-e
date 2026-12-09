import type { JobEmissao } from './config.js';

/**
 * Ponto de plugar a emissão. O consumidor chama `processar` para cada job; se lançar erro, o BullMQ
 * reenfileira com backoff exponencial até esgotar as tentativas. Deve ser idempotente: o mesmo job
 * pode chegar mais de uma vez.
 */
export abstract class ProcessadorEmissao {
  abstract processar(job: JobEmissao): Promise<void>;

  /** Chamado pelo consumidor quando a última tentativa falhou: a nota deve sair de `processando`. */
  aoEsgotarTentativas?(job: JobEmissao, erro: Error): Promise<void>;
}
