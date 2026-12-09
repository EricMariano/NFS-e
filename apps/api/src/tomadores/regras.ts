import type { TipoTomador } from './dto.js';

/** Estado completo do Tomador (depois de mesclar o PATCH), para conferir as regras entre campos. */
export interface TomadorCandidato {
  tipo: TipoTomador;
  cnpj?: string | null;
  cpf?: string | null;
  nif?: string | null;
  motivoSemNif?: number | null;
  endereco?: { nacional?: unknown; exterior?: unknown } | null;
}

/**
 * Regras do grupo `toma` da DPS que dependem do tipo (docs/pesquisa/emissao-nfse-nacional.md):
 * - pj: só CNPJ; endereço nacional obrigatório (E0235).
 * - pf: só CPF; endereço, se houver, nacional.
 * - exterior: NIF ou cNaoNIF (nunca os dois, nunca 0: E0226); endereço no exterior obrigatório (E0242), país não BR (E0246).
 * Devolve as mensagens de erro (vazio = válido). O país BR é barrado no formato do DTO e no banco.
 */
export function erros(t: TomadorCandidato): string[] {
  const e: string[] = [];
  const tem = (v: unknown) => v !== null && v !== undefined;
  const { endereco } = t;
  if (t.tipo === 'pj') {
    if (!tem(t.cnpj)) e.push('cnpj é obrigatório no tipo pj.');
    if (tem(t.cpf) || tem(t.nif) || tem(t.motivoSemNif)) e.push('o tipo pj aceita só cnpj como identificação.');
    if (!endereco?.nacional || endereco.exterior) e.push('o tipo pj exige endereço nacional (endereco.nacional) e não aceita endereço no exterior.');
  } else if (t.tipo === 'pf') {
    if (!tem(t.cpf)) e.push('cpf é obrigatório no tipo pf.');
    if (tem(t.cnpj) || tem(t.nif) || tem(t.motivoSemNif)) e.push('o tipo pf aceita só cpf como identificação.');
    if (endereco && (!endereco.nacional || endereco.exterior)) e.push('o endereço do tipo pf deve ser nacional (endereco.nacional).');
  } else {
    if (tem(t.cnpj) || tem(t.cpf)) e.push('o tipo exterior não aceita cnpj nem cpf.');
    if (tem(t.nif) === tem(t.motivoSemNif)) e.push('no tipo exterior informe nif ou motivoSemNif (1 ou 2), um e só um.');
    if (!endereco?.exterior || endereco.nacional) e.push('o tipo exterior exige endereço no exterior (endereco.exterior) e não aceita endereço nacional.');
  }
  if (endereco && tem(endereco.nacional) === tem(endereco.exterior)) e.push('informe endereco.nacional ou endereco.exterior, um e só um.');
  return [...new Set(e)];
}
