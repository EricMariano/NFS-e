import { ForbiddenException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Origens da SPA aceitas: `ORIGENS_PERMITIDAS` (lista separada por vírgula) ou `WEB_ORIGIN`. */
export function origensPermitidas(env: NodeJS.ProcessEnv = process.env): string[] {
  const bruto = env.ORIGENS_PERMITIDAS?.trim() || env.WEB_ORIGIN?.trim() || 'http://localhost:5173';
  return bruto
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function origemDe(valor: string): string | null {
  try {
    const u = new URL(valor);
    return u.origin === 'null' ? null : u.origin;
  } catch {
    return null;
  }
}

/**
 * Defesa CSRF além do SameSite=Lax: em métodos que alteram estado, o `Origin` (ou, sem ele, o
 * `Referer`) precisa estar na lista de origens permitidas. Navegadores sempre enviam `Origin`
 * em POST/PUT/PATCH/DELETE entre origens; clientes sem navegador (testes, scripts) não o enviam
 * e não carregam o cookie de outro site, então passam.
 */
export function criarMiddlewareCsrf(permitidas: string[] = origensPermitidas()) {
  const aceitas = new Set(permitidas.map((o) => origemDe(o) ?? o));
  return (req: Request, _res: Response, next: NextFunction) => {
    if (METODOS_SEGUROS.has(req.method)) return next();
    const origin = req.headers.origin;
    const referer = req.headers.referer;
    let origem: string | null | undefined;
    if (typeof origin === 'string') origem = origemDe(origin);
    else if (typeof referer === 'string') origem = origemDe(referer);
    else return next();
    if (!origem || !aceitas.has(origem)) {
      return next(new ForbiddenException('Origem não permitida.'));
    }
    next();
  };
}
