import type { CookieOptions, Response } from 'express';

export const NOME_COOKIE_SESSAO = 'nfse_sessao';

/** `Secure` por padrão fora de dev; `COOKIE_SECURE=false` para rodar em http local. */
export function cookieSeguro(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.COOKIE_SECURE !== undefined) return env.COOKIE_SECURE !== 'false';
  return env.NODE_ENV === 'production';
}

export function gravarCookieSessao(res: Response, token: string, expiraEm: Date) {
  const opcoes: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSeguro(),
    path: '/',
    expires: expiraEm,
  };
  res.cookie(NOME_COOKIE_SESSAO, token, opcoes);
}

export function limparCookieSessao(res: Response) {
  res.clearCookie(NOME_COOKIE_SESSAO, { httpOnly: true, sameSite: 'lax', secure: cookieSeguro(), path: '/' });
}
