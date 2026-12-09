/** Erro do Postgres (vem direto ou em `cause`, conforme o driver/Drizzle). */
const codigoPg = (e: unknown) => [e, (e as { cause?: unknown })?.cause].map((x) => (x as { code?: string } | undefined)?.code);

/** 23503 (chave estrangeira) ou 23001 (restrict): a linha ainda é referenciada (ex.: Prestador, Tomador ou Serviço com notas). */
export const violouReferencia = (e: unknown) => codigoPg(e).some((c) => c === '23503' || c === '23001');
