import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '@nfse/contratos';
import { api } from './cliente';
import { resolver } from './erros';

export type Recorrencia = components['schemas']['RecorrenciaDto'];
export type CriarRecorrencia = components['schemas']['CriarRecorrenciaDto'];
export type AtualizarRecorrencia = components['schemas']['AtualizarRecorrenciaDto'];
export type GerarAgora = components['schemas']['GerarAgoraDto'];

export const CHAVE_RECORRENCIAS = ['recorrencias'] as const;

export function useRecorrencias() {
  return useQuery({
    queryKey: CHAVE_RECORRENCIAS,
    queryFn: async () => (await resolver(api.GET('/recorrencias'))) ?? [],
  });
}

/** Serviços de vários Prestadores de uma vez (mesma chave de cache de `useServicos`). */
export function useServicosDosPrestadores(prestadorIds: string[]) {
  const ids = [...new Set(prestadorIds)];
  return useQueries({
    queries: ids.map((prestadorId) => ({
      queryKey: ['servicos', prestadorId],
      queryFn: async () => (await resolver(api.GET('/servicos', { params: { query: { prestadorId } } }))) ?? [],
    })),
    combine: (rs) => rs.flatMap((r) => r.data ?? []),
  });
}

export function useSalvarRecorrencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id?: string; dados: CriarRecorrencia | AtualizarRecorrencia }) =>
      p.id
        ? (await resolver(api.PATCH('/recorrencias/{id}', { params: { path: { id: p.id } }, body: p.dados as AtualizarRecorrencia })))!
        : (await resolver(api.POST('/recorrencias', { body: p.dados as CriarRecorrencia })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_RECORRENCIAS }),
  });
}

export function useAtivarRecorrencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; ativa: boolean }) =>
      (await resolver(api.PATCH('/recorrencias/{id}', { params: { path: { id: p.id } }, body: { ativa: p.ativa } })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_RECORRENCIAS }),
  });
}

export function useRemoverRecorrencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => resolver(api.DELETE('/recorrencias/{id}', { params: { path: { id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_RECORRENCIAS }),
  });
}

export function useGerarAgora() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await resolver(api.POST('/recorrencias/{id}/gerar-agora', { params: { path: { id } } })))!,
    // A geração muda a recorrência (última execução/erro) e a lista de notas, mesmo quando falha.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: CHAVE_RECORRENCIAS });
      qc.invalidateQueries({ queryKey: ['notas'] });
    },
  });
}
