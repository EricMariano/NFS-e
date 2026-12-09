import dados from './aliquotas-referencia.json';
import type { AliquotasNominais } from '../calculadoras/calculadora-regular.client.js';

export const STATUS_ALIQUOTA = ['oficial', 'nao_fixada'] as const;
export type StatusAliquota = (typeof STATUS_ALIQUOTA)[number];

/** Alíquotas de IBS/CBS "por fora" de um ano, com a fonte e se já foram fixadas em ato oficial. */
export type AliquotasReferencia = AliquotasNominais & { status: StatusAliquota; fonte: string };

export type TabelaAliquotasReferencia = Record<string, AliquotasReferencia>;

export const ALIQUOTAS_REFERENCIA: TabelaAliquotasReferencia = dados.anos as TabelaAliquotasReferencia;

/** Alíquotas do ano, ou `undefined` quando não há configuração (o cenário "por fora" fica indisponível). */
export function aliquotasDoAno(ano: number, tabela: TabelaAliquotasReferencia = ALIQUOTAS_REFERENCIA): AliquotasReferencia | undefined {
  return tabela[String(ano)];
}
