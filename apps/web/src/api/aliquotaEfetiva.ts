import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '@nfse/contratos';
import { api } from './cliente';
import { ErroHttp, resolver } from './erros';

export type Movimento = components['schemas']['MovimentoDto'];
export type SalvarMovimento = components['schemas']['SalvarMovimentoDto'];
export type SugestaoReceita = components['schemas']['SugestaoReceitaDto'];
export type AliquotaEfetiva = components['schemas']['AliquotaEfetivaDto'];
export type ConferenciaDas = components['schemas']['ResultadoConferenciaDto'];
export type SalvarConferenciaDas = components['schemas']['SalvarConferenciaDasDto'];

export function useMovimentos(prestadorId: string, de: string, ate: string) {
  return useQuery({
    queryKey: ['movimentos', prestadorId, de, ate],
    enabled: prestadorId !== '',
    queryFn: async () =>
      (await resolver(api.GET('/prestadores/{id}/movimentos', { params: { path: { id: prestadorId }, query: { de, ate } } }))) ?? [],
  });
}

/** Salva a linha do mês; o resultado do cálculo depende dos lançamentos, então também é invalidado. */
export function useSalvarMovimento(prestadorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { competencia: string; dados: SalvarMovimento }) =>
      (await resolver(api.PUT('/prestadores/{id}/movimentos/{competencia}', { params: { path: { id: prestadorId, competencia: p.competencia } }, body: p.dados })))!,
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['movimentos', prestadorId] }), qc.invalidateQueries({ queryKey: ['aliquota-efetiva', prestadorId] })]),
  });
}

export function useRemoverMovimento(prestadorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (competencia: string) => resolver(api.DELETE('/prestadores/{id}/movimentos/{competencia}', { params: { path: { id: prestadorId, competencia } } })),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['movimentos', prestadorId] }), qc.invalidateQueries({ queryKey: ['aliquota-efetiva', prestadorId] })]),
  });
}

/** Soma das notas emitidas no mês: só sugere, quem grava é o usuário. */
export function useSugerirReceita(prestadorId: string) {
  return useMutation({
    mutationFn: async (competencia: string) =>
      (await resolver(api.GET('/prestadores/{id}/movimentos/{competencia}/sugestao', { params: { path: { id: prestadorId, competencia } } })))!,
  });
}

/** Erros 4xx de regra (422: fora do escopo, acima do limite) são respostas finais: não se repete a consulta. */
export function useAliquotaEfetiva(prestadorId: string, competencia: string) {
  return useQuery({
    queryKey: ['aliquota-efetiva', prestadorId, competencia],
    enabled: prestadorId !== '' && /^\d{4}-(0[1-9]|1[0-2])$/.test(competencia),
    retry: (tentativas, erro) => !(erro instanceof ErroHttp && erro.status !== undefined && erro.status < 500) && tentativas < 2,
    queryFn: async () =>
      (await resolver(api.GET('/prestadores/{id}/aliquota-efetiva', { params: { path: { id: prestadorId }, query: { competencia } } })))!,
  });
}

export function useSalvarConferenciaDas(prestadorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { competencia: string; dados: SalvarConferenciaDas }) =>
      (await resolver(api.PUT('/prestadores/{id}/conferencias-das/{competencia}', { params: { path: { id: prestadorId, competencia: p.competencia } }, body: p.dados })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['aliquota-efetiva', prestadorId] }),
  });
}
