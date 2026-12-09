import { describe, expect, it } from 'vitest';
import { aliquotasDoAno, ALIQUOTAS_REFERENCIA, STATUS_ALIQUOTA } from './aliquotas-referencia.js';

describe('aliquotas-referencia.json', () => {
  it('2027: CBS do TCU menos 0,1 pp e IBS 0,05 + 0,05, ainda não fixada', () => {
    expect(aliquotasDoAno(2027)).toMatchObject({ cbs: '11.2468', ibsEstadual: '0.05', ibsMunicipal: '0.05', status: 'nao_fixada' });
    expect(aliquotasDoAno(2030)).toBeUndefined();
  });

  it('todo ano tem fonte, status válido e alíquotas em texto decimal', () => {
    for (const a of Object.values(ALIQUOTAS_REFERENCIA)) {
      expect(STATUS_ALIQUOTA).toContain(a.status);
      expect(a.fonte.length).toBeGreaterThan(10);
      for (const campo of [a.cbs, a.ibsEstadual, a.ibsMunicipal]) expect(campo).toMatch(/^\d+(\.\d+)?$/);
    }
  });
});
