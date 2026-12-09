import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ErroApiDto } from '../comum/erro.dto.js';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { gravarCookieSessao, limparCookieSessao, NOME_COOKIE_SESSAO } from './cookie.js';
import { CadastroDto, LoginDto, ResumoSessaoDto } from './dto.js';
import { Publico } from './publico.decorator.js';
import { Sessao, type SessaoAtual } from './sessao.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @ApiOperation({ summary: 'Cria a conta e o primeiro usuário e abre a sessão (cookie).' })
  @ApiCreatedResponse({ type: ResumoSessaoDto, description: 'Define o cookie de sessão.' })
  @ApiConflictResponse({ type: ErroApiDto, description: 'E-mail já cadastrado.' })
  @Publico()
  @Post('cadastro')
  async cadastro(@Body() dto: CadastroDto, @Res({ passthrough: true }) res: Response) {
    const { token, expiraEm, ...resumo } = await this.auth.cadastrar(dto.nomeConta, dto.email, dto.senha);
    gravarCookieSessao(res, token, expiraEm);
    return resumo;
  }

  @ApiOperation({ summary: 'Abre a sessão (cookie) com e-mail e senha.' })
  @ApiOkResponse({ type: ResumoSessaoDto, description: 'Define o cookie de sessão.' })
  @ApiUnauthorizedResponse({ description: 'E-mail ou senha inválidos.' })
  @ApiResponse({ status: 429, description: 'Tentativas demais para este e-mail e IP.' })
  @Publico()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, expiraEm, ...resumo } = await this.auth.login(dto.email, dto.senha, req.ip ?? 'desconhecido');
    // Rotação: a sessão anterior deste navegador (se houver) deixa de valer.
    await this.auth.encerrar((req.cookies as Record<string, string> | undefined)?.[NOME_COOKIE_SESSAO]);
    gravarCookieSessao(res, token, expiraEm);
    return resumo;
  }

  /** Idempotente: sem sessão também responde 204. */
  @ApiOperation({ summary: 'Encerra a sessão e limpa o cookie.' })
  @ApiNoContentResponse()
  @Publico()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.encerrar((req.cookies as Record<string, string> | undefined)?.[NOME_COOKIE_SESSAO]);
    limparCookieSessao(res);
  }

  @ApiOperation({ summary: 'Usuário e conta da sessão atual.' })
  @ApiCookieAuth('sessao')
  @ApiOkResponse({ type: ResumoSessaoDto })
  @ApiUnauthorizedResponse({ description: 'Sem sessão válida.' })
  @Get('eu')
  eu(@Sessao() sessao: SessaoAtual) {
    return this.auth.resumo(sessao);
  }
}
