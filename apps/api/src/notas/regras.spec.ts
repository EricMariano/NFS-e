import { describe, expect, it } from 'vitest';
import { dataValida, hojeNoBrasil, normalizarValor } from './regras.js';

describe('normalizarValor', () => {
  it('aceita até 2 casas e normaliza para 2', () => {
    expect(normalizarValor('10')).toBe('10.00');
    expect(normalizarValor('10.5')).toBe('10.50');
    expect(normalizarValor('0.01')).toBe('0.01');
    expect(normalizarValor('123456789012345.99')).toBe('123456789012345.99');
  });
  it('recusa zero, 3 casas, vírgula, sinal, zeros à esquerda e excesso', () => {
    for (const v of ['0', '0.00', '10.123', '10,5', '-1', '+1', '007', '', ' 1', '1234567890123456', '1e3', 'abc']) {
      expect(normalizarValor(v), v).toBeNull();
    }
  });
});

describe('datas', () => {
  it('hoje no Brasil usa UTC-3', () => {
    expect(hojeNoBrasil(new Date('2026-12-09T02:59:00Z'))).toBe('2026-12-08');
    expect(hojeNoBrasil(new Date('2026-12-09T03:00:00Z'))).toBe('2026-12-09');
  });
  it('valida datas do calendário', () => {
    expect(dataValida('2026-02-28')).toBe(true);
    expect(dataValida('2024-02-29')).toBe(true);
    expect(dataValida('2026-02-29')).toBe(false);
    expect(dataValida('2026-13-01')).toBe(false);
    expect(dataValida('26-01-01')).toBe(false);
  });
});
