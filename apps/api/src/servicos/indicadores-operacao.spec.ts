import { describe, expect, it } from 'vitest';
import dados from './indicadores-operacao.json';
import { INDICADORES_OPERACAO, indicadorOperacaoExiste } from './indicadores-operacao.js';

describe('indicadores de operação (Anexo VII)', () => {
  it('registra a origem e tem códigos únicos de 6 dígitos', () => {
    expect(dados.origem.arquivo).toMatch(/anexoVII/);
    const codigos = INDICADORES_OPERACAO.map((i) => i.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    for (const c of codigos) expect(c).toMatch(/^\d{6}$/);
    expect(INDICADORES_OPERACAO.every((i) => i.tipoOperacao)).toBe(true);
  });

  it('conhece os códigos usados nos exemplos e recusa os outros', () => {
    for (const c of ['100301', '100302', '010101', '130201']) expect(indicadorOperacaoExiste(c)).toBe(true);
    for (const c of ['999999', '100300', '', '10030']) expect(indicadorOperacaoExiste(c)).toBe(false);
  });
});
