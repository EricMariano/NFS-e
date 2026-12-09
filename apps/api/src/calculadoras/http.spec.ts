import { describe, expect, it } from 'vitest';
import { parseJsonDecimal } from './http.js';

describe('parseJsonDecimal', () => {
  it('preserva decimais como texto', () => {
    expect(parseJsonDecimal('{"v":220.00,"p":0.0129}')).toEqual({ v: '220.00', p: '0.0129' });
  });

  it('mantém inteiros seguros como number', () => {
    expect(parseJsonDecimal('{"n":10000,"neg":-5,"z":0}')).toEqual({ n: 10000, neg: -5, z: 0 });
  });

  it('devolve como texto inteiros acima do limite seguro', () => {
    expect(parseJsonDecimal('{"n":12345678901234567890}')).toEqual({ n: '12345678901234567890' });
  });

  it('preserva números com expoente como texto', () => {
    expect(parseJsonDecimal('[1e3,2.5E-2]')).toEqual(['1e3', '2.5E-2']);
  });

  it('não altera strings, booleanos e null', () => {
    expect(parseJsonDecimal('{"a":"1.50","b":true,"c":null}')).toEqual({ a: '1.50', b: true, c: null });
  });

  it('lê decimais em arrays e objetos aninhados', () => {
    expect(parseJsonDecimal('{"itens":[{"vl":1.10}]}')).toEqual({ itens: [{ vl: '1.10' }] });
  });
});
