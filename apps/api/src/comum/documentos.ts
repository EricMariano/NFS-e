// Validação de CPF, CNPJ (numérico e alfanumérico) e código de município IBGE. Módulo puro, sem dependências.

/** Remove tudo que não é dígito. */
export const apenasDigitos = (v: string) => v.replace(/\D/g, '');

const todosIguais = (d: string) => /^(.)\1*$/.test(d);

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

/** Normaliza CNPJ digitado: tira pontuação e espaços e põe letras em maiúsculo (CNPJ alfanumérico). */
export const normalizarCnpj = (v: string) => v.replace(/[.\-/\s]/g, '').toUpperCase();

/**
 * CNPJ de 14 caracteres [0-9A-Z] (sem máscara): 12 da raiz/ordem (numérica ou
 * alfanumérica) e 2 dígitos verificadores numéricos. Regra do DV conforme a Receita
 * Federal (CNPJ Alfanumérico, vigente desde jul/2026): cada caractere vale seu código
 * ASCII menos 48 ('0'..'9' = 0..9, 'A'..'Z' = 17..42); pesos e módulo 11 do CNPJ numérico.
 */
export function cnpjValido(cnpj: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || todosIguais(cnpj)) return false;
  const n = [...cnpj].map((c) => c.charCodeAt(0) - 48);
  const d1 = dvMod11(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dvMod11(n.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return n[12] === d1 && n[13] === d2;
}

/** Códigos IBGE de UF (2 primeiros dígitos do código de município). */
export const CODIGOS_UF = new Set([
  '11', '12', '13', '14', '15', '16', '17', '21', '22', '23', '24', '25', '26', '27', '28', '29',
  '31', '32', '33', '35', '41', '42', '43', '50', '51', '52', '53',
]);

/**
 * Código de município IBGE: só o formato (7 dígitos, começando por código de UF existente).
 * Não confere o dígito verificador: há códigos oficiais que não batem com a regra convencional.
 */
export function municipioIbgeValido(codigo: string): boolean {
  return /^\d{7}$/.test(codigo) && CODIGOS_UF.has(codigo.slice(0, 2));
}
