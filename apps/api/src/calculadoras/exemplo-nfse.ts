import type { OperacaoNfseSimples } from './calculadora-simples.types.js';

/**
 * Dev de software (NBS 1.1502.20.00, atividade 09 sujeita ao Fator R) emitindo
 * R$ 10.000,00 em março de 2027. As alíquotas efetivas são as da suíte de testes
 * da calculadora da Receita; no produto virão do cálculo da ADR 0001.
 */
export const EXEMPLO_NFSE_DEV: OperacaoNfseSimples = {
  id: 'exemplo-nfse-dev-001',
  versao: '3.0.0',
  data: '2027-03-15',
  tpDoc: '91',
  opSimpNac: '3',
  regApIBSCBSSN: '1',
  regApTribSN: '1',
  aliquotasEfetivas: {
    fatorR: true,
    impedimentoSublimite: false,
    anexoI: { pCBSSN: '1.1612', pIBSSN: '0.0129' },
    anexoII: { pCBSSN: '1.1184', pIBSSN: '0.0121' },
    anexoIII: { pCBSSN: '2.2154', pIBSSN: '0.0257', semRedistribuicaoISS: { pCBSSN: '1.99', pIBSSN: '0.0231' } },
    anexoIV: { pCBSSN: '2.0119', pIBSSN: '0.022', semRedistribuicaoISS: { pCBSSN: '1.85', pIBSSN: '0.0202' } },
    anexoV: { pCBSSN: '3.2534', pIBSSN: '0.0363' },
  },
  itens: [
    {
      numero: 1,
      cAtivSN: '09',
      cClassTrib: '000001',
      nbs: '115022000',
      baseCalculo: '10000.00',
      tribISSQN: '1',
      tpRetISSQN: '1',
    },
  ],
};
