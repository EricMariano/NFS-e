import { semAcento } from '../comum/texto.js';
import dados from './tributacao-nacional.json';

/** Item da Lista Nacional de Serviços (cTribNac, 6 dígitos); origem registrada no topo do JSON. */
export interface TributacaoNacional {
  codigo: string;
  descricao: string;
}

export const TRIBUTACAO_NACIONAL: readonly TributacaoNacional[] = dados.itens;
const CODIGOS = new Set(TRIBUTACAO_NACIONAL.map((i) => i.codigo));
const INDICE = TRIBUTACAO_NACIONAL.map((i) => ({ item: i, texto: semAcento(i.descricao) }));

export const tributacaoNacionalExiste = (codigo: string) => CODIGOS.has(codigo);

/** Busca por prefixo do código ou parte da descrição, sem acento nem diferença de caixa. */
export function buscarTributacaoNacional(q?: string, limite = 50): TributacaoNacional[] {
  const termo = q ? semAcento(q.trim()) : '';
  const achados = termo === '' ? INDICE : INDICE.filter((e) => e.item.codigo.startsWith(termo) || e.texto.includes(termo));
  return achados.slice(0, limite).map((e) => e.item);
}
