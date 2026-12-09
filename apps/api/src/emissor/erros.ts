import { BadGatewayException, HttpException, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { ErroEmissor } from './emissor.client.js';

/** Mensagens em português para os códigos 422 fixos do emissor (ADR 0009). */
export const MENSAGENS_CERTIFICADO: Record<string, string> = {
  ARQUIVO_OU_SENHA_INVALIDO: 'O arquivo não é um certificado A1 (.pfx/.p12) válido ou a senha está incorreta.',
  SEM_CHAVE_PRIVADA: 'O arquivo não contém a chave privada do certificado.',
  CNPJ_NAO_ENCONTRADO: 'Não foi possível identificar o CNPJ no certificado.',
  CNPJ_DIVERGENTE: 'O CNPJ do certificado é diferente do CNPJ do Prestador.',
  CNPJ_ESPERADO_INVALIDO: 'O CNPJ do Prestador é inválido.',
  VENCIDO: 'O certificado está vencido.',
  AINDA_NAO_VALIDO: 'O certificado ainda não está válido.',
};

/** Traduz a falha do emissor em resposta HTTP sem repassar nada além do código fixo. */
export function traduzirErroEmissor(e: unknown): HttpException {
  if (!(e instanceof ErroEmissor)) return e as HttpException;
  if (e.status === 422 && e.codigo && e.codigo in MENSAGENS_CERTIFICADO) {
    return new UnprocessableEntityException({ statusCode: 422, codigo: e.codigo, message: MENSAGENS_CERTIFICADO[e.codigo], error: 'Unprocessable Entity' });
  }
  if (e.status === 413) return new PayloadTooLargeException('O arquivo do certificado é grande demais (máximo 256 KB).');
  return new BadGatewayException('Serviço de certificados indisponível. Tente novamente em instantes.');
}
