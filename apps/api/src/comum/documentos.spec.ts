import { describe, expect, it } from 'vitest';
import { apenasDigitos, cnpjValido, cpfValido, municipioIbgeValido } from './documentos.js';

describe('apenasDigitos', () => {
  it('remove a máscara', () => {
    expect(apenasDigitos('12.345.678/0001-95')).toBe('12345678000195');
  });
});

describe('cnpjValido', () => {
  it.each([
    ['12345678000195', true],
    ['11222333000181', true],
    ['00000000000191', true], // Banco do Brasil
    ['12345678000196', false], // DV errado
    ['12345678000185', false],
    ['11111111111111', false], // repetidos
    ['00000000000000', false],
    ['1234567800019', false], // 13 dígitos
    ['123456780001955', false],
    ['12.345.678/0001-95', false], // espera sem máscara
    ['1234567800019A', false],
    ['', false],
  ])('%s -> %s', (v, esperado) => expect(cnpjValido(v)).toBe(esperado));
});

describe('cpfValido', () => {
  it.each([
    ['52998224725', true],
    ['11144477735', true],
    ['52998224724', false],
    ['11144477736', false],
    ['00000000000', false],
    ['99999999999', false],
    ['5299822472', false],
    ['529982247255', false],
    ['abcdefghijk', false],
    ['', false],
  ])('%s -> %s', (v, esperado) => expect(cpfValido(v)).toBe(esperado));
});

describe('municipioIbgeValido', () => {
  it.each([
    ['3550308', true], // São Paulo
    ['3304557', true], // Rio de Janeiro
    ['5300108', true], // Brasília
    ['3106200', true], // Belo Horizonte
    ['4106902', true], // Curitiba
    ['3550309', false], // DV errado
    ['355030', false],
    ['35503088', false],
    ['0000000', false],
    ['35503a8', false],
    ['', false],
  ])('%s -> %s', (v, esperado) => expect(municipioIbgeValido(v)).toBe(esperado));
});
