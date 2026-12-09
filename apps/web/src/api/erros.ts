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
