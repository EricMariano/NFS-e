// Percentuais em texto: sem passar por number. Só para exibir (arredondamento "meio para cima").

/** "7.575012345" -> "7,5750" (casas fixas, vírgula decimal). */
export function formatarPercentual(valor: string, casas = 4): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(valor.trim());
  if (!m) return valor;
  const [, sinal = '', inteiro = '0', fracao = ''] = m;
  const escala = 10n ** BigInt(casas);
  const completa = fracao.padEnd(casas + 1, '0');
  let total = BigInt(inteiro) * escala + BigInt(completa.slice(0, casas) || '0');
  if (Number(completa[casas]) >= 5) total += 1n;
  const texto = total.toString().padStart(casas + 1, '0');
  const corpo = casas > 0 ? `${texto.slice(0, -casas)},${texto.slice(-casas)}` : texto;
  return `${total === 0n ? '' : sinal}${corpo}`;
}

/** "AAAA-MM" -> "MM/AAAA". */
export const formatarMes = (competencia: string): string => `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`;

/** Soma `meses` (pode ser negativo) a uma competência AAAA-MM. */
export function somarMeses(competencia: string, meses: number): string {
  const [a = 0, m = 1] = competencia.split('-').map(Number);
  const indice = a * 12 + (m - 1) + meses;
  return `${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}`;
}

/** Razão em texto ("0.28") -> percentual em texto ("28"): desloca a vírgula 2 casas, sem number. */
export function razaoParaPercentual(razao: string): string {
  const [inteiro = '0', fracao = ''] = razao.split('.');
  const f = fracao.padEnd(2, '0');
  const novoInteiro = `${inteiro}${f.slice(0, 2)}`.replace(/^0+(?=\d)/, '');
  return f.length > 2 ? `${novoInteiro}.${f.slice(2)}` : novoInteiro;
}
