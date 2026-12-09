import { describe, expect, it } from 'vitest';
import { montarIdDps } from './id-dps.js';

describe('montarIdDps', () => {
  it('monta o Id da amostra validada contra o XSD (docs/pesquisa)', () => {
    expect(montarIdDps({ codigoMunicipio: '3550308', cnpj: '12345678000195', serie: 1, numero: 1 })).toBe('DPS355030821234567800019500001000000000000001');
  });

  it('tem 45 posições, com zeros à esquerda e CNPJ alfanumérico', () => {
    const id = montarIdDps({ codigoMunicipio: '3304557', cnpj: '12ABC34501DE35', serie: 49999, numero: 999_999_999_999_999 });
    expect(id).toBe('DPS' + '3304557' + '2' + '12ABC34501DE35' + '49999' + '999999999999999');
    expect(id).toHaveLength(45);
    expect(montarIdDps({ codigoMunicipio: '3550308', cnpj: '12345678000195', serie: 0, numero: 20 })).toHaveLength(45);
  });

  it('recusa entradas fora da regra', () => {
    const ok = { codigoMunicipio: '3550308', cnpj: '12345678000195', serie: 1, numero: 1 };
    for (const ruim of [
      { codigoMunicipio: '355030' }, { cnpj: '1234567800019' }, { cnpj: '1234567800019a' },
      { serie: -1 }, { serie: 50000 }, { serie: 1.5 }, { numero: 0 }, { numero: 1_000_000_000_000_000 }, { numero: 1.5 },
    ]) {
      expect(() => montarIdDps({ ...ok, ...ruim }), JSON.stringify(ruim)).toThrow(RangeError);
    }
  });
});
