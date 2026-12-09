/**
 * Contrato do endpoint não assistido da calculadora do Simples
 * (POST /calculadora/observabilidade/simples-nacional/nao-assistido), recorte NFS-e.
 * Decimais trafegam como string em todas as direções (regra: dinheiro nunca em float).
 */

export type Decimal = string;

export type ParAliquotas = { pCBSSN: Decimal; pIBSSN?: Decimal | null };
export type AnexoComIss = ParAliquotas & { semRedistribuicaoISS?: ParAliquotas | null };

/** Alíquotas efetivas do prestador no período, em pontos percentuais (ADR 0001). */
export type AliquotasEfetivas = {
  fatorR: boolean;
  impedimentoSublimite?: boolean;
  anexoI?: ParAliquotas;
  anexoII?: ParAliquotas;
  anexoIII?: AnexoComIss;
  anexoIV?: AnexoComIss;
  anexoV?: AnexoComIss;
};

export type ItemNfse = {
  numero: 1;
  cAtivSN: string;
  cClassTrib: string;
  nbs: string;
  baseCalculo: Decimal;
  /** 1 tributável; 2 imunidade; 3 exportação; 4 não incidência. */
  tribISSQN?: '1' | '2' | '3' | '4';
  /** 1 não retido; 2 retido pelo tomador; 3 retido pelo intermediário. */
  tpRetISSQN?: '1' | '2' | '3';
};

export type OperacaoNfseSimples = {
  id: string;
  versao: string;
  data: string;
  tpDoc: '91';
  /** 3 = ME/EPP optante do Simples. MEI (2) está fora do escopo da calculadora. */
  opSimpNac: '3' | '4';
  regApIBSCBSSN: '1' | '2' | '3';
  regApTribSN: '1' | '2' | '3';
  aliquotasEfetivas: AliquotasEfetivas;
  itens: [ItemNfse];
};

export type EstadoItem =
  | 'CALCULADO'
  | 'CALCULO_SIMULADO'
  | 'NAO_CALCULADO'
  | 'INCONSISTENCIA_ENTRADA'
  | 'NAO_IMPLEMENTADO'
  | 'FALHA_TECNICA';

export type TributosItem = {
  vRBSNitem: Decimal;
  tpRBSN: number;
  tpRBSNDescricao: string;
  vBC: Decimal;
  pIBSSN?: Decimal;
  vIBSSN?: Decimal;
  vIBSPendSusp?: Decimal;
  pCBSSN?: Decimal;
  vCBSSN?: Decimal;
  vCBSPendSusp?: Decimal;
  totalItem: Decimal;
  memoriaCalculo?: unknown;
};

export type ResultadoSimples = {
  oper: Record<string, string>;
  resolucaoAliquotas?: {
    fatorR: boolean;
    indSublimite: boolean;
    itens: Array<{ numero: number; cAtivSN: string; anexoAplicado: string; tipoAliquota: string; pCBSSN?: Decimal; pIBSSN?: Decimal; motivo: string }>;
  };
  objetos: Array<{
    nObj: number;
    estadoItem: EstadoItem;
    motivoEstado?: { codigo: string; descricao: string };
    tribCalc?: TributosItem;
    erros?: Array<{ code: string; title: string; pointer?: string; detail?: string }>;
  }>;
  total?: {
    vRBSNtot: Decimal;
    vBC: Decimal;
    vIBSSNtot: Decimal;
    vCBSSNtot: Decimal;
    totalTributos: Decimal;
  };
};
