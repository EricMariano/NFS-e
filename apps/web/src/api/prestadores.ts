import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '@nfse/contratos';
import { api, paramId } from './cliente';
import { resolver } from './erros';

export type Prestador = components['schemas']['PrestadorDto'];
export type CriarPrestador = components['schemas']['CriarPrestadorDto'];
export type AtualizarPrestador = components['schemas']['AtualizarPrestadorDto'];

/** O gerador do contrato tipa texto anulável como `Record<string, never> | null` (ver relatório); este é o ajuste. */
export type TextoAnulavel = Record<string, never> | null;
export const textoOuNulo = (v: string): TextoAnulavel => (v.trim() === '' ? null : (v.trim() as unknown as TextoAnulavel));

export const CHAVE_PRESTADORES = ['prestadores'] as const;

export function usePrestadores() {
  return useQuery({
    queryKey: CHAVE_PRESTADORES,
    queryFn: async () => (await resolver(api.GET('/prestadores'))) ?? [],
  });
}

export function useSalvarPrestador() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id?: string; dados: CriarPrestador | AtualizarPrestador }) => {
      const r = p.id
        ? await resolver(api.PATCH('/prestadores/{id}', { params: paramId(p.id), body: p.dados as AtualizarPrestador }))
        : await resolver(api.POST('/prestadores', { body: p.dados as CriarPrestador }));
      return r!;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_PRESTADORES }),
  });
}

export function useRemoverPrestador() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => resolver(api.DELETE('/prestadores/{id}', { params: paramId(id) })),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_PRESTADORES }),
  });
}

/** Multipart com `arquivo` e `senha`. A senha só existe no FormData desta chamada: nada de estado global, URL ou storage. */
export function useEnviarCertificado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; formulario: FormData }) =>
      (await resolver(
        api.POST('/prestadores/{id}/certificado', {
          params: paramId(p.id),
          body: { arquivo: '', senha: '' }, // só para o tipo; quem vai no corpo é o FormData
          bodySerializer: () => p.formulario,
        }),
      ))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_PRESTADORES }),
  });
}
