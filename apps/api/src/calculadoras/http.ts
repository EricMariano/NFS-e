/** Erro de chamada a um serviço HTTP (calculadoras, emissor), com o corpo da resposta. */
export class ErroServicoExterno extends Error {
  constructor(
    readonly servico: string,
    readonly status: number,
    readonly corpo: unknown,
  ) {
    super(`${servico} respondeu HTTP ${status}`);
  }
}

import { cabecalhosCorrelacao } from '../log/contexto.js';

export async function chamarJson<T>(
  servico: string,
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 10_000, ...resto } = init;
  const resposta = await fetch(url, {
    ...resto,
    headers: { ...cabecalhosCorrelacao(), 'Content-Type': 'application/json', Accept: 'application/json', ...resto.headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const texto = await resposta.text();
  const corpo: unknown = texto ? parseJsonDecimal(texto) : null;
  if (!resposta.ok) throw new ErroServicoExterno(servico, resposta.status, corpo);
  return corpo as T;
}

/**
 * JSON.parse que preserva decimais como texto (regra: dinheiro nunca em float).
 * Inteiros seguros continuam number; qualquer número com fração ou expoente
 * volta como a string exata enviada pelo serviço ("220.00", não 220).
 */
export function parseJsonDecimal(texto: string): unknown {
  return JSON.parse(texto, function (this: unknown, _chave, valor, contexto?: { source?: string }) {
    if (typeof valor !== 'number' || !contexto?.source) return valor;
    const fonte = contexto.source;
    return /^-?\d+$/.test(fonte) && Number.isSafeInteger(valor) ? valor : fonte;
  } as (this: unknown, chave: string, valor: unknown) => unknown);
}
