import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';
import { movimentosMensais, notas } from '../db/schema.js';
import { PrestadoresService } from '../prestadores/prestadores.service.js';
import type { MovimentoDto, OrigemReceitaApi, SalvarMovimentoDto, SugestaoReceitaDto } from './dto.js';

type Linha = typeof movimentosMensais.$inferSelect;

const paraDto = (m: Linha): MovimentoDto => ({
  competencia: m.competencia,
  receitaBruta: m.receitaBruta,
  folha: m.folha,
  origemReceita: m.origemReceita as OrigemReceitaApi,
  criadoEm: m.criadoEm.toISOString(),
  atualizadoEm: m.atualizadoEm.toISOString(),
});

/** Primeiro dia do mês seguinte (AAAA-MM -> AAAA-MM-01). */
function inicioDoMesSeguinte(competencia: string): string {
  const [a, m] = competencia.split('-').map(Number) as [number, number];
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`;
}

/**
 * Receita e folha mensais do Prestador (F3.3). Toda consulta filtra por `contaId` (ADR 0008):
 * o Prestador de outra conta é 404 antes de qualquer leitura.
 */
@Injectable()
export class MovimentosService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly prestadores: PrestadoresService,
  ) {}

  async listar(contaId: string, prestadorId: string, de?: string, ate?: string): Promise<MovimentoDto[]> {
    await this.prestadores.obter(contaId, prestadorId);
    const linhas = await this.db
      .select()
      .from(movimentosMensais)
      .where(
        and(
          eq(movimentosMensais.prestadorId, prestadorId),
          eq(movimentosMensais.contaId, contaId),
          de ? gte(movimentosMensais.competencia, de) : undefined,
          ate ? lte(movimentosMensais.competencia, ate) : undefined,
        ),
      )
      .orderBy(asc(movimentosMensais.competencia));
    return linhas.map(paraDto);
  }

  /** Cria ou substitui o lançamento da competência. */
  async salvar(contaId: string, prestadorId: string, competencia: string, dto: SalvarMovimentoDto): Promise<MovimentoDto> {
    await this.prestadores.obter(contaId, prestadorId);
    const valores = { receitaBruta: dto.receitaBruta, folha: dto.folha, origemReceita: dto.origemReceita ?? 'manual' };
    const [m] = await this.db
      .insert(movimentosMensais)
      .values({ contaId, prestadorId, competencia, ...valores })
      .onConflictDoUpdate({
        target: [movimentosMensais.prestadorId, movimentosMensais.competencia],
        set: { ...valores, atualizadoEm: new Date() },
      })
      .returning();
    return paraDto(m!);
  }

  async remover(contaId: string, prestadorId: string, competencia: string): Promise<void> {
    await this.prestadores.obter(contaId, prestadorId);
    const r = await this.db
      .delete(movimentosMensais)
      .where(and(eq(movimentosMensais.prestadorId, prestadorId), eq(movimentosMensais.contaId, contaId), eq(movimentosMensais.competencia, competencia)))
      .returning({ id: movimentosMensais.id });
    if (r.length === 0) throw new NotFoundException('Não há lançamento nesta competência.');
  }

  /**
   * Soma das NFS-e `emitida` do Prestador no mês pela data de emissão (a receita é auferida na emissão do
   * documento fiscal a partir de 2027; pesquisa, seção 6). Mês em fuso de Brasília. Só sugere: nada é gravado.
   */
  async sugerirReceita(contaId: string, prestadorId: string, competencia: string): Promise<SugestaoReceitaDto> {
    await this.prestadores.obter(contaId, prestadorId);
    const emissao = sql`coalesce(${notas.emitidaEm}, ${notas.dhEmi})`;
    const inicio = sql`((${`${competencia}-01`}::date)::timestamp at time zone 'America/Sao_Paulo')`;
    const fim = sql`((${inicioDoMesSeguinte(competencia)}::date)::timestamp at time zone 'America/Sao_Paulo')`;
    const [r] = await this.db
      .select({ soma: sql<string>`coalesce(sum(${notas.valorServico}), 0)::numeric(17,2)::text`, quantidade: sql<number>`count(*)::int` })
      .from(notas)
      .where(and(eq(notas.contaId, contaId), eq(notas.prestadorId, prestadorId), eq(notas.status, 'emitida'), sql`${emissao} >= ${inicio}`, sql`${emissao} < ${fim}`));
    return { competencia, receitaSugerida: r!.soma, quantidadeNotas: r!.quantidade };
  }
}
