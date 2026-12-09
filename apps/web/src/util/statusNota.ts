import type { components } from '@nfse/contratos';

export type StatusNota = components['schemas']['NotaListaDto']['status'];

export const STATUS_NOTA: { v: StatusNota; rotulo: string; selo: 'ok' | 'aviso' | 'erro-selo' | 'neutro' }[] = [
  { v: 'rascunho', rotulo: 'Rascunho', selo: 'neutro' },
  { v: 'enfileirada', rotulo: 'Na fila', selo: 'aviso' },
  { v: 'processando', rotulo: 'Processando', selo: 'aviso' },
  { v: 'emitida', rotulo: 'Emitida', selo: 'ok' },
  { v: 'rejeitada', rotulo: 'Rejeitada', selo: 'erro-selo' },
  { v: 'erro', rotulo: 'Erro', selo: 'erro-selo' },
];

export const rotuloStatus = (s: StatusNota) => STATUS_NOTA.find((x) => x.v === s)?.rotulo ?? s;
export const emAndamento = (s: StatusNota) => s === 'enfileirada' || s === 'processando';
