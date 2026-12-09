import { describe, expect, it } from 'vitest';
import dados from './tributacao-nacional.json';
import { TRIBUTACAO_NACIONAL, buscarTributacaoNacional, tributacaoNacionalExiste } from './tributacao-nacional.js';

describe('tributação nacional (cTribNac)', () => {
  it('registra a origem e tem códigos únicos de 6 dígitos com descrição', () => {
    expect(dados.origem.arquivo).toMatch(/anexoI-pr/);
    const codigos = TRIBUTACAO_NACIONAL.map((i) => i.codigo);
    expect(codigos.length).toBeGreaterThan(300);
    expect(new Set(codigos).size).toBe(codigos.length);
    for (const i of TRIBUTACAO_NACIONAL) {
      expect(i.codigo).toMatch(/^\d{6}$/);
      expect(i.descricao.length).toBeGreaterThan(2);
    }
  });

  it('conhece os códigos de exemplo e recusa os outros', () => {
    for (const c of ['010101', '010201']) expect(tributacaoNacionalExiste(c)).toBe(true);
    for (const c of ['010102', '999999', '', '10101']) expect(tributacaoNacionalExiste(c)).toBe(false);
  });

  it('busca por código e por descrição sem acento', () => {
    expect(buscarTributacaoNacional('010101')[0]?.codigo).toBe('010101');
    expect(buscarTributacaoNacional('PROGRAMACAO').some((i) => i.codigo === '010201')).toBe(true);
    expect(buscarTributacaoNacional('programação').some((i) => i.codigo === '010201')).toBe(true);
    expect(buscarTributacaoNacional('zzzzzz')).toEqual([]);
    expect(buscarTributacaoNacional('', 5)).toHaveLength(5);
  });
});
