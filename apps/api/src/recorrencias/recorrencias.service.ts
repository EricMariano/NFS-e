import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { violouReferencia } from '../comum/erro-banco.js';
import { DB, type Db } from '../db/db.module.js';
import { notas, recorrencias } from '../db/schema.js';
import { hojeNoBrasil, normalizarValor } from '../notas/regras.js';
import { PrestadoresService } from '../prestadores/prestadores.service.js';
import { ServicosService } from '../servicos/servicos.service.js';
import { TomadoresService } from '../tomadores/tomadores.service.js';
import type { AtualizarRecorrenciaDto, CriarRecorrenciaDto, GerarAgoraDto, RecorrenciaDto } from './dto.js';
import { descreverErro, GeradorRecorrencias } from './gerador.js';
import { NotasService } from '../notas/notas.service.js';

type Linha = typeof recorrencias.$inferSelect;

const paraDto = (r: Linha): RecorrenciaDto => ({
  id: r.id,
  prestadorId: r.prestadorId,
  tomadorId: r.tomadorId,
  servicoId: r.servicoId,
  valorServico: r.valorServico,
  descricao: r.descricao,
  diaEmissao: r.diaEmissao,
  inicio: r.inicio,
  fim: r.fim,
  ativa: r.ativa,
  ultimaExecucao: r.ultimaExecucao?.toISOString() ?? null,
  ultimoErro: r.ultimoErro,
  criadoEm: r.criadoEm.toISOString(),
  atualizadoEm: r.atualizadoEm.toISOString(),
});

const regra = (codigo: string, message: string) =>
  new UnprocessableEntityException({ statusCode: 422, codigo, message, error: 'Unprocessable Entity' });

/** Toda consulta filtra por `contaId` (ADR 0008); recorrência de outra conta é 404. */
@Injectable()
export class RecorrenciasService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly prestadores: PrestadoresService,
    private readonly servicos: ServicosService,
    private readonly tomadores: TomadoresService,
    private readonly notas: NotasService,
    private readonly gerador: GeradorRecorrencias,
  ) {}

  /** Mesmos vínculos da nota: Serviço do mesmo Prestador, Tomador da conta e diferente do Prestador. */
  private async validarVinculos(contaId: string, prestadorId: string, servicoId: string, tomadorId: string) {
    const prestador = await this.prestadores.obter(contaId, prestadorId);
    const servico = await this.servicos.obter(contaId, servicoId);
    if (servico.prestadorId !== prestador.id) throw regra('SERVICO_DE_OUTRO_PRESTADOR', 'O serviço não pertence ao Prestador da recorrência.');
    const tomador = await this.tomadores.obter(contaId, tomadorId);
    if (tomador.cnpj !== null && tomador.cnpj === prestador.cnpj) throw regra('TOMADOR_IGUAL_AO_PRESTADOR', 'O Tomador não pode ser o próprio Prestador (E0202).');
  }

  private valor(v: string): string {
    const n = normalizarValor(v);
    if (!n) throw new BadRequestException('valorServico deve ser maior que zero, com ponto decimal e no máximo 2 casas (ex.: 1500.00).');
    return n;
  }

  private periodo(inicio: string, fim: string | null | undefined) {
    if (fim && fim < inicio) throw new BadRequestException('fim não pode ser anterior ao início.');
  }

  async criar(contaId: string, dto: CriarRecorrenciaDto): Promise<RecorrenciaDto> {
    const valorServico = this.valor(dto.valorServico);
    this.periodo(dto.inicio, dto.fim);
    await this.validarVinculos(contaId, dto.prestadorId, dto.servicoId, dto.tomadorId);
    const [r] = await this.db
      .insert(recorrencias)
      .values({
        contaId,
        prestadorId: dto.prestadorId,
        tomadorId: dto.tomadorId,
        servicoId: dto.servicoId,
        valorServico,
        descricao: dto.descricao ?? null,
        diaEmissao: dto.diaEmissao,
        inicio: dto.inicio,
        fim: dto.fim ?? null,
        ativa: dto.ativa ?? true,
      })
      .returning();
    return paraDto(r!);
  }

  async listar(contaId: string, prestadorId?: string): Promise<RecorrenciaDto[]> {
    const filtro = prestadorId ? and(eq(recorrencias.contaId, contaId), eq(recorrencias.prestadorId, prestadorId)) : eq(recorrencias.contaId, contaId);
    const linhas = await this.db.select().from(recorrencias).where(filtro).orderBy(asc(recorrencias.criadoEm), asc(recorrencias.id));
    return linhas.map(paraDto);
  }

  private async buscar(contaId: string, id: string): Promise<Linha> {
    const [r] = await this.db.select().from(recorrencias).where(and(eq(recorrencias.id, id), eq(recorrencias.contaId, contaId)));
    if (!r) throw new NotFoundException('Recorrência não encontrada.');
    return r;
  }

  async obter(contaId: string, id: string): Promise<RecorrenciaDto> {
    return paraDto(await this.buscar(contaId, id));
  }

  async atualizar(contaId: string, id: string, dto: AtualizarRecorrenciaDto): Promise<RecorrenciaDto> {
    for (const campo of ['prestadorId', 'tomadorId', 'servicoId', 'valorServico', 'diaEmissao', 'inicio', 'ativa'] as const) {
      if (dto[campo] === null) throw new BadRequestException(`${campo} não pode ser nulo.`);
    }
    const atual = await this.buscar(contaId, id);
    const mudancas = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as AtualizarRecorrenciaDto;
    if (Object.keys(mudancas).length === 0) return paraDto(atual);

    const final = { ...atual, ...mudancas };
    const valorServico = mudancas.valorServico !== undefined ? this.valor(mudancas.valorServico) : atual.valorServico;
    this.periodo(final.inicio, final.fim);
    if (['prestadorId', 'tomadorId', 'servicoId'].some((c) => c in mudancas)) {
      await this.validarVinculos(contaId, final.prestadorId, final.servicoId, final.tomadorId);
    }
    const [r] = await this.db
      .update(recorrencias)
      .set({ ...mudancas, valorServico, atualizadoEm: new Date() })
      .where(and(eq(recorrencias.id, id), eq(recorrencias.contaId, contaId)))
      .returning();
    if (!r) throw new NotFoundException('Recorrência não encontrada.');
    return paraDto(r);
  }

  /** Com notas geradas, 409: o histórico fiscal fica e o usuário desativa a recorrência. */
  async remover(contaId: string, id: string): Promise<void> {
    await this.buscar(contaId, id);
    const dica = 'Desative a recorrência (PATCH com "ativa": false) em vez de apagá-la.';
    const [n] = await this.db.select({ total: sql<number>`count(*)::int` }).from(notas).where(eq(notas.recorrenciaId, id));
    if (n!.total > 0) throw new ConflictException(`Esta recorrência já gerou notas e não pode ser apagada. ${dica}`);
    try {
      await this.db.delete(recorrencias).where(and(eq(recorrencias.id, id), eq(recorrencias.contaId, contaId)));
    } catch (e) {
      // Nota criada entre a contagem e o delete: a FK (restrict) barra.
      if (violouReferencia(e)) throw new ConflictException(`Esta recorrência já gerou notas e não pode ser apagada. ${dica}`);
      throw e;
    }
  }

  /**
   * Gera já a nota do mês corrente, se ainda não houver (para testar). Ignora o dia de emissão, mas exige
   * recorrência ativa e dentro do período. Falhas de validação voltam como erro HTTP e ficam em `ultimo_erro`.
   */
  async gerarAgora(contaId: string, id: string, agora: Date = new Date()): Promise<GerarAgoraDto> {
    const rec = await this.buscar(contaId, id);
    const mes = hojeNoBrasil(agora).slice(0, 7);
    if (!rec.ativa) throw regra('RECORRENCIA_INATIVA', 'A recorrência está desativada.');
    if (mes < rec.inicio || (rec.fim !== null && mes > rec.fim)) {
      throw regra('RECORRENCIA_FORA_DO_PERIODO', `O mês atual (${mes}) está fora do período da recorrência (${rec.inicio} a ${rec.fim ?? 'sem fim'}).`);
    }
    let r;
    try {
      r = await this.gerador.gerarDoMes(rec, agora);
    } catch (e) {
      await this.db.update(recorrencias).set({ ultimaExecucao: agora, ultimoErro: descreverErro(e) }).where(eq(recorrencias.id, id));
      throw e;
    }
    return r.criada ? { criada: true, nota: r.nota } : { criada: false, nota: await this.notas.obter(contaId, r.notaId) };
  }
}
