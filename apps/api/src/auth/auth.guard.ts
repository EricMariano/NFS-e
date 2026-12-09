import { type CanActivate, type ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AuthService } from './auth.service.js';
import { gravarCookieSessao, NOME_COOKIE_SESSAO } from './cookie.js';
import { ROTA_PUBLICA } from './publico.decorator.js';
import type { RequisicaoAutenticada } from './sessao.js';

/** Guard global: exige sessão válida, salvo em rotas marcadas com `@Publico()`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const publica = this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, [ctx.getHandler(), ctx.getClass()]);
    if (publica) return true;

    const http = ctx.switchToHttp();
    const req = http.getRequest<RequisicaoAutenticada>();
    const token = (req.cookies as Record<string, string> | undefined)?.[NOME_COOKIE_SESSAO];
    const sessao = await this.auth.resolver(token);
    if (!sessao) throw new UnauthorizedException('Sessão ausente ou expirada.');

    if (sessao.renovadaAte && token) gravarCookieSessao(http.getResponse<Response>(), token, sessao.renovadaAte);
    req.sessao = { usuarioId: sessao.usuarioId, contaId: sessao.contaId };
    return true;
  }
}
