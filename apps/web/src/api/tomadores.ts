import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '@nfse/contratos';
import { api } from './cliente';
import { resolver } from './erros';

export type Tomador = components['schemas']['TomadorDto'];
export type CriarTomador = components['schemas']['CriarTomadorDto'];
export type AtualizarTomador = components['schemas']['AtualizarTomadorDto'];
export type EnderecoTomador = components['schemas']['EnderecoDto'];
export type TipoTomador = Tomador['tipo'];

export const CHAVE_TOMADORES = ['tomadores'] as const;

export function useTomadores() {
  return useQuery({
    queryKey: CHAVE_TOMADORES,
    queryFn: async () => (await resolver(api.GET('/tomadores'))) ?? [],
  });
}

export function useSalvarTomador() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id?: string; dados: CriarTomador | AtualizarTomador }) =>
      p.id
        ? (await resolver(api.PATCH('/tomadores/{id}', { params: { path: { id: p.id } }, body: p.dados as AtualizarTomador })))!
        : (await resolver(api.POST('/tomadores', { body: p.dados as CriarTomador })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_TOMADORES }),
  });
}

export function useRemoverTomador() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => resolver(api.DELETE('/tomadores/{id}', { params: { path: { id: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_TOMADORES }),
  });
}
