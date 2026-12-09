/** Texto de formulário para campo opcional da API: vazio vira null. */
export const textoOuNulo = (v: string): string | null => (v.trim() === '' ? null : v.trim());
