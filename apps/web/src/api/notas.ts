import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { components } from '@nfse/contratos';
import { api, CABECALHO_CORRELACAO } from './cliente';
import { ErroHttp, MENSAGENS_NOTA, mensagemDeErro, resolver, type ErroApi } from './erros';
import { emAndamento, type StatusNota } from '../util/statusNota';

export type Nota = components['schemas']['NotaListaDto'];
export type NotaLista = components['schemas']['NotaListaDto'];
export type PreviaIbsCbs = components['schemas']['PreviaIbsCbsDto'];
export type NotaDetalhe = components['schemas']['NotaDetalheDto'];
export type CriarNota = components['schemas']['CriarNotaDto'];
export type ErroSefin = components['schemas']['ErroSefinDto'];

export const INTERVALO_POLLING_MS = 3000;

export type FiltroNotas = { status?: StatusNota; competencia?: string; pagina: number; limite: number };

/** Lista paginada; reconsulta a cada 3 s enquanto houver nota na fila ou processando. */
export function useNotas(filtro: FiltroNotas) {
  return useQuery({
    queryKey: ['notas', 'lista', filtro],
    queryFn: async () =>
      (await resolver(
        api.GET('/notas', {
          params: { query: { status: filtro.status, competencia: filtro.competencia, pagina: filtro.pagina, limite: filtro.limite } },
        }),
      ))!,
    refetchInterval: (q) => (q.state.data?.itens.some((n) => emAndamento(n.status)) ? INTERVALO_POLLING_MS : false),
  });
}

/** Detalhe; reconsulta a cada 3 s enquanto a nota estiver na fila ou processando. */
export function useNota(id: string) {
  return useQuery({
    queryKey: ['notas', 'detalhe', id],
    queryFn: async () => (await resolver(api.GET('/notas/{id}', { params: { path: { id } } })))!,
    refetchInterval: (q) => (q.state.data && emAndamento(q.state.data.status) ? INTERVALO_POLLING_MS : false),
  });
}

export function useCriarNota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dados: CriarNota) => (await resolver(api.POST('/notas', { body: dados })))!,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notas'] }),
  });
}

/** Devolve `valor` só depois de `ms` sem mudança: evita uma chamada a cada tecla. */
export function useAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return atrasado;
}

export const ATRASO_PREVIA_MS = 600;

/**
 * Prévia de IBS/CBS (`POST /notas/previa`, não grava nada). Só consulta com o corpo completo, e depois de
 * uma pausa na digitação. `corpo` é `null` enquanto o formulário está incompleto.
 */
export function usePreviaIbsCbs(corpo: CriarNota | null) {
  const chave = corpo ? JSON.stringify(corpo) : '';
  const atrasada = useAtrasado(chave, ATRASO_PREVIA_MS);
  const pronta = chave !== '' && atrasada === chave; // a chamada espera a digitação parar
  const consulta = useQuery({
    queryKey: ['notas', 'previa', atrasada],
    enabled: pronta,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => (await resolver(api.POST('/notas/previa', { body: JSON.parse(atrasada) as CriarNota })))!,
  });
  return { ...consulta, calculando: chave !== '' && (!pronta || consulta.isFetching) };
}

/** Baixa XML ou DANFSe com a sessão (cookie) e devolve o arquivo; erros viram ErroHttp em português. */
export async function baixarArquivo(id: string, tipo: 'xml' | 'danfse'): Promise<{ blob: Blob; nome: string }> {
  const r = await globalThis
    .fetch(new Request(`/api/notas/${encodeURIComponent(id)}/${tipo}`, { credentials: 'include', headers: { [CABECALHO_CORRELACAO]: crypto.randomUUID() } }))
    .catch(() => undefined);
  if (!r) throw new ErroHttp(mensagemDeErro(undefined));
  if (!r.ok) {
    const corpo = (await r.json().catch(() => undefined)) as ErroApi | undefined;
    const codigo = corpo?.codigo;
    const mensagem = (codigo && MENSAGENS_NOTA[codigo]) || (r.status === 401 || r.status >= 500 ? mensagemDeErro(r.status) : undefined) || 'Não foi possível baixar o arquivo.';
    throw new ErroHttp(mensagem, r.status, codigo);
  }
  const disposicao = r.headers.get('content-disposition') ?? '';
  const nome = /filename="?([^";]+)"?/.exec(disposicao)?.[1] ?? `nota.${tipo === 'xml' ? 'xml' : 'pdf'}`;
  return { blob: await r.blob(), nome };
}

/** Dispara o download pelo navegador usando um link temporário. */
export function salvarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
