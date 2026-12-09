// Dinheiro em texto: nunca passa por number/float. A máscara guarda só os dígitos (centavos).

/** Mantém só dígitos, sem zeros à esquerda, no máximo 15 (13 inteiros + 2 centavos). */
export function digitosDinheiro(entrada: string): string {
  return entrada.replace(/\D/g, '').replace(/^0+/, '').slice(0, 15);
}

/** "150000" -> { inteiro: "1500", centavos: "00" } */
function partes(digitos: string) {
  const d = digitos.padStart(3, '0');
  return { inteiro: d.slice(0, -2), centavos: d.slice(-2) };
}

/** Texto da máscara: "150000" -> "1.500,00"; vazio -> "". */
export function mascaraDinheiro(digitos: string): string {
  if (digitos === '') return '';
  const { inteiro, centavos } = partes(digitos);
  return `${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${centavos}`;
}

/** Valor para a API: decimal com ponto e 2 casas ("1500.00"); vazio -> "". */
export function decimalDeDigitos(digitos: string): string {
  if (digitos === '') return '';
  const { inteiro, centavos } = partes(digitos);
  return `${inteiro}.${centavos}`;
}

/** "1500.00" (da API) -> "R$ 1.500,00". */
export function formatarReais(decimal: string): string {
  const [i = '0', c = '00'] = decimal.split('.');
  return `R$ ${i.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c.padEnd(2, '0').slice(0, 2)}`;
}

/** "2026-12-01" -> "01/12/2026" (sem passar por Date, para não deslocar o dia pelo fuso). */
export function formatarCompetencia(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/** Data de hoje, local, AAAA-MM-DD. */
export function hojeIso(agora = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}

/** "1500.00" (da API) -> "150000", os dígitos da máscara; zero e vazio -> "". */
export function digitosDeDecimal(decimal: string): string {
  const [i = '0', c = ''] = decimal.split('.');
  return digitosDinheiro(`${i}${c.padEnd(2, '0').slice(0, 2)}`);
}

/** Centavos de um decimal em texto ("-12.3" -> -1230n), sem number. */
function centavosDeDecimal(decimal: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(decimal.trim());
  if (!m) return 0n;
  const total = BigInt(`${m[2]}${(m[3] ?? '').padEnd(2, '0').slice(0, 2)}`);
  return m[1] ? -total : total;
}

/** Diferença a - b em reais, em texto com 2 casas ("10.00" - "7.50" -> "2.50"); aritmética em BigInt. */
export function diferencaDecimal(a: string, b: string): string {
  const c = centavosDeDecimal(a) - centavosDeDecimal(b);
  const abs = c < 0n ? -c : c;
  const t = abs.toString().padStart(3, '0');
  return `${c < 0n ? '-' : ''}${t.slice(0, -2)}.${t.slice(-2)}`;
}

/** "-12.30" -> "-R$ 12,30". */
export function formatarReaisComSinal(decimal: string): string {
  return decimal.startsWith('-') ? `-${formatarReais(decimal.slice(1))}` : formatarReais(decimal);
}
