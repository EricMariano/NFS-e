import { ConflictException, HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';
import { notas, recorrencias } from '../db/schema.js';
import type { NotaDetalheDto } from '../notas/dto.js';
import { NotasService } from '../notas/notas.service.js';
import { hojeNoBrasil } from '../notas/regras.js';

export type LinhaRecorrencia = typeof recorrencias.$inferSelect;

export type ResumoGeracao = { avaliadas: number; geradas: number; jaGeradas: number; falhas: number };

/** Resultado de gerar a nota do mês de uma recorrência: a nota criada ou o id da que já existia. */
export type ResultadoGeracao = { criada: true; nota: NotaDetalheDto } | { criada: false; notaId: string };

/** Texto curto e sem dados sensíveis para `ultimo_erro` (código de regra, se houver, e a mensagem). */
export function descreverErro(e: unknown): string {
  let texto: string;
  if (e instanceof HttpException) {
    const r = e.getResponse() as { codigo?: string; message?: string | string[] } | string;
    const msg = typeof r === 'string' ? r : Array.isArray(r.message) ? r.message.join('; ') : (r.message ?? e.message);
    texto = typeof r === 'object' && r.codigo ? `${r.codigo}: ${msg}` : msg;
  } else {
    texto = e instanceof Error ? e.message : String(e);
  }
  return texto.slice(0, 500);
}

/**
 * Gera as notas das recorrências (F5.1).
 *
 * Competência da nota: usamos a data de hoje (America/Sao_Paulo), não o último dia do mês anterior nem
 * o dia de emissão do mês. A dCompet da DPS não pode ser futura e o dia de emissão já passou quando
 * geramos; "hoje" nunca é futura e fica no mês da recorrência. A unicidade (recorrência, AAAA-MM-01) no
 * banco garante uma nota por mês, mesmo que o agendador rode várias vezes ou em mais de um worker.
 */
@Injectable()
export class GeradorRecorrencias {
  private readonly log = new Logger(GeradorRecorrencias.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly notas: NotasService,
  ) {}

  /**
   * Para cada recorrência ativa cujo mês corrente está em [início, fim] e cujo dia de emissão já chegou,
   * cria a nota do mês se ainda não existir. A falha de uma recorrência (certificado vencido, serviço
   * desconfirmado...) é registrada nela e não interrompe as outras.
   */
  async gerar(data: Date = new Date()): Promise<ResumoGeracao> {
    const hoje = hojeNoBrasil(data);
    const mes = hoje.slice(0, 7);
    const dia = Number(hoje.slice(8, 10));
    const devidas = await this.db
      .select()
      .from(recorrencias)
      .where(and(eq(recorrencias.ativa, true), lte(recorrencias.inicio, mes), or(isNull(recorrencias.fim), gte(recorrencias.fim, mes)), lte(recorrencias.diaEmissao, dia)))
      .orderBy(asc(recorrencias.criadoEm), asc(recorrencias.id));

    const resumo: ResumoGeracao = { avaliadas: devidas.length, geradas: 0, jaGeradas: 0, falhas: 0 };
    for (const rec of devidas) {
      try {
        const r = await this.gerarDoMes(rec, data);
        if (r.criada) resumo.geradas++;
        else resumo.jaGeradas++;
      } catch (e) {
        resumo.falhas++;
        this.log.warn(`Recorrência ${rec.id}: ${e instanceof HttpException ? descreverErro(e) : (e as Error).constructor.name}`);
        await this.registrar(rec.id, data, descreverErro(e));
      }
    }
    this.log.log(`Recorrências: ${resumo.avaliadas} devidas, ${resumo.geradas} geradas, ${resumo.jaGeradas} já geradas, ${resumo.falhas} com falha.`);
    return resumo;
  }

  /**
   * Cria a nota do mês de `data` para a recorrência, se ainda não houver. Não confere dia nem intervalo
   * (quem chama decide) e lança em caso de falha de validação. Sucesso limpa `ultimo_erro`.
   */
  async gerarDoMes(rec: LinhaRecorrencia, data: Date = new Date()): Promise<ResultadoGeracao> {
    const hoje = hojeNoBrasil(data);
    const competenciaRecorrencia = `${hoje.slice(0, 7)}-01`;
    const existente = await this.notaDoMes(rec.id, competenciaRecorrencia);
    if (existente) return { criada: false, notaId: existente };

    let nota: NotaDetalheDto;
    try {
      nota = await this.notas.criar(
        rec.contaId,
        {
          prestadorId: rec.prestadorId,
          tomadorId: rec.tomadorId,
          servicoId: rec.servicoId,
          competencia: hoje,
          valorServico: rec.valorServico,
          descricao: rec.descricao ?? undefined,
        },
        { origem: 'recorrencia', recorrenciaId: rec.id, recorrenciaCompetencia: competenciaRecorrencia },
        data,
      );
    } catch (e) {
      // Corrida com outro worker ou outra chamada: a unicidade (recorrência, mês) barrou, a nota já existe.
      if (e instanceof ConflictException) {
        const criadaPorOutro = await this.notaDoMes(rec.id, competenciaRecorrencia);
        if (criadaPorOutro) return { criada: false, notaId: criadaPorOutro };
      }
      throw e;
    }
    await this.registrar(rec.id, data, null);
    return { criada: true, nota };
  }

  private async notaDoMes(recorrenciaId: string, competenciaRecorrencia: string): Promise<string | null> {
    const [n] = await this.db
      .select({ id: notas.id })
      .from(notas)
      .where(and(eq(notas.recorrenciaId, recorrenciaId), eq(notas.recorrenciaCompetencia, competenciaRecorrencia)));
    return n?.id ?? null;
  }

  /** Grava o resultado da tentativa; falha ao gravar não derruba o lote. */
  private async registrar(id: string, quando: Date, erro: string | null) {
    try {
      await this.db.update(recorrencias).set({ ultimaExecucao: quando, ultimoErro: erro }).where(eq(recorrencias.id, id));
    } catch (e) {
      this.log.error(`Recorrência ${id}: não registrou o resultado: ${(e as Error).constructor.name}`);
    }
  }
}
