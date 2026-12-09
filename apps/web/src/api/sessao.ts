import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './cliente';
import { mensagemDeErro } from './erros';

export const CHAVE_SESSAO = ['sessao'] as const;

export class ErroApi extends Error {}

/** Sessão atual: o resumo do usuário, ou null se não houver sessão (401). */
export function useSessao() {
  return useQuery({
    queryKey: CHAVE_SESSAO,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, response } = await api.GET('/auth/eu').catch(() => ({ data: undefined, response: undefined }));
      if (response?.status === 401) return null;
      if (!data) throw new ErroApi(mensagemDeErro(response?.status));
      return data;
    },
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (corpo: { email: string; senha: string }) => {
      const { data, response } = await api.POST('/auth/login', { body: corpo }).catch(() => ({ data: undefined, response: undefined }));
      if (!data) throw new ErroApi(mensagemDeErro(response?.status, 'login'));
      return data;
    },
    onSuccess: (resumo) => qc.setQueryData(CHAVE_SESSAO, resumo),
  });
}

export function useCadastro() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (corpo: { nomeConta: string; email: string; senha: string }) => {
      const { data, response } = await api.POST('/auth/cadastro', { body: corpo }).catch(() => ({ data: undefined, response: undefined }));
      if (!data) throw new ErroApi(mensagemDeErro(response?.status, 'cadastro'));
      return data;
    },
    onSuccess: (resumo) => qc.setQueryData(CHAVE_SESSAO, resumo),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.POST('/auth/logout').catch(() => undefined);
    },
    // Mesmo se a chamada falhar, a tela some com a sessão local; o cookie expira sozinho.
    onSettled: () => {
      qc.setQueryData(CHAVE_SESSAO, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== CHAVE_SESSAO[0] });
    },
  });
}
