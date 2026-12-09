import { describe, expect, it } from 'vitest';
import { apenasDigitos, cnpjValido, cpfValido, municipioIbgeValido, normalizarCnpj } from './documentos.js';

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
    ['1234567800019A', false], // DV tem de ser numérico
    ['', false],
    // alfanumérico: exemplo da documentação da Receita (12.ABC.345/01DE-35)
    ['12ABC34501DE35', true],
    ['12ABC34501DE34', false],
    ['12ABC34501DE53', false],
    ['12ABD34501DE35', false], // caractere trocado
    ['12abc34501de35', false], // minúsculas: normalize antes
    ['AAAAAAAAAAAA00', false],
    ['AAAAAAAAAAAAAA', false],
    ['12ABC34501DE3', false],
    ['12ABC34501DE355', false],
    ['12ABC34501D_35', false],
  ])('%s -> %s', (v, esperado) => expect(cnpjValido(v)).toBe(esperado));

  it('o valor de cada caractere é o código ASCII menos 48 (A = 17)', () => {
    // 00000000000A + DVs: troca de A por 0 muda o DV
    expect(cnpjValido('00000000000191')).toBe(true);
    expect(cnpjValido('0000000000A191')).toBe(false);
  });
});

describe('normalizarCnpj', () => {
  it('tira máscara e põe em maiúsculo', () => {
    expect(normalizarCnpj('12.abc.345/01de-35')).toBe('12ABC34501DE35');
    expect(normalizarCnpj(' 12.345.678/0001-95 ')).toBe('12345678000195');
  });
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

describe('municipioIbgeValido (formato, sem DV)', () => {
  it.each([
    ['3550308', true], // São Paulo
    ['3304557', true], // Rio de Janeiro
    ['5300108', true], // Brasília
    ['3550309', true], // DV convencional errado: não é mais checado
    ['1100015', true], // RO
    ['5300109', true],
    ['9900000', false], // UF inexistente
    ['0000000', false],
    ['1000000', false],
    ['3450308', false], // UF 34 não existe
    ['355030', false],
    ['35503088', false],
    ['35503a8', false],
    ['', false],
  ])('%s -> %s', (v, esperado) => expect(municipioIbgeValido(v)).toBe(esperado));
});
