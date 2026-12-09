/** Minúsculas e sem acento, para buscas por texto. */
export const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
