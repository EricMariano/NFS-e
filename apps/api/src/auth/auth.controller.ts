import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { gravarCookieSessao, limparCookieSessao, NOME_COOKIE_SESSAO } from './cookie.js';
import { CadastroDto, LoginDto } from './dto.js';
import { Publico } from './publico.decorator.js';
import { Sessao, type SessaoAtual } from './sessao.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publico()
  @Post('cadastro')
  async cadastro(@Body() dto: CadastroDto, @Res({ passthrough: true }) res: Response) {
    const { token, expiraEm, ...resumo } = await this.auth.cadastrar(dto.nomeConta, dto.email, dto.senha);
    gravarCookieSessao(res, token, expiraEm);
    return resumo;
  }

  @Publico()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, expiraEm, ...resumo } = await this.auth.login(dto.email, dto.senha, req.ip ?? 'desconhecido');
    gravarCookieSessao(res, token, expiraEm);
    return resumo;
  }

  /** Idempotente: sem sessão também responde 204. */
  @Publico()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.encerrar((req.cookies as Record<string, string> | undefined)?.[NOME_COOKIE_SESSAO]);
    limparCookieSessao(res);
  }

  @Get('eu')
  eu(@Sessao() sessao: SessaoAtual) {
    return this.auth.resumo(sessao);
  }
}
