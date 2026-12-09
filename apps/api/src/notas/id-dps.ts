/**
 * Id da DPS (infDPS/@Id): "DPS" + município emissor (7) + tipo de inscrição (1; 2 = CNPJ)
 * + CNPJ (14) + série (5) + número (15) = 45 posições, com zeros à esquerda.
 * Espelha `IdDps.java` do emissor; é determinístico, base da idempotência (E0014 na Sefin).
 */
export const SERIE_MIN = 0;
export const SERIE_MAX = 49999; // 0 a 49999: emissão com aplicativo próprio
export const NUMERO_MAX = 999_999_999_999_999; // 15 dígitos

export function montarIdDps(p: { codigoMunicipio: string; cnpj: string; serie: number; numero: number }): string {
  if (!/^\d{7}$/.test(p.codigoMunicipio)) throw new RangeError('Município emissor deve ter 7 dígitos.');
  if (!/^[0-9A-Z]{14}$/.test(p.cnpj)) throw new RangeError('CNPJ deve ter 14 caracteres [0-9A-Z].');
  if (!Number.isInteger(p.serie) || p.serie < SERIE_MIN || p.serie > SERIE_MAX) throw new RangeError('Série fora da faixa 0 a 49999.');
  if (!Number.isSafeInteger(p.numero) || p.numero < 1 || p.numero > NUMERO_MAX) throw new RangeError('Número da DPS fora da faixa 1 a 999999999999999.');
  return `DPS${p.codigoMunicipio}2${p.cnpj}${String(p.serie).padStart(5, '0')}${String(p.numero).padStart(15, '0')}`;
}
