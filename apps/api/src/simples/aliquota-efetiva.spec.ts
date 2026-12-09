import { describe, expect, it } from 'vitest';
import { Decimal } from 'decimal.js';
import {
  calcularAliquotaEfetiva,
  descreverMemoria,
  ErroAliquotaEfetiva,
  type EntradaAliquotaEfetiva,
} from './aliquota-efetiva.js';
import { TABELAS_2026, TABELAS_2027_EM_DIANTE } from './tabelas.js';

const dec = (v: string | undefined | null) => new Decimal(v ?? 'NaN');
function perto(real: string | null | undefined, esperado: string, tolerancia = '0.0000006') {
  expect(dec(real).minus(esperado).abs().lte(tolerancia), `${real} ≠ ${esperado}`).toBe(true);
}

/** Entrada em que a RBT12 da competência vale `rbt12` (valor num único mês dentro da janela). */
function comRbt12(competencia: string, rbt12: string, folha = '0'): EntradaAliquotaEfetiva {
  const [a, m] = competencia.split('-').map(Number);
  // 2027+: janela PA-13..PA-2 (usa PA-2); até 2026: PA-12..PA-1 (usa PA-1).
  const recuo = a >= 2027 ? 2 : 1;
  const idx = a * 12 + (m - 1) - recuo;
  const mes = `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
  return { competencia, receitaMensal: { [mes]: rbt12 }, folhaMensal: { [mes]: folha } };
}

describe('tabelas: cada repartição soma 100%', () => {
  const soma = (linha: (string | null)[]) => linha.reduce<Decimal>((s, v) => s.plus(v ?? 0), new Decimal(0));

  it('2026', () => {
    for (const [anexo, t] of Object.entries(TABELAS_2026)) {
      t.partilha.faixas.forEach((linha, i) => {
        expect(soma(linha).toFixed(2), `Anexo ${anexo} faixa ${i + 1}`).toBe('100.00');
      });
    }
  });

  it('2027 em diante, em todos os períodos', () => {
    for (const [anexo, t] of Object.entries(TABELAS_2027_EM_DIANTE)) {
      for (const [periodo, p] of Object.entries(t.partilha)) {
        p.faixas.forEach((linha, i) => {
          expect(soma(linha).toFixed(2), `Anexo ${anexo} ${periodo} faixa ${i + 1}`).toBe('100.00');
        });
      }
    }
  });

  it('pesos do excedente do ISS somam 100%', () => {
    const tetos = [
      ...Object.values(TABELAS_2026).map((t) => t.tetoISS),
      ...Object.values(TABELAS_2027_EM_DIANTE).flatMap((t) => Object.values(t.tetoISS ?? {})),
    ].filter((t) => t !== undefined);
    expect(tetos.length).toBeGreaterThan(0);
    for (const t of tetos) {
      const s = Object.values(t.pesosExcedente).reduce((a, v) => a.plus(v), new Decimal(0));
      expect(s.minus(100).abs().lte('0.011')).toBe(true);
    }
  });
});

describe('faixas e limites exatos (Anexo III, 2027)', () => {
  // [RBT12, faixa, eff, pCBS, pIBS]
  const casos: [string, number, string, string, string][] = [
    ['180000.00', 1, '6', '0.925800', '0.010200'],
    ['180000.01', 2, '6', '1.014600', '0.011400'],
    ['1800000.00', 4, '14.02', '2.300682', '0.026638'],
    ['1800000.01', 5, '14.02', '2.163286', '0.023834'],
  ];
  it.each(casos)('RBT12 %s cai na faixa %i', (rbt, faixa, eff, cbs, ibs) => {
    const r = calcularAliquotaEfetiva(comRbt12('2027-03', rbt));
    expect(r.memoria.faixa).toBe(faixa);
    perto(r.memoria.anexos.III.aliquotaEfetiva, eff, '0.00001');
    perto(r.aliquotasEfetivas?.anexoIII?.pCBSSN, cbs);
    perto(r.aliquotasEfetivas?.anexoIII?.pIBSSN, ibs);
  });

  it('3.600.000,00 está na 5ª faixa, com teto do ISS (com e sem redistribuição)', () => {
    const r = calcularAliquotaEfetiva(comRbt12('2027-03', '3600000.00'));
    expect(r.memoria.faixa).toBe(5);
    expect(r.memoria.anexos.III.tetoIssAplicado).toBe(true);
    perto(r.memoria.anexos.III.aliquotaEfetiva, '17.51', '0.00001');
    perto(r.aliquotasEfetivas?.anexoIII?.pCBSSN, '2.902320');
    perto(r.aliquotasEfetivas?.anexoIII?.pIBSSN, '0.032526');
    perto(r.aliquotasEfetivas?.anexoIII?.semRedistribuicaoISS?.pCBSSN, '2.701793');
    perto(r.aliquotasEfetivas?.anexoIII?.semRedistribuicaoISS?.pIBSSN, '0.029767');
  });

  it('todas as faixas de todos os anexos: soma das parcelas = efetiva (2027) e 100% da repartição', () => {
    const rbts = ['100000', '180000', '180000.01', '360000', '360000.01', '720000', '720000.01', '1800000', '1800000.01', '3600000'];
    for (const rbt of rbts) {
      const r = calcularAliquotaEfetiva(comRbt12('2027-03', rbt));
      for (const anexo of ['I', 'II', 'III', 'IV', 'V'] as const) {
        const a = r.memoria.anexos[anexo];
        const total = Object.values(a.parcelas).reduce((s, v) => s.plus(v), new Decimal(0));
        expect(total.minus(a.aliquotaEfetiva).abs().lte('0.000001'), `${anexo} ${rbt}`).toBe(true);
      }
    }
  });

  it('faixa de cada limite exato e um centavo acima, por anexo (nominal e PD da faixa)', () => {
    const limites: [string, number][] = [['180000.00', 1], ['180000.01', 2], ['360000.00', 2], ['360000.01', 3], ['720000.00', 3], ['720000.01', 4], ['1800000.00', 4], ['1800000.01', 5], ['3600000.00', 5]];
    const nominais: Record<string, string[]> = {
      I: ['4.00', '7.30', '9.50', '10.70', '14.30'],
      II: ['4.50', '7.80', '10.00', '11.20', '14.70'],
      III: ['6.00', '11.20', '13.50', '16.00', '21.00'],
      IV: ['4.50', '9.00', '10.20', '14.00', '22.00'],
      V: ['15.50', '18.00', '19.50', '20.50', '23.00'],
    };
    for (const [rbt, faixa] of limites) {
      const r = calcularAliquotaEfetiva(comRbt12('2027-03', rbt));
      for (const anexo of ['I', 'II', 'III', 'IV', 'V'] as const) {
        expect(r.memoria.anexos[anexo].faixa).toBe(faixa);
        expect(r.memoria.anexos[anexo].aliquotaNominal).toBe(nominais[anexo][faixa - 1]);
      }
    }
  });

  it('Anexos I e V em faixas citadas na pesquisa', () => {
    let r = calcularAliquotaEfetiva(comRbt12('2027-03', '360000.00'));
    perto(r.memoria.anexos.I.aliquotaEfetiva, '5.65', '0.00001');
    perto(r.aliquotasEfetivas?.anexoI?.pCBSSN, '0.866145');
    perto(r.aliquotasEfetivas?.anexoI?.pIBSSN, '0.009605');
    r = calcularAliquotaEfetiva(comRbt12('2027-03', '3000000.00'));
    perto(r.aliquotasEfetivas?.anexoI?.pCBSSN, '1.746087');
    perto(r.aliquotasEfetivas?.anexoI?.pIBSSN, '0.019363');
    r = calcularAliquotaEfetiva(comRbt12('2027-03', '360000.01'));
    perto(r.aliquotasEfetivas?.anexoV?.pCBSSN, '3.006625');
    perto(r.aliquotasEfetivas?.anexoV?.pIBSSN, '0.033500');
    r = calcularAliquotaEfetiva(comRbt12('2027-03', '2000000.00'));
    perto(r.aliquotasEfetivas?.anexoV?.pCBSSN, '3.374192');
    perto(r.aliquotasEfetivas?.anexoV?.pIBSSN, '0.037801');
  });
});

describe('casos do exemplo oficial que a pesquisa diz que reproduzem', () => {
  it('RBT12 = 720.000,00: Anexos I, II, IV e V', () => {
    const a = calcularAliquotaEfetiva(comRbt12('2027-03', '720000.00')).aliquotasEfetivas;
    perto(a?.anexoI?.pCBSSN, '1.1612', '0.0001');
    perto(a?.anexoI?.pIBSSN, '0.0129', '0.0001');
    perto(a?.anexoII?.pCBSSN, '1.1184', '0.0001');
    perto(a?.anexoII?.pIBSSN, '0.0121', '0.0001');
    perto(a?.anexoIV?.pCBSSN, '2.0119', '0.0001'); // difere 1 unidade da 4ª casa (pesquisa 7.3)
    perto(a?.anexoIV?.pIBSSN, '0.022', '0.0001');
    perto(a?.anexoV?.pCBSSN, '3.2534', '0.0001');
    perto(a?.anexoV?.pIBSSN, '0.0363', '0.0001');
  });

  it('valores exatos da pesquisa para os cinco anexos', () => {
    const a = calcularAliquotaEfetiva(comRbt12('2027-03', '720000.00')).aliquotasEfetivas;
    perto(a?.anexoI?.pCBSSN, '1.161248');
    perto(a?.anexoII?.pIBSSN, '0.012113');
    perto(a?.anexoIII?.pCBSSN, '1.813305');
    perto(a?.anexoIII?.pIBSSN, '0.020995');
    perto(a?.anexoIV?.pCBSSN, '2.011965');
    perto(a?.anexoV?.pIBSSN, '0.036250');
  });

  it('Anexo III com RBT12 = 1.425.600,00 (par "com")', () => {
    const a = calcularAliquotaEfetiva(comRbt12('2027-03', '1425600.00')).aliquotasEfetivas;
    perto(a?.anexoIII?.pCBSSN, '2.2154', '0.0001');
    perto(a?.anexoIII?.pIBSSN, '0.0257', '0.0001');
  });
});

describe('teto do ISS (5ª faixa dos Anexos III e IV)', () => {
  it('Anexo III, RBT12 = 3.000.000,00', () => {
    const r = calcularAliquotaEfetiva(comRbt12('2027-03', '3000000.00'));
    perto(r.memoria.anexos.III.aliquotaEfetiva, '16.812', '0.00001');
    expect(r.memoria.anexos.III.tetoIssAplicado).toBe(true);
    expect(r.memoria.anexos.III.parcelas.ISS).toBe('5');
    perto(r.aliquotasEfetivas?.anexoIII?.pCBSSN, '2.740384');
    perto(r.aliquotasEfetivas?.anexoIII?.pIBSSN, '0.030711');
    perto(r.aliquotasEfetivas?.anexoIII?.semRedistribuicaoISS?.pCBSSN, '2.594092');
    perto(r.aliquotasEfetivas?.anexoIII?.semRedistribuicaoISS?.pIBSSN, '0.028580');
  });

  it('Anexo IV, RBT12 = 3.000.000,00', () => {
    const r = calcularAliquotaEfetiva(comRbt12('2027-03', '3000000.00'));
    perto(r.memoria.anexos.IV.aliquotaEfetiva, '15.874', '0.00001');
    perto(r.aliquotasEfetivas?.anexoIV?.pCBSSN, '3.944000');
    perto(r.aliquotasEfetivas?.anexoIV?.pIBSSN, '0.043496');
    perto(r.aliquotasEfetivas?.anexoIV?.semRedistribuicaoISS?.pCBSSN, '3.454182');
    perto(r.aliquotasEfetivas?.anexoIV?.semRedistribuicaoISS?.pIBSSN, '0.038098');
  });

  it('só atua quando a alíquota efetiva passa do limite', () => {
    // Anexo III: limite 14,92537. R$ 2.000.000 dá 14,718; R$ 2.100.000 dá 15,017.
    expect(calcularAliquotaEfetiva(comRbt12('2027-03', '2000000.00')).memoria.anexos.III.tetoIssAplicado).toBe(false);
    expect(calcularAliquotaEfetiva(comRbt12('2027-03', '2100000.00')).memoria.anexos.III.tetoIssAplicado).toBe(true);
    // Anexo IV: limite 12,5. R$ 1.900.000 dá 12,327; R$ 2.000.000 dá 12,811.
    expect(calcularAliquotaEfetiva(comRbt12('2027-03', '1900000.00')).memoria.anexos.IV.tetoIssAplicado).toBe(false);
    expect(calcularAliquotaEfetiva(comRbt12('2027-03', '2000000.00')).memoria.anexos.IV.tetoIssAplicado).toBe(true);
  });

  it('abaixo do teto o par sem redistribuição é igual ao par com', () => {
    const a = calcularAliquotaEfetiva(comRbt12('2027-03', '720000.00')).aliquotasEfetivas;
    expect(a?.anexoIII?.semRedistribuicaoISS).toEqual({ pCBSSN: a?.anexoIII?.pCBSSN, pIBSSN: a?.anexoIII?.pIBSSN });
    expect(a?.anexoIV?.semRedistribuicaoISS).toEqual({ pCBSSN: a?.anexoIV?.pCBSSN, pIBSSN: a?.anexoIV?.pIBSSN });
    expect(a?.anexoV).not.toHaveProperty('semRedistribuicaoISS');
    expect(a?.anexoI).not.toHaveProperty('semRedistribuicaoISS');
  });

  it('o teto cai com os anos: 2030 (4%) e 2033 em diante (sem ISS)', () => {
    const r30 = calcularAliquotaEfetiva(comRbt12('2030-03', '3000000.00'));
    expect(r30.memoria.anexos.III.parcelas.ISS).toBe('4');
    // (16,812 − 4) × 21,31% e IBS (16,812 − 4) × 9,15%
    perto(r30.aliquotasEfetivas?.anexoIII?.pCBSSN, '2.7302372');
    perto(r30.aliquotasEfetivas?.anexoIII?.pIBSSN, '1.1722980');
    const r33 = calcularAliquotaEfetiva(comRbt12('2033-03', '3000000.00'));
    expect(r33.memoria.anexos.III.parcelas).not.toHaveProperty('ISS');
    expect(r33.memoria.anexos.III.tetoIssAplicado).toBe(false);
    expect(r33.aliquotasEfetivas?.anexoIII).not.toHaveProperty('semRedistribuicaoISS');
    // 16,812 × 15,60% e 16,812 × 33,50%
    perto(r33.aliquotasEfetivas?.anexoIII?.pCBSSN, '2.622672');
    perto(r33.aliquotasEfetivas?.anexoIII?.pIBSSN, '5.632020');
  });
});

describe('2026 × 2027 × 2029 × 2030 × 2033 (Anexo I, RBT12 = 720.000,00, eff 7,575)', () => {
  const casos: [string, string, string, string][] = [
    ['2027-03', '2027-2028', '1.161248', '0.012878'], // CBS 15,33; IBS 0,17
    ['2028-12', '2027-2028', '1.161248', '0.012878'],
    ['2029-03', '2029', '1.174125', '0.253763'], // CBS 15,50; IBS 3,35
    ['2030-03', '2030', '1.174125', '0.507525'], // IBS 6,70
    ['2031-03', '2031', '1.174125', '0.761288'], // IBS 10,05
    ['2032-03', '2032', '1.174125', '1.015050'], // IBS 13,40
    ['2033-03', '2033+', '1.174125', '2.537625'], // IBS 33,50 (absorve o ICMS)
    ['2035-03', '2033+', '1.174125', '2.537625'],
  ];
  it.each(casos)('competência %s usa o período %s', (comp, periodo, cbs, ibs) => {
    const r = calcularAliquotaEfetiva(comRbt12(comp, '720000.00'));
    expect(r.memoria.periodoTabela).toBe(periodo);
    perto(r.aliquotasEfetivas?.anexoI?.pCBSSN, cbs);
    perto(r.aliquotasEfetivas?.anexoI?.pIBSSN, ibs, '0.000001');
  });

  it('2026 não gera aliquotasEfetivas de CBS/IBS, mas traz as parcelas por dentro', () => {
    const r = calcularAliquotaEfetiva(comRbt12('2026-06', '720000.00'));
    expect(r.aliquotasEfetivas).toBeUndefined();
    expect(r.memoria.periodoTabela).toBe('2026');
    expect(r.memoria.regraJanela).toBe('ate-2026');
    perto(r.memoria.anexos.III.aliquotaEfetiva, '11.05', '0.00001');
    expect(Object.keys(r.memoria.anexos.III.parcelas)).toEqual(['IRPJ', 'CSLL', 'Cofins', 'PIS/Pasep', 'CPP', 'ISS']);
    perto(r.memoria.anexos.III.parcelas.ISS, (11.05 * 0.325).toFixed(7));
  });

  it('2026: teto do ISS com os tributos de 2026 (Cofins e PIS separados)', () => {
    const r = calcularAliquotaEfetiva(comRbt12('2026-06', '3000000.00'));
    expect(r.memoria.anexos.III.tetoIssAplicado).toBe(true);
    // (16,812 − 5) × 19,28%
    perto(r.memoria.anexos.III.parcelas.Cofins, '2.2773', '0.0001');
  });

  it('2029: teto do ISS em 4,5%', () => {
    const r = calcularAliquotaEfetiva(comRbt12('2029-03', '3000000.00'));
    expect(r.memoria.anexos.III.parcelas.ISS).toBe('4.5');
  });
});

describe('janela de meses', () => {
  const mensal = (de: string, ate: string, valor: string) => {
    const out: Record<string, string> = {};
    let [a, m] = de.split('-').map(Number);
    for (;;) {
      const k = `${a}-${String(m).padStart(2, '0')}`;
      out[k] = valor;
      if (k === ate) break;
      m++;
      if (m > 12) { m = 1; a++; }
    }
    return out;
  };

  it('2027: PA 07/2027 usa junho/2026 a maio/2027 (exclui o mês anterior)', () => {
    const r = calcularAliquotaEfetiva({
      competencia: '2027-07',
      receitaMensal: { ...mensal('2026-05', '2027-06', '1000'), '2027-06': '999999', '2026-05': '999999' },
      folhaMensal: {},
    });
    expect(r.memoria.janela).toMatchObject({ inicio: '2026-06', fim: '2027-05' });
    expect(r.memoria.janela?.meses).toHaveLength(12);
    expect(r.memoria.rbt12).toBe('12000');
  });

  it('2027: PA 03/2027 usa fevereiro/2026 a janeiro/2027', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: {}, folhaMensal: {} });
    expect(r.memoria.janela).toMatchObject({ inicio: '2026-02', fim: '2027-01' });
  });

  it('2026: regra antiga, 12 meses anteriores ao PA', () => {
    const r = calcularAliquotaEfetiva({
      competencia: '2026-07',
      receitaMensal: { ...mensal('2025-07', '2026-06', '1000'), '2026-07': '999999', '2025-06': '999999' },
      folhaMensal: {},
    });
    expect(r.memoria.janela).toMatchObject({ inicio: '2025-07', fim: '2026-06' });
    expect(r.memoria.rbt12).toBe('12000');
  });

  it('janela que atravessa a virada 2026 → 2027 mantém a regra pela competência', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2026-12', receitaMensal: {}, folhaMensal: {} });
    expect(r.memoria.janela).toMatchObject({ inicio: '2025-12', fim: '2026-11' });
    const r2 = calcularAliquotaEfetiva({ competencia: '2027-01', receitaMensal: {}, folhaMensal: {} });
    expect(r2.memoria.janela).toMatchObject({ inicio: '2025-12', fim: '2026-11' });
  });

  it('meses sem lançamento entram como zero e ficam registrados na memória', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: { '2026-02': '1200' }, folhaMensal: {} });
    expect(r.memoria.rbt12).toBe('1200');
    expect(r.memoria.mesesSemLancamento).toHaveLength(11);
    expect(r.memoria.mesesSemLancamento).not.toContain('2026-02');
  });

  it('RBT12 = 0 resulta na 1ª faixa (alíquota efetiva = nominal)', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: {}, folhaMensal: {} });
    expect(r.memoria.faixa).toBe(1);
    expect(r.memoria.anexos.III.aliquotaEfetiva).toBe('6');
  });
});

describe('Fator R', () => {
  const caso = (folha: string) => calcularAliquotaEfetiva(comRbt12('2027-03', '100000', folha));

  it('exatamente 0,28 é Anexo III (fatorR true)', () => {
    const r = caso('28000');
    expect(r.aliquotasEfetivas?.fatorR).toBe(true);
    expect(r.memoria.fatorR.razaoTruncada).toBe('0.28');
  });

  it('logo abaixo de 0,28 (0,2799) é Anexo V (fatorR false)', () => {
    const r = caso('27990');
    expect(r.aliquotasEfetivas?.fatorR).toBe(false);
    expect(r.memoria.fatorR.razaoTruncada).toBe('0.27');
  });

  it('0,2774 trunca para 0,27 e 0,2899 trunca para 0,28', () => {
    expect(caso('27740').memoria.fatorR.razaoTruncada).toBe('0.27');
    const alto = caso('28990');
    expect(alto.memoria.fatorR.razaoTruncada).toBe('0.28');
    expect(alto.aliquotasEfetivas?.fatorR).toBe(true);
  });

  it('bordas: folha zero com receita dá 0,01; folha positiva sem receita dá 0,28', () => {
    expect(caso('0').memoria.fatorR.razaoTruncada).toBe('0.01');
    expect(caso('0').aliquotasEfetivas?.fatorR).toBe(false);
    const semReceita = calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: {}, folhaMensal: { '2026-05': '1000' } });
    expect(semReceita.memoria.fatorR.razaoTruncada).toBe('0.28');
    expect(semReceita.aliquotasEfetivas?.fatorR).toBe(true);
  });

  it('o anexo aplicado à atividade 09 segue o Fator R', () => {
    expect(calcularAliquotaEfetiva({ ...comRbt12('2027-03', '100000', '28000'), cAtivSN: '09' }).memoria.anexoAplicado).toBe('III');
    expect(calcularAliquotaEfetiva({ ...comRbt12('2027-03', '100000', '27990'), cAtivSN: '09' }).memoria.anexoAplicado).toBe('V');
    expect(calcularAliquotaEfetiva({ ...comRbt12('2027-03', '100000'), cAtivSN: '13' }).memoria.anexoAplicado).toBe('IV');
    expect(calcularAliquotaEfetiva(comRbt12('2027-03', '100000')).memoria.anexoAplicado).toBeNull();
  });
});

describe('início de atividade (2027)', () => {
  const inicio = '2027-03-02';

  it.each(['2027-03', '2027-04'])('PA %s (1º e 2º mês): 1ª faixa e fator r 0,28', (competencia) => {
    const r = calcularAliquotaEfetiva({ competencia, receitaMensal: { '2027-03': '8000' }, folhaMensal: {}, dataInicioAtividade: inicio });
    expect(r.memoria.rbt12).toBeNull();
    expect(r.memoria.janela).toBeNull();
    expect(r.memoria.faixa).toBe(1);
    expect(r.aliquotasEfetivas?.fatorR).toBe(true);
    expect(r.memoria.anexos.III.aliquotaEfetiva).toBe('6');
    perto(r.aliquotasEfetivas?.anexoIII?.pCBSSN, '0.925800');
  });

  it('PA 05/2027 (3º mês): 8.000 / 1 × 12 = 96.000,00', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-05', receitaMensal: { '2027-03': '8000', '2027-04': '7000' }, folhaMensal: {}, dataInicioAtividade: inicio });
    expect(r.memoria.rbt12).toBe('96000');
    expect(r.memoria.janela?.meses).toEqual(['2027-03']);
    expect(r.memoria.inicioAtividade?.mesDeAtividade).toBe(3);
  });

  it('PA 06/2027 (4º mês): 15.000 / 2 × 12 = 90.000,00', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-06', receitaMensal: { '2027-03': '8000', '2027-04': '7000', '2027-05': '9000' }, folhaMensal: {}, dataInicioAtividade: inicio });
    expect(r.memoria.rbt12).toBe('90000');
  });

  it('13º mês: 11 meses de receita / 11 × 12; 14º mês: regra geral com 12 meses', () => {
    const receita: Record<string, string> = {};
    for (const mes of ['2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03']) receita[mes] = '1000';
    const r13 = calcularAliquotaEfetiva({ competencia: '2028-03', receitaMensal: receita, folhaMensal: {}, dataInicioAtividade: inicio });
    expect(r13.memoria.inicioAtividade?.mesDeAtividade).toBe(13);
    expect(r13.memoria.janela?.meses).toHaveLength(11);
    expect(r13.memoria.rbt12).toBe('12000');
    const r14 = calcularAliquotaEfetiva({ competencia: '2028-04', receitaMensal: receita, folhaMensal: {}, dataInicioAtividade: inicio });
    expect(r14.memoria.inicioAtividade).toBeNull();
    expect(r14.memoria.janela).toMatchObject({ inicio: '2027-03', fim: '2028-02' });
    expect(r14.memoria.janela?.meses).toHaveLength(12);
    expect(r14.memoria.rbt12).toBe('12000');
  });

  it('fator r do 3º ao 13º mês: folha / receita dos mesmos meses', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-06', receitaMensal: { '2027-03': '10000', '2027-04': '10000' }, folhaMensal: { '2027-03': '2800', '2027-04': '2800' }, dataInicioAtividade: inicio });
    expect(r.memoria.fatorR.razaoTruncada).toBe('0.28');
    expect(r.aliquotasEfetivas?.fatorR).toBe(true);
  });

  it('receita anterior ao início de atividade é ignorada', () => {
    const r = calcularAliquotaEfetiva({ competencia: '2027-05', receitaMensal: { '2027-02': '50000', '2027-03': '8000' }, folhaMensal: {}, dataInicioAtividade: inicio });
    expect(r.memoria.rbt12).toBe('96000');
  });

  it('início de atividade posterior à competência é entrada inválida', () => {
    expect(() => calcularAliquotaEfetiva({ competencia: '2027-02', receitaMensal: {}, folhaMensal: {}, dataInicioAtividade: inicio })).toThrowError(ErroAliquotaEfetiva);
  });
});

describe('início de atividade (2026, regra antiga)', () => {
  it('1º mês: receita do mês × 12; 3º mês: média dos anteriores × 12', () => {
    const r1 = calcularAliquotaEfetiva({ competencia: '2026-03', receitaMensal: { '2026-03': '5000' }, folhaMensal: {}, dataInicioAtividade: '2026-03-10' });
    expect(r1.memoria.rbt12).toBe('60000');
    const r3 = calcularAliquotaEfetiva({ competencia: '2026-05', receitaMensal: { '2026-03': '5000', '2026-04': '7000', '2026-05': '99999' }, folhaMensal: {}, dataInicioAtividade: '2026-03-10' });
    expect(r3.memoria.rbt12).toBe('72000'); // (5000 + 7000) / 2 × 12
    expect(r3.memoria.avisos.length).toBeGreaterThan(0);
  });
});

describe('limites do escopo do MVP', () => {
  const codigo = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return e instanceof ErroAliquotaEfetiva ? e.codigo : 'outro';
    }
    return null;
  };

  it('3.600.000,00 calcula; um centavo acima é FORA_DO_ESCOPO', () => {
    expect(codigo(() => calcularAliquotaEfetiva(comRbt12('2027-03', '3600000.00')))).toBeNull();
    expect(codigo(() => calcularAliquotaEfetiva(comRbt12('2027-03', '3600000.01')))).toBe('FORA_DO_ESCOPO');
    expect(codigo(() => calcularAliquotaEfetiva(comRbt12('2027-03', '4800000.00')))).toBe('FORA_DO_ESCOPO');
  });

  it('acima de 4.800.000,00 é ACIMA_DO_LIMITE_EPP', () => {
    expect(codigo(() => calcularAliquotaEfetiva(comRbt12('2027-03', '4800000.01')))).toBe('ACIMA_DO_LIMITE_EPP');
  });

  it('impedimentoSublimite é sempre false', () => {
    expect(calcularAliquotaEfetiva(comRbt12('2027-03', '3000000')).aliquotasEfetivas?.impedimentoSublimite).toBe(false);
  });

  it('entradas inválidas', () => {
    expect(codigo(() => calcularAliquotaEfetiva({ competencia: '2027-13', receitaMensal: {}, folhaMensal: {} }))).toBe('ENTRADA_INVALIDA');
    expect(codigo(() => calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: { '2027-01': 'abc' }, folhaMensal: {} }))).toBe('ENTRADA_INVALIDA');
    expect(codigo(() => calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: { '2027-01': '-1' }, folhaMensal: {} }))).toBe('ENTRADA_INVALIDA');
    expect(codigo(() => calcularAliquotaEfetiva({ competencia: '2027-03', receitaMensal: { '01/2027': '1' }, folhaMensal: {} }))).toBe('ENTRADA_INVALIDA');
  });
});

describe('saída para a calculadora e memória', () => {
  it('alíquotas são texto decimal (sem expoente, sem float) com no máximo 34 casas', () => {
    const a = calcularAliquotaEfetiva(comRbt12('2027-03', '1425600.00')).aliquotasEfetivas;
    const textos = [a?.anexoI, a?.anexoII, a?.anexoIII, a?.anexoIV, a?.anexoV, a?.anexoIII?.semRedistribuicaoISS].flatMap((p) => [p?.pCBSSN, p?.pIBSSN]);
    for (const t of textos) {
      expect(typeof t).toBe('string');
      expect(t).toMatch(/^\d{1,3}(\.\d{1,34})?$/);
    }
    expect(a?.anexoIII?.pCBSSN).toBe('2.21535');
  });

  it('descreverMemoria cobre RBT12, janela, faixa, fator r e parcelas', () => {
    const r = calcularAliquotaEfetiva({ ...comRbt12('2027-03', '720000', '100000'), cAtivSN: '09' });
    const texto = descreverMemoria(r.memoria).join('\n');
    expect(texto).toContain('RBT12 usada 720000');
    expect(texto).toContain('2026-02 a 2027-01');
    expect(texto).toContain('Faixa 3');
    expect(texto).toContain('Fator R');
    expect(texto).toContain('Anexo aplicado à atividade: V');
    expect(texto).toContain('Anexo III: nominal 13.50%');
  });
});
