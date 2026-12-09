import dados from './indicadores-operacao.json';

/** Indicador de operação (cIndOp) do Anexo VII da NFS-e; origem registrada no topo do JSON. */
export interface IndicadorOperacao {
  codigo: string;
  tipoOperacao: string | null;
  caracteristicaFornecimento: string | null;
  localFornecimento: string | null;
  dispositivoLegal: string | null;
  observacao: string | null;
  indNFe: boolean;
  indNFSe: boolean;
  indNFSeVia: boolean;
  localIncidenciaIbs: string | null;
}

export const INDICADORES_OPERACAO: readonly IndicadorOperacao[] = dados.itens;
const CODIGOS = new Set(INDICADORES_OPERACAO.map((i) => i.codigo));

export const indicadorOperacaoExiste = (codigo: string) => CODIGOS.has(codigo);
