import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/** Contexto de log por requisição ou job (AsyncLocalStorage). */
type Contexto = { correlationId: string };
const armazenamento = new AsyncLocalStorage<Contexto>();

export const CABECALHO_CORRELACAO = 'X-Correlation-Id';
const FORMATO_VALIDO = /^[A-Za-z0-9-]{1,64}$/;

/** Aceita só [A-Za-z0-9-]{1,64}; qualquer outra coisa vira um UUID novo. */
export function normalizarCorrelacao(valor: unknown): string {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return typeof v === 'string' && FORMATO_VALIDO.test(v) ? v : randomUUID();
}

/** Id de correlação do contexto atual, se houver. */
export const idCorrelacaoAtual = (): string | undefined => armazenamento.getStore()?.correlationId;

/** Executa `fn` com o id no contexto: todo log e toda chamada HTTP de saída dentro dela o usam. */
export const comCorrelacao = <T>(correlationId: string, fn: () => T): T => armazenamento.run({ correlationId }, fn);

/** Header para chamadas de saída (emissor, calculadoras, DANFSe); vazio fora de contexto. */
export function cabecalhosCorrelacao(): Record<string, string> {
  const id = idCorrelacaoAtual();
  return id ? { [CABECALHO_CORRELACAO]: id } : {};
}
