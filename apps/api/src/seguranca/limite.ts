import { HttpException, HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export type RegraLimite = { max: number; janelaMs: number };

/** Limite em memória por IP (uma instância da API; com várias, cada uma conta à parte). */
export function criarLimitador(regra: RegraLimite, agora: () => number = Date.now) {
  const contagens = new Map<string, { n: number; ate: number }>();
  let ultimaLimpeza = agora();
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST') return next();
    const t = agora();
    if (t - ultimaLimpeza > regra.janelaMs) {
      for (const [k, v] of contagens) if (v.ate <= t) contagens.delete(k);
      ultimaLimpeza = t;
    }
    const chave = req.ip ?? 'desconhecido';
    let c = contagens.get(chave);
    if (!c || c.ate <= t) {
      c = { n: 0, ate: t + regra.janelaMs };
      contagens.set(chave, c);
    }
    c.n += 1;
    if (c.n > regra.max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((c.ate - t) / 1000))));
      return next(new HttpException('Muitas requisições. Tente novamente em alguns minutos.', HttpStatus.TOO_MANY_REQUESTS));
    }
    next();
  };
}

export type LimitesApi = { login: RegraLimite; cadastro: RegraLimite; certificado: RegraLimite };

const num = (v: string | undefined, padrao: number) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : padrao);

export function limitesPadrao(env: NodeJS.ProcessEnv = process.env): LimitesApi {
  return {
    login: { max: num(env.RATE_LIMIT_LOGIN_MAX, 20), janelaMs: 60_000 },
    cadastro: { max: num(env.RATE_LIMIT_CADASTRO_MAX, 10), janelaMs: 60 * 60_000 },
    certificado: { max: num(env.RATE_LIMIT_CERTIFICADO_MAX, 10), janelaMs: 60_000 },
  };
}

/** Monta os limitadores nas rotas sensíveis. Chamar depois de configurar `trust proxy`. */
export function aplicarLimites(use: (caminho: string, ...h: any[]) => void, limites: LimitesApi) {
  use('/auth/login', criarLimitador(limites.login));
  use('/auth/cadastro', criarLimitador(limites.cadastro));
  use('/prestadores/:id/certificado', criarLimitador(limites.certificado));
}
