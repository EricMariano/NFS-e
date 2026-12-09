import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';
import { contas, sessoes, tentativasLogin, usuarios } from '../db/schema.js';
import type { SessaoAtual } from './sessao.js';

const UM_DIA = 24 * 60 * 60 * 1000;
export const VALIDADE_SESSAO_MS = 7 * UM_DIA; // deslizante
export const LIMITE_ABSOLUTO_SESSAO_MS = 30 * UM_DIA; // nunca renova além disso
export const INTERVALO_RENOVACAO_MS = 60 * 60 * 1000; // renova no máximo 1x por hora
export const MAX_FALHAS_LOGIN = 5;
export const JANELA_FALHAS_MS = 15 * 60 * 1000;

// Parâmetros argon2id recomendados pela OWASP (19 MiB, 2 iterações, 1 thread).
const PARAMS_ARGON2 = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export type ResumoSessao = {
  usuario: { id: string; email: string };
  conta: { id: string; nome: string };
};
export type SessaoEmitida = ResumoSessao & { token: string; expiraEm: Date };
export type SessaoResolvida = SessaoAtual & { renovadaAte?: Date };

export function normalizarEmail(email: string) {
  return email.trim().toLowerCase();
}

// Drizzle embrulha o erro do pg em `cause`.
function violouUnicidade(e: unknown): boolean {
  const codigo = (x: unknown) => (x as { code?: string } | undefined)?.code;
  return codigo(e) === '23505' || codigo((e as { cause?: unknown })?.cause) === '23505';
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

@Injectable()
export class AuthService {
  // Hash de uma senha qualquer, para gastar o mesmo tempo quando o e-mail não existe.
  private hashFalso?: Promise<string>;

  constructor(@Inject(DB) private readonly db: Db) {}

  async cadastrar(nomeConta: string, email: string, senha: string): Promise<SessaoEmitida> {
    const emailNorm = normalizarEmail(email);
    const senhaHash = await hash(senha, PARAMS_ARGON2);
    try {
      return await this.db.transaction(async (tx) => {
        const [conta] = await tx.insert(contas).values({ nome: nomeConta }).returning();
        const [usuario] = await tx
          .insert(usuarios)
          .values({ contaId: conta!.id, email: emailNorm, senhaHash })
          .returning();
        const sessao = await this.criarSessao(tx, usuario!.id, conta!.id);
        return { usuario: { id: usuario!.id, email: usuario!.email }, conta: { id: conta!.id, nome: conta!.nome }, ...sessao };
      });
    } catch (e) {
      if (violouUnicidade(e)) throw new ConflictException('E-mail já cadastrado.');
      throw e;
    }
  }

  async login(email: string, senha: string, ip: string): Promise<SessaoEmitida> {
    const emailNorm = normalizarEmail(email);
    const chave = sha256(`${emailNorm}|${ip}`);
    await this.verificarLimite(chave);

    const [linha] = await this.db
      .select({ usuario: usuarios, conta: contas })
      .from(usuarios)
      .innerJoin(contas, eq(contas.id, usuarios.contaId))
      .where(eq(usuarios.email, emailNorm));

    const hashConferido = linha?.usuario.senhaHash ?? (await this.obterHashFalso());
    const ok = await verify(hashConferido, senha).catch(() => false);
    if (!linha || !ok) {
      await this.db.insert(tentativasLogin).values({ chave });
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    await this.db.delete(tentativasLogin).where(eq(tentativasLogin.chave, chave));
    const sessao = await this.criarSessao(this.db, linha.usuario.id, linha.conta.id);
    return {
      usuario: { id: linha.usuario.id, email: linha.usuario.email },
      conta: { id: linha.conta.id, nome: linha.conta.nome },
      ...sessao,
    };
  }

  /** Resolve o token do cookie; renova a expiração (deslizante) quando já passou o intervalo. */
  async resolver(token: string | undefined): Promise<SessaoResolvida | null> {
    if (!token) return null;
    const agora = new Date();
    const idHash = sha256(token);
    const [s] = await this.db
      .select()
      .from(sessoes)
      .where(and(eq(sessoes.idHash, idHash), gt(sessoes.expiraEm, agora)));
    if (!s) return null;

    const resolvida: SessaoResolvida = { usuarioId: s.usuarioId, contaId: s.contaId };
    if (agora.getTime() - s.ultimoUsoEm.getTime() >= INTERVALO_RENOVACAO_MS) {
      const expiraEm = new Date(
        Math.min(agora.getTime() + VALIDADE_SESSAO_MS, s.criadaEm.getTime() + LIMITE_ABSOLUTO_SESSAO_MS),
      );
      await this.db.update(sessoes).set({ ultimoUsoEm: agora, expiraEm }).where(eq(sessoes.idHash, idHash));
      resolvida.renovadaAte = expiraEm;
    }
    return resolvida;
  }

  async encerrar(token: string | undefined) {
    if (!token) return;
    await this.db.delete(sessoes).where(eq(sessoes.idHash, sha256(token)));
  }

  async resumo(sessao: SessaoAtual): Promise<ResumoSessao> {
    const [linha] = await this.db
      .select({ usuario: usuarios, conta: contas })
      .from(usuarios)
      .innerJoin(contas, eq(contas.id, usuarios.contaId))
      .where(and(eq(usuarios.id, sessao.usuarioId), eq(usuarios.contaId, sessao.contaId)));
    if (!linha) throw new UnauthorizedException('Sessão inválida.');
    return {
      usuario: { id: linha.usuario.id, email: linha.usuario.email },
      conta: { id: linha.conta.id, nome: linha.conta.nome },
    };
  }

  /** Remove sessões expiradas e tentativas antigas. Chamada oportunista a cada login. */
  private async limpar(db: Pick<Db, 'delete'>) {
    const agora = new Date();
    await db.delete(sessoes).where(lt(sessoes.expiraEm, agora));
    await db.delete(tentativasLogin).where(lt(tentativasLogin.em, new Date(agora.getTime() - JANELA_FALHAS_MS)));
  }

  private async criarSessao(db: Pick<Db, 'insert' | 'delete'>, usuarioId: string, contaId: string) {
    const token = randomBytes(32).toString('base64url');
    const expiraEm = new Date(Date.now() + VALIDADE_SESSAO_MS);
    await db.insert(sessoes).values({ idHash: sha256(token), usuarioId, contaId, expiraEm });
    await this.limpar(db);
    return { token, expiraEm };
  }

  private async verificarLimite(chave: string) {
    const desde = new Date(Date.now() - JANELA_FALHAS_MS);
    const [r] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(tentativasLogin)
      .where(and(eq(tentativasLogin.chave, chave), gt(tentativasLogin.em, desde)));
    if ((r?.n ?? 0) >= MAX_FALHAS_LOGIN) {
      throw new HttpException('Muitas tentativas. Tente novamente em alguns minutos.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private obterHashFalso() {
    this.hashFalso ??= hash(randomBytes(16).toString('hex'), PARAMS_ARGON2);
    return this.hashFalso;
  }
}
