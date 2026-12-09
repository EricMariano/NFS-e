export type SituacaoCertificado = { tipo: 'ausente' } | { tipo: 'vencido' } | { tipo: 'vence-em-breve'; dias: number } | { tipo: 'valido'; dias: number };

const DIA_MS = 24 * 60 * 60 * 1000;

/** Alerta quando faltam menos de 30 dias para vencer. */
export function situacaoCertificado(validoAte: string | null, agora = new Date()): SituacaoCertificado {
  if (!validoAte) return { tipo: 'ausente' };
  const restante = new Date(validoAte).getTime() - agora.getTime();
  if (restante <= 0) return { tipo: 'vencido' };
  const dias = Math.ceil(restante / DIA_MS);
  return restante < 30 * DIA_MS ? { tipo: 'vence-em-breve', dias } : { tipo: 'valido', dias };
}

export const formatarData = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
