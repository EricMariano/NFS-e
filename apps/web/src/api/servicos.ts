import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '@nfse/contratos';
import { api } from './cliente';
import { resolver } from './erros';

export type Servico = components['schemas']['ServicoDto'];
export type CriarServico = components['schemas']['CriarServicoDto'];
export type AtualizarServico = components['schemas']['AtualizarServicoDto'];
export type NbsOpcao = components['schemas']['NbsOpcaoDto'];
export type ClassificacaoOpcao = components['schemas']['ClassificacaoOpcaoDto'];
export type IndicadorOperacao = components['schemas']['IndicadorOperacaoDto'];
export type TributacaoNacionalOpcao = components['schemas']['TributacaoNacionalOpcaoDto'];

export function useServicos(prestadorId: string) {
  return useQuery({
    queryKey: ['servicos', prestadorId],
    enabled: prestadorId !== '',
    queryFn: async () => (await resolver(api.GET('/servicos', { params: { query: { prestadorId } } }))) ?? [],
  });
}

export function useSalvarServico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id?: string; dados: CriarServico | AtualizarServico }) =>
      p.id
        ? (await resolver(api.PATCH('/servicos/{id}', { params: { path: { id: p.id } }, body: p.dados as AtualizarServico })))!
        : (await resolver(api.POST('/servicos', { body: p.dados as CriarServico })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['servicos'] }),
  });
}

export function useConfirmarServico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await resolver(api.POST('/servicos/{id}/confirmar', { params: { path: { id: id } } })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['servicos'] }),
  });
}

export function useRemoverServico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => resolver(api.DELETE('/servicos/{id}', { params: { path: { id: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['servicos'] }),
  });
}

/** Busca de NBS no servidor (código ou parte da descrição). */
export function useBuscaNbs(q: string) {
  return useQuery({
    queryKey: ['apoio', 'nbs', q],
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
    queryFn: async () => (await resolver(api.GET('/servicos/apoio/nbs', { params: { query: { q: q.trim(), limite: 30 } } }))) ?? [],
  });
}

/** Lista de classificações (a API guarda em cache); a tela filtra o texto localmente. */
export function useClassificacoes(nbs: string) {
  return useQuery({
    queryKey: ['apoio', 'classificacoes', nbs],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await resolver(api.GET('/servicos/apoio/classificacoes', { params: { query: nbs ? { nbs } : {} } }))) ?? [],
  });
}

export function useIndicadoresOperacao() {
  return useQuery({
    queryKey: ['apoio', 'indicadores-operacao'],
    staleTime: Infinity,
    queryFn: async () => (await resolver(api.GET('/servicos/apoio/indicadores-operacao'))) ?? [],
  });
}

/** Busca na Lista Nacional de Serviços (cTribNac): código ou parte da descrição, sem acento. */
export function useBuscaTributacaoNacional(q: string) {
  return useQuery({
    queryKey: ['apoio', 'tributacao-nacional', q],
    enabled: q.trim().length >= 2,
    staleTime: Infinity,
    queryFn: async () => (await resolver(api.GET('/servicos/apoio/tributacao-nacional', { params: { query: { q: q.trim(), limite: 30 } } }))) ?? [],
  });
}
