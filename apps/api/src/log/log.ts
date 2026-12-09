import { pino, type DestinationStream, type Logger as Pino } from 'pino';
import type { LoggerService, LogLevel } from '@nestjs/common';
import { idCorrelacaoAtual } from './contexto.js';

/** Campos que nunca aparecem em log, em qualquer profundidade até 4 níveis. */
const CHAVES_SENSIVEIS = ['cookie', 'set-cookie', 'authorization', 'x-emissor-token', 'senha', 'password', 'arquivo', 'pkcs12', 'token', 'body', 'xml'];

export const CAMINHOS_REDACAO: string[] = (() => {
  const prefixos = ['', '*.', '*.*.', '*.*.*.'];
  const caminhos: string[] = [];
  for (const chave of CHAVES_SENSIVEIS) {
    for (const nome of new Set([chave, chave.replace(/(^|-)([a-z])/g, (_, h: string, l: string) => h + l.toUpperCase())])) {
      for (const p of prefixos) caminhos.push(p ? `${p.slice(0, -1)}["${nome}"]` : `["${nome}"]`);
    }
  }
  return caminhos;
})();

export type OpcoesLog = { destino?: DestinationStream; nivel?: string; formato?: string };

export function criarPino({ destino, nivel, formato }: OpcoesLog = {}): Pino {
  const env = process.env;
  const nivelFinal = nivel ?? env.LOG_NIVEL ?? (env.NODE_ENV === 'test' || env.VITEST ? 'silent' : 'info');
  const opcoes = {
    level: nivelFinal,
    base: { servico: env.LOG_SERVICO ?? 'api' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: CAMINHOS_REDACAO, censor: '[REDACTED]' },
    mixin: () => {
      const correlationId = idCorrelacaoAtual();
      return correlationId ? { correlationId } : {};
    },
  };
  if (destino) return pino(opcoes, destino);
  const f = formato ?? env.LOG_FORMATO ?? (env.NODE_ENV === 'production' ? 'json' : 'pretty');
  if (f === 'pretty') return pino({ ...opcoes, transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss.l' } } });
  return pino(opcoes);
}

let atual: Pino | undefined;
/** Logger do processo (criado sob demanda a partir do ambiente). */
export const obterLog = (): Pino => (atual ??= criarPino());
/** Troca o logger do processo (testes capturam a saída por aqui). */
export const definirLog = (l: Pino | undefined) => void (atual = l);

const NIVEIS: Record<string, string> = { log: 'info', error: 'error', warn: 'warn', debug: 'debug', verbose: 'trace', fatal: 'fatal' };

/** Adaptador do `Logger` do Nest para o pino: `Logger.log('x')` em qualquer classe cai aqui. */
export class LoggerNest implements LoggerService {
  private emitir(nivel: string, mensagem: unknown, params: unknown[]) {
    let contexto: string | undefined;
    let pilha: string | undefined;
    const resto = [...params];
    if (typeof resto[resto.length - 1] === 'string') contexto = resto.pop() as string;
    if (nivel === 'error' && typeof resto[0] === 'string') pilha = resto[0];
    const campos: Record<string, unknown> = contexto ? { contexto } : {};
    // Pilha de erro: só em erros, e sem a mensagem (que pode citar SQL e parâmetros).
    if (pilha) campos.pilha = pilha.split('\n').slice(0, 1).join('');
    const log = obterLog();
    if (mensagem && typeof mensagem === 'object' && !(mensagem instanceof Error)) log[nivel as 'info']({ ...campos, ...(mensagem as object) }, '');
    else log[nivel as 'info'](campos, mensagem instanceof Error ? mensagem.constructor.name : String(mensagem));
  }
  log(m: unknown, ...p: unknown[]) { this.emitir(NIVEIS.log!, m, p); }
  error(m: unknown, ...p: unknown[]) { this.emitir(NIVEIS.error!, m, p); }
  warn(m: unknown, ...p: unknown[]) { this.emitir(NIVEIS.warn!, m, p); }
  debug(m: unknown, ...p: unknown[]) { this.emitir(NIVEIS.debug!, m, p); }
  verbose(m: unknown, ...p: unknown[]) { this.emitir(NIVEIS.verbose!, m, p); }
  fatal(m: unknown, ...p: unknown[]) { this.emitir(NIVEIS.fatal!, m, p); }
  setLogLevels(_: LogLevel[]) {}
}

/** Mascara documento (CPF/CNPJ/NIF) para log: mantém só os 2 últimos caracteres. */
export const mascararDocumento = (d: string | null | undefined): string => (d ? `${'*'.repeat(Math.max(d.length - 2, 0))}${d.slice(-2)}` : '');
