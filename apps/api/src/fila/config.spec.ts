import { describe, expect, it } from 'vitest';
import { lerConfigFila, opcoesRedis } from './config.js';

describe('opcoesRedis', () => {
  it('lê host, porta, credenciais, db e TLS', () => {
    expect(opcoesRedis('redis://redis:6379')).toEqual({ host: 'redis', port: 6379 });
    expect(opcoesRedis('redis://u:p%40ss@h:6380/2')).toEqual({ host: 'h', port: 6380, username: 'u', password: 'p@ss', db: 2 });
    expect(opcoesRedis('rediss://h')).toMatchObject({ host: 'h', port: 6379, tls: {} });
  });
  it('recusa esquema inválido', () => {
    expect(() => opcoesRedis('http://x')).toThrow();
  });
});

describe('lerConfigFila', () => {
  it('padrões e sobreposição por ambiente', () => {
    expect(lerConfigFila({})).toMatchObject({ redis: { host: 'localhost', port: 6380 }, prefixo: 'nfse', intervaloMs: 1000, lote: 50, concorrencia: 2, recorrenciasCron: '0 8 * * *' });
    expect(lerConfigFila({ REDIS_URL: 'redis://r:1', OUTBOX_INTERVALO_MS: '250', OUTBOX_LOTE: 'x' })).toMatchObject({ redis: { host: 'r', port: 1 }, intervaloMs: 250, lote: 50 });
    expect(lerConfigFila({ RECORRENCIAS_CRON: '15 7 * * *' }).recorrenciasCron).toBe('15 7 * * *');
  });
});
