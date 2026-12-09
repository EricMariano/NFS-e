import { createParamDecorator, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export type SessaoAtual = { usuarioId: string; contaId: string };
export type RequisicaoAutenticada = Request & { sessao?: SessaoAtual };

function sessaoDe(ctx: ExecutionContext): SessaoAtual {
  const sessao = ctx.switchToHttp().getRequest<RequisicaoAutenticada>().sessao;
  if (!sessao) throw new UnauthorizedException('Sessão ausente ou expirada.');
  return sessao;
}

/** Id da conta da sessão. Todo módulo de negócio filtra suas consultas por ele (ADR 0008). */
export const ContaId = createParamDecorator((_: unknown, ctx: ExecutionContext) => sessaoDe(ctx).contaId);

/** Sessão completa (usuário e conta). */
export const Sessao = createParamDecorator((_: unknown, ctx: ExecutionContext) => sessaoDe(ctx));
