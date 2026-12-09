import { beforeAll, describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { EXEMPLO_NFSE_DEV } from '../calculadoras/exemplo-nfse.js';
import type { OperacaoNfseSimples } from '../calculadoras/calculadora-simples.types.js';
import { calcularAliquotaEfetiva } from './aliquota-efetiva.js';

// Integração com o sidecar real; pulada se a calculadora do Simples não responder.
const URL_BASE = process.env.CALCULADORA_SIMPLES_URL ?? 'http://localhost:8082/api';

async function disponivel() {
  try {
    return (await fetch(`${URL_BASE}/versao`, { signal: AbortSignal.timeout(1_500) })).ok;
  } catch {
    return false;
  }
}

describe('alíquota efetiva calculada × calculadora do Simples (integração)', () => {
  let noAr = false;
  beforeAll(async () => {
    noAr = await disponivel();
  });
  const cliente = new CalculadoraSimplesClient(new ConfigService({ CALCULADORA_SIMPLES_URL: URL_BASE }));

  // RBT12 = 720.000,00 em 2027-03 (janela: fev/2026 a jan/2027)
  const receitaMensal = { '2026-02': '720000.00' };

  const casos: [string, string, boolean, string, string, string, string][] = [
    // folha 28% da receita: Anexo III (2,2154 → 2,22 com RBT12 de 1,4 mi; com 720 mil: 1,813305 → 1,81)
    ['fator r atingido', '201600.00', true, '1.81', '0.02', '181.00', '2.00'],
    // folha 0: Anexo V (3,2534375 → 3,25; 0,03625 → 0,04)
    ['fator r não atingido', '0', false, '3.25', '0.04', '325.00', '4.00'],
  ];

  for (const [nome, folha, fatorR, pCBS, pIBS, vCBS, vIBS] of casos) {
    it(`a calculadora aceita e calcula: ${nome}`, async (ctx) => {
    if (!noAr) ctx.skip();
    const calculo = calcularAliquotaEfetiva({
      competencia: '2027-03',
      receitaMensal,
      folhaMensal: { '2026-02': folha },
      cAtivSN: '09',
    });
    expect(calculo.aliquotasEfetivas?.fatorR).toBe(fatorR);

    const operacao: OperacaoNfseSimples = { ...EXEMPLO_NFSE_DEV, aliquotasEfetivas: calculo.aliquotasEfetivas! };
    const resultado = await cliente.calcularNfse(operacao);

    expect(resultado.objetos[0].estadoItem).toBe('CALCULADO');
    const item = resultado.objetos[0].tribCalc;
    expect(item?.pCBSSN).toBe(pCBS);
    expect(item?.pIBSSN).toBe(pIBS);
    expect(item?.vCBSSN).toBe(vCBS);
    expect(item?.vIBSSN).toBe(vIBS);
    expect(resultado.resolucaoAliquotas?.fatorR).toBe(fatorR);
    expect(resultado.resolucaoAliquotas?.itens[0].anexoAplicado).toContain(fatorR ? 'III' : 'V');
    });
  }
});
