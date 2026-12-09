import { HttpException, Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lte } from 'drizzle-orm';
import { Decimal } from 'decimal.js';
import type { AliquotasEfetivas } from '../calculadoras/calculadora-simples.types.js';
import { DB, type Db } from '../db/db.module.js';
import { conferenciasDas, movimentosMensais } from '../db/schema.js';
import { PrestadoresService } from '../prestadores/prestadores.service.js';
import { calcularAliquotaEfetiva, descreverMemoria, ErroAliquotaEfetiva, type ResultadoAliquotaEfetiva } from './aliquota-efetiva.js';
import type { AliquotaEfetivaDto, ConferenciaDasDto, ResultadoConferenciaDto, SalvarConferenciaDasDto, StatusConferencia } from './dto.js';

/** |calculada − informada| até este valor (em pontos percentuais) confere. */
export const TOLERANCIA_CONFERENCIA_PP = new Decimal('0.01');
const CASAS_EXTRATO = 4;

type LinhaConferencia = typeof conferenciasDas.$inferSelect;

const paraConferenciaDto = (c: LinhaConferencia): ConferenciaDasDto => ({
  competencia: c.competencia,
  aliquotaInformada: c.aliquotaInformada,
  valorDas: c.valorDas,
  atualizadoEm: c.atualizadoEm.toISOString(),
});

const mesAnterior = (competencia: string, meses: number): string => {
  const [a, m] = competencia.split('-').map(Number) as [number, number];
  const indice = a * 12 + (m - 1) - meses;
  return `${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}`;
};

/** Erro do módulo puro vira 422 com o `codigo` (FORA_DO_ESCOPO, ACIMA_DO_LIMITE_EPP, ENTRADA_INVALIDA). */
export const para422 = (e: ErroAliquotaEfetiva) =>
  new HttpException({ statusCode: 422, codigo: e.codigo, message: e.message, error: 'Unprocessable Entity' }, 422);

export type CalculoDoPrestador = ResultadoAliquotaEfetiva & { avisos: string[] };

/**
 * Alíquota efetiva de um Prestador numa competência (ADR 0001): monta a entrada do módulo puro a partir
 * dos movimentos mensais e das datas do cadastro. É o ponto de entrada para outros módulos (F4.3, F6.2).
 */
@Injectable()
export class AliquotaEfetivaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly prestadores: PrestadoresService,
  ) {}

  /**
   * Cálculo completo (resultado do módulo puro e avisos). `cAtivSN` opcional sobrescreve a atividade padrão do Prestador (serviço com atividade própria). Prestador de outra conta é 404; regra de
   * negócio do cálculo é 422 com `codigo`.
   */
  async calcular(contaId: string, prestadorId: string, competencia: string, cAtivSN?: string): Promise<CalculoDoPrestador> {
    const prestador = await this.prestadores.obter(contaId, prestadorId);
    // A janela mais longa vai de 13 meses antes até a competência.
    const linhas = await this.db
      .select()
      .from(movimentosMensais)
      .where(
        and(
          eq(movimentosMensais.prestadorId, prestadorId),
          eq(movimentosMensais.contaId, contaId),
          gte(movimentosMensais.competencia, mesAnterior(competencia, 13)),
          lte(movimentosMensais.competencia, competencia),
        ),
      );
    const receitaMensal: Record<string, string> = {};
    const folhaMensal: Record<string, string> = {};
    for (const l of linhas) {
      receitaMensal[l.competencia] = l.receitaBruta;
      folhaMensal[l.competencia] = l.folha;
    }

    let resultado: ResultadoAliquotaEfetiva;
    try {
      resultado = calcularAliquotaEfetiva({
        competencia,
        receitaMensal,
        folhaMensal,
        dataInicioAtividade: prestador.dataInicioAtividade ?? undefined,
        cAtivSN: cAtivSN ?? (prestador.atividadeSnPadrao === null ? undefined : String(prestador.atividadeSnPadrao).padStart(2, '0')),
      });
    } catch (e) {
      if (e instanceof ErroAliquotaEfetiva) throw para422(e);
      throw e;
    }

    const avisos = [...resultado.memoria.avisos];
    if (resultado.memoria.mesesSemLancamento.length > 0) {
      avisos.push(`Há ${resultado.memoria.mesesSemLancamento.length} mês(es) da janela sem lançamento de receita, tratados como zero: ${resultado.memoria.mesesSemLancamento.join(', ')}.`);
    }
    if (!prestador.dataInicioAtividade) {
      avisos.push('Sem a data de início de atividade no cadastro do Prestador, o cálculo supõe uma empresa com mais de 13 meses de atividade.');
    }
    if (prestador.dataOpcaoSimples && competencia < prestador.dataOpcaoSimples.slice(0, 7)) {
      avisos.push('A competência é anterior à data de opção pelo Simples informada no cadastro do Prestador.');
    }
    if (!resultado.aliquotasEfetivas) {
      avisos.push('Em 2026 o Simples ainda não recolhe CBS e IBS: não há alíquotas para a calculadora. O resultado serve para conferir com o extrato do DAS.');
    }
    return { ...resultado, avisos };
  }

  /** Atalho para os módulos de emissão e simulação: as `aliquotasEfetivas` da competência (ausentes em 2026). */
  async obterAliquotasEfetivas(contaId: string, prestadorId: string, competencia: string): Promise<AliquotasEfetivas | undefined> {
    return (await this.calcular(contaId, prestadorId, competencia)).aliquotasEfetivas;
  }

  /** Resposta da API: cálculo, memória legível e conferência com o extrato do DAS. */
  async detalhar(contaId: string, prestadorId: string, competencia: string): Promise<AliquotaEfetivaDto> {
    const calculo = await this.calcular(contaId, prestadorId, competencia);
    const prestador = await this.prestadores.obter(contaId, prestadorId);
    const [c] = await this.db
      .select()
      .from(conferenciasDas)
      .where(and(eq(conferenciasDas.prestadorId, prestadorId), eq(conferenciasDas.contaId, contaId), eq(conferenciasDas.competencia, competencia)));

    const conferencia = c ? this.conferir(calculo, prestador.anexoPadrao, paraConferenciaDto(c)) : null;
    return {
      competencia,
      aliquotasEfetivas: calculo.aliquotasEfetivas as AliquotaEfetivaDto['aliquotasEfetivas'],
      memoria: calculo.memoria as AliquotaEfetivaDto['memoria'],
      memoriaLegivel: descreverMemoria(calculo.memoria),
      mesesSemLancamento: calculo.memoria.mesesSemLancamento,
      avisos: calculo.avisos,
      conferencia,
      statusConferencia: conferencia?.status ?? 'sem_conferencia',
    };
  }

  /** Grava (ou substitui) o que o usuário leu no extrato do DAS. Prestador de outra conta é 404. */
  async salvarConferencia(contaId: string, prestadorId: string, competencia: string, dto: SalvarConferenciaDasDto): Promise<ConferenciaDasDto> {
    await this.prestadores.obter(contaId, prestadorId);
    const valores = { aliquotaInformada: dto.aliquotaInformada, valorDas: dto.valorDas ?? null };
    const [c] = await this.db
      .insert(conferenciasDas)
      .values({ contaId, prestadorId, competencia, ...valores })
      .onConflictDoUpdate({
        target: [conferenciasDas.prestadorId, conferenciasDas.competencia],
        set: { ...valores, atualizadoEm: new Date() },
      })
      .returning();
    return paraConferenciaDto(c!);
  }

  /**
   * Compara a alíquota efetiva calculada (do anexo aplicado) com a do extrato. Só apresentação: a diferença
   * não volta ao cálculo. A calculada é mostrada com 4 casas, como o extrato.
   */
  private conferir(calculo: CalculoDoPrestador, anexoPadrao: string, informada: ConferenciaDasDto): ResultadoConferenciaDto {
    const anexo = calculo.memoria.anexoAplicado ?? anexoPadrao;
    const calculada = new Decimal(calculo.memoria.anexos[anexo as 'I']?.aliquotaEfetiva ?? '0');
    const diferenca = calculada.minus(informada.aliquotaInformada);
    const status: StatusConferencia = diferenca.abs().lte(TOLERANCIA_CONFERENCIA_PP) ? 'confere' : 'diverge';
    return {
      ...informada,
      anexoConferido: anexo,
      aliquotaCalculada: calculada.toFixed(CASAS_EXTRATO, Decimal.ROUND_HALF_EVEN),
      diferenca: diferenca.toFixed(CASAS_EXTRATO, Decimal.ROUND_HALF_EVEN),
      status,
    };
  }
}
