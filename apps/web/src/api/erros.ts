import type { components } from '@nfse/contratos';

export type ErroApi = components['schemas']['ErroApiDto'];

/** Traduz o status HTTP da API em mensagem para o usuário. */
export function mensagemDeErro(status: number | undefined, contexto: 'cadastro' | 'login' | 'geral' = 'geral'): string {
  switch (status) {
    case 400:
      return 'Dados inválidos. Confira o nome, o e-mail e a senha (mínimo de 10 caracteres).';
    case 401:
      return contexto === 'login' ? 'E-mail ou senha inválidos.' : 'Sua sessão expirou. Entre novamente.';
    case 409:
      return 'Este e-mail já está cadastrado.';
    case 429:
      return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
    case undefined:
      return 'Não foi possível falar com o servidor. Verifique sua conexão.';
    default:
      return status >= 500 ? 'Erro no servidor. Tente novamente em instantes.' : 'Não foi possível concluir a operação.';
  }
}

/** Mensagens em português para o `codigo` do 422 do certificado A1 (iguais às da API, para o caso de a mensagem não vir). */
export const MENSAGENS_CERTIFICADO: Record<string, string> = {
  ARQUIVO_OU_SENHA_INVALIDO: 'O arquivo não é um certificado A1 (.pfx/.p12) válido ou a senha está incorreta.',
  SEM_CHAVE_PRIVADA: 'O arquivo não contém a chave privada do certificado.',
  CNPJ_NAO_ENCONTRADO: 'Não foi possível identificar o CNPJ no certificado.',
  CNPJ_DIVERGENTE: 'O CNPJ do certificado é diferente do CNPJ do Prestador.',
  CNPJ_ESPERADO_INVALIDO: 'O CNPJ do Prestador é inválido.',
  VENCIDO: 'O certificado está vencido.',
  AINDA_NAO_VALIDO: 'O certificado ainda não está válido.',
};

/** Mensagens em português para o `codigo` do 409/422 das notas (usadas quando a API não manda a mensagem). */
export const MENSAGENS_NOTA: Record<string, string> = {
  COMPETENCIA_FUTURA: 'A competência não pode ser uma data futura.',
  PRESTADOR_SEM_CERTIFICADO: 'O Prestador não tem certificado A1. Envie o certificado na tela do Prestador.',
  CERTIFICADO_VENCIDO: 'O certificado A1 do Prestador está vencido. Envie um certificado válido na tela do Prestador.',
  SERVICO_NAO_CONFIRMADO: 'Este serviço ainda não teve a classificação confirmada. Confirme-o na tela de Serviços.',
  SERVICO_DE_OUTRO_PRESTADOR: 'O serviço escolhido pertence a outro Prestador.',
  TOMADOR_IGUAL_AO_PRESTADOR: 'O Tomador não pode ser o próprio Prestador.',
  NOTA_NAO_EMITIDA: 'A nota ainda não foi emitida.',
  XML_NAO_ENCONTRADO: 'O XML desta nota não foi encontrado.',
  XML_INTEGRIDADE: 'O XML guardado não passou na conferência de integridade. Contate o suporte.',
  EMISSOR_INDISPONIVEL: 'O serviço de emissão está indisponível. Tente novamente em instantes.',
  RECORRENCIA_INATIVA: 'A recorrência está desativada. Ative-a para gerar a nota.',
  RECORRENCIA_FORA_DO_PERIODO: 'O mês atual está fora do período da recorrência. Ajuste o início ou o fim.',
  DANFSE_INDISPONIVEL: 'O gerador de DANFSe está indisponível. Tente novamente em instantes.',
};

/** Erro de uma chamada à API, com o status e o `codigo` (422) para as telas decidirem a mensagem. */
export class ErroHttp extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly codigo?: string,
  ) {
    super(message);
  }
}

/** Corpo de erro da API (`ErroApiDto`): `message` é texto ou lista (validação). */
function mensagemDoCorpo(corpo: ErroApi | undefined): string | undefined {
  const m = corpo?.message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m)) return m.filter((x) => typeof x === 'string').join(' ');
  return undefined;
}

type Resultado<T> = { data?: T; error?: unknown; response: Response };

/**
 * Espera uma chamada do openapi-fetch e devolve `data`; se falhar, lança ErroHttp com mensagem em português.
 * 400, 404, 409 e 422 usam a mensagem da API (já em português); o resto usa o texto padrão por status.
 */
export async function resolver<T>(chamada: Promise<Resultado<T>>): Promise<T | undefined> {
  const r = await chamada.catch(() => undefined);
  if (!r) throw new ErroHttp(mensagemDeErro(undefined));
  if (r.response.ok) return r.data;
  const { status } = r.response;
  const erro = r.error as ErroApi | undefined;
  const codigo = erro?.codigo;
  const doCorpo = [400, 404, 409, 413, 422].includes(status) ? mensagemDoCorpo(erro) : undefined;
  const mensagem = (codigo && (MENSAGENS_CERTIFICADO[codigo] ?? MENSAGENS_NOTA[codigo])) || doCorpo || mensagemDeErro(status);
  throw new ErroHttp(mensagem, status, codigo);
}
