// Validação de CPF, CNPJ e código de município IBGE. Módulo puro, sem dependências.

/** Remove tudo que não é dígito. */
export const apenasDigitos = (v: string) => v.replace(/\D/g, '');

const todosIguais = (d: string) => /^(\d)\1*$/.test(d);

// Dígito verificador módulo 11 com os pesos dados (CPF e CNPJ).
function dvMod11(digitos: number[], pesos: number[]): number {
  const soma = digitos.reduce((acc, d, i) => acc + d * pesos[i]!, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** CPF com 11 dígitos (sem máscara) e dígitos verificadores corretos. */
export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || todosIguais(cpf)) return false;
  const n = [...cpf].map(Number);
  const d1 = dvMod11(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dvMod11(n.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return n[9] === d1 && n[10] === d2;
}

/**
 * CNPJ com 14 dígitos (sem máscara) e dígitos verificadores corretos.
 * Só numérico: o CNPJ alfanumérico (a partir de jul/2026) não é suportado ainda.
 */
export function cnpjValido(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || todosIguais(cnpj)) return false;
  const n = [...cnpj].map(Number);
  const d1 = dvMod11(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dvMod11(n.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return n[12] === d1 && n[13] === d2;
}

/**
 * Código de município IBGE: 7 dígitos, o último é verificador (pesos 1 e 2
 * alternados sobre os 6 primeiros, somando os algarismos dos produtos). A regra do
 * dígito é a convencional do IBGE; não a localizei em fonte primária (ver pesquisa).
 */
export function municipioIbgeValido(codigo: string): boolean {
  if (!/^\d{7}$/.test(codigo) || codigo.startsWith('0')) return false;
  const soma = [...codigo.slice(0, 6)].reduce((acc, ch, i) => {
    const p = Number(ch) * (i % 2 === 0 ? 1 : 2);
    return acc + Math.floor(p / 10) + (p % 10);
  }, 0);
  return (10 - (soma % 10)) % 10 === Number(codigo[6]);
}
