import { ArgumentsHost, Catch, HttpException, InternalServerErrorException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { CABECALHO_CORRELACAO, comCorrelacao, normalizarCorrelacao } from './contexto.js';
import { obterLog } from './log.js';

/** Correlação e log de acesso: lê/gera o id, devolve no header, põe no contexto. Só método, rota, status e duração. */
export function middlewareCorrelacao(req: Request, res: Response, next: NextFunction) {
  const id = normalizarCorrelacao(req.headers[CABECALHO_CORRELACAO.toLowerCase()]);
  res.setHeader(CABECALHO_CORRELACAO, id);
  const inicio = process.hrtime.bigint();
  comCorrelacao(id, () => {
    res.on('finish', () => {
      const rota = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.originalUrl.split('?')[0]!.slice(0, 200);
      const status = res.statusCode;
      const duracaoMs = Number((process.hrtime.bigint() - inicio) / 1000n) / 1000;
      comCorrelacao(id, () => obterLog()[status >= 500 ? 'error' : 'info']({ metodo: req.method, rota, status, duracaoMs }, 'requisicao'));
    });
    next();
  });
}

/**
 * Erros não HTTP viram 500 padrão e são logados só com tipo e código: a mensagem de erro do driver do
 * banco cita SQL e parâmetros (senha, documento).
 */
@Catch()
export class FiltroExcecoes extends BaseExceptionFilter {
  override catch(erro: unknown, host: ArgumentsHost) {
    if (erro instanceof HttpException) return super.catch(erro, host);
    const codigo = (erro as { code?: unknown } | null)?.code ?? (erro as { cause?: { code?: unknown } } | null)?.cause?.code;
    obterLog().error({ tipo: erro instanceof Error ? erro.constructor.name : typeof erro, codigo: typeof codigo === 'string' ? codigo.slice(0, 40) : undefined }, 'erro não tratado');
    super.catch(new InternalServerErrorException(), host);
  }
}
