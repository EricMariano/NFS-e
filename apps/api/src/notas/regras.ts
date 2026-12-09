/** Valor monetário em texto (TSDec15V2): até 15 inteiros e 2 casas; devolve com 2 casas ou null se inválido ou zero. */
export function normalizarValor(v: string): string | null {
  const m = /^(0|[1-9]\d{0,14})(?:\.(\d{1,2}))?$/.exec(v);
  if (!m) return null;
  const centavos = (m[2] ?? '').padEnd(2, '0');
  if (m[1] === '0' && centavos === '00') return null;
  return `${m[1]}.${centavos}`;
}

/** Data de hoje no Brasil (AAAA-MM-DD, UTC-3, sem horário de verão): é o fuso do dhEmi da DPS. */
export function hojeNoBrasil(agora: Date = new Date()): string {
  return new Date(agora.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Data AAAA-MM-DD existente no calendário. */
export function dataValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
