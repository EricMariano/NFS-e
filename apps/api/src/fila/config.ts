import type { ConnectionOptions } from 'bullmq';

export const REDIS_URL_PADRAO = 'redis://localhost:6380';
export const NOME_FILA_EMISSAO = 'emissao';
/** Nome do job de emissão; o jobId é o Id da DPS (BullMQ deduplica por ele). */
export const JOB_EMITIR_NFSE = 'emitir_nfse';
/** Canal LISTEN/NOTIFY que a API usa para acordar o publicador logo após gravar o outbox. */
export const NOME_FILA_RECORRENCIAS = 'recorrencias';
/** Id do job scheduler diário das recorrências e nome dos jobs que ele (e a subida do worker) enfileiram. */
export const ID_AGENDADOR_RECORRENCIAS = 'gerar-recorrencias-diario';
export const JOB_GERAR_RECORRENCIAS = 'gerar_recorrencias';
export const FUSO_RECORRENCIAS = 'America/Sao_Paulo';
/** Todo dia às 08:00 (no fuso acima). */
export const CRON_RECORRENCIAS_PADRAO = '0 8 * * *';
export const CANAL_OUTBOX = 'outbox_novo';

export type ConfigFila = {
  redis: ConnectionOptions;
  prefixo: string;
  intervaloMs: number;
  lote: number;
  concorrencia: number;
  /** Expressão cron (5 campos) do job diário das recorrências, no fuso America/Sao_Paulo. */
  recorrenciasCron: string;
};

/** Converte `redis://[usuario:senha@]host:porta[/db]` em opções do ioredis (rediss:// liga TLS). */
export function opcoesRedis(url: string): ConnectionOptions {
  const u = new URL(url);
  if (u.protocol !== 'redis:' && u.protocol !== 'rediss:') throw new Error('REDIS_URL deve começar com redis:// ou rediss://.');
  const db = u.pathname.length > 1 ? Number(u.pathname.slice(1)) : undefined;
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 6379,
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(db !== undefined && Number.isInteger(db) ? { db } : {}),
    ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

const inteiroPositivo = (v: string | undefined, padrao: number) => {
  const n = Number(v);
  return v !== undefined && Number.isInteger(n) && n > 0 ? n : padrao;
};

export function lerConfigFila(env: NodeJS.ProcessEnv = process.env): ConfigFila {
  return {
    redis: opcoesRedis(env.REDIS_URL ?? REDIS_URL_PADRAO),
    prefixo: env.FILA_PREFIXO ?? 'nfse',
    intervaloMs: inteiroPositivo(env.OUTBOX_INTERVALO_MS, 1000),
    lote: inteiroPositivo(env.OUTBOX_LOTE, 50),
    concorrencia: inteiroPositivo(env.WORKER_CONCORRENCIA, 2),
    recorrenciasCron: env.RECORRENCIAS_CRON?.trim() || CRON_RECORRENCIAS_PADRAO,
  };
}

/**
 * Opções de cada job: 5 tentativas com backoff exponencial (5 s, 10 s, 20 s, 40 s) e limpeza
 * para o Redis não crescer sem fim. Concluídos ficam 1 dia (o jobId deduplica nesse prazo; depois
 * disso a idempotência é do job, que não reemite nota já emitida); falhos, 7 dias para inspeção.
 */
export const OPCOES_JOB_EMISSAO = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: { age: 86_400, count: 1000 },
  removeOnFail: { age: 7 * 86_400, count: 5000 },
} as const;

/** `correlationId` é opcional: jobs antigos não o têm. */
export type JobEmissao = { notaId: string; contaId: string; idDps: string; correlationId?: string };
