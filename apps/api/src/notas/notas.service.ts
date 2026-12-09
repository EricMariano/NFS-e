import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { and, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';
import { notas, outbox, seriesDps } from '../db/schema.js';
import { PrestadoresService } from '../prestadores/prestadores.service.js';
import { ServicosService } from '../servicos/servicos.service.js';
import { TomadoresService } from '../tomadores/tomadores.service.js';
import type { CriarNotaDto, FotografiaNotaDto, ListarNotasQuery, NotaDetalheDto, NotaDto, NotaListaDto, OrigemNota, PaginaNotasDto, PreviaIbsCbsDto, StatusNota } from './dto.js';
import { CANAL_OUTBOX } from '../fila/config.js';
import { montarIdDps } from './id-dps.js';
import { PreviaIbsCbsService } from './previa-ibs-cbs.service.js';
import { dataValida, hojeNoBrasil, normalizarValor } from './regras.js';

type Linha = typeof notas.$inferSelect;

/** Tipo do evento do outbox que o publicador do worker (F4.2) transforma em job de emissão. */
import { idCorrelacaoAtual } from '../log/contexto.js';
export const OUTBOX_EMITIR_NFSE = 'emitir_nfse';

const paraDto = (n: Linha): NotaDto => ({
  id: n.id,
  prestadorId: n.prestadorId,
  tomadorId: n.tomadorId,
  servicoId: n.servicoId,
  competencia: n.competencia,
  valorServico: n.valorServico,
  descricao: n.descricao,
  dhEmi: n.dhEmi.toISOString(),
  serie: n.serie,
  numero: n.numero,
  idDps: n.idDps,
  status: n.status as StatusNota,
  origem: n.origem as OrigemNota,
  recorrenciaId: n.recorrenciaId,
  recorrenciaCompetencia: n.recorrenciaCompetencia,
  chaveAcesso: n.chaveAcesso,
  numeroNfse: n.numeroNfse,
  chaveObjeto: n.chaveObjeto,
  sha256: n.sha256,
  errosSefin: n.errosSefin as NotaDto['errosSefin'],
  ibsCbsOficial: n.ibsCbsOficial as NotaDto['ibsCbsOficial'],
  ibsCbsPrevia: n.ibsCbsPrevia as NotaDto['ibsCbsPrevia'],
  criadoEm: n.criadoEm.toISOString(),
  atualizadoEm: n.atualizadoEm.toISOString(),
  emitidaEm: n.emitidaEm?.toISOString() ?? null,
});

const violouUnicidade = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string } | undefined)?.code === '23505');

const regra = (codigo: string, message: string) =>
  new UnprocessableEntityException({ statusCode: 422, codigo, message, error: 'Unprocessable Entity' });

/** Origem da nota: a recorrência (F5) informa a sua; o `POST /notas` é sempre manual. */
export type OrigemCriacao = { origem: 'manual' } | { origem: 'recorrencia'; recorrenciaId: string; recorrenciaCompetencia: string };

/** Toda consulta filtra por `contaId` (ADR 0008); nota de outra conta é 404. */
@Injectable()
export class NotasService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly prestadores: PrestadoresService,
    private readonly servicos: ServicosService,
    private readonly tomadores: TomadoresService,
    private readonly previaIbsCbs: PreviaIbsCbsService,
  ) {}

  /** Validação comum a `criar` e `previa`: valor, competência, certificado, Serviço confirmado e Tomador. */
  private async validar(contaId: string, dto: CriarNotaDto, agora: Date) {
    const valor = normalizarValor(dto.valorServico);
    if (!valor) throw new BadRequestException('valorServico deve ser maior que zero, com ponto decimal e no máximo 2 casas (ex.: 1500.00).');
    if (!dataValida(dto.competencia)) throw new BadRequestException('competencia não é uma data válida (AAAA-MM-DD).');
    if (dto.competencia > hojeNoBrasil(agora)) throw regra('COMPETENCIA_FUTURA', 'A competência não pode ser posterior à data de emissão.');

    const prestador = await this.prestadores.obter(contaId, dto.prestadorId);
    if (!prestador.certificadoId || !prestador.certificadoValidoAte) {
      throw regra('PRESTADOR_SEM_CERTIFICADO', 'O Prestador não tem certificado A1 cadastrado.');
    }
    if (new Date(prestador.certificadoValidoAte) <= agora) throw regra('CERTIFICADO_VENCIDO', 'O certificado A1 do Prestador está vencido.');
    const servico = await this.servicos.garantirServicoConfirmado(contaId, dto.servicoId, prestador.id);
    const tomador = await this.tomadores.obter(contaId, dto.tomadorId);
    // E0202: o CNPJ do Tomador não pode ser o do Prestador.
    if (tomador.cnpj !== null && tomador.cnpj === prestador.cnpj) {
      throw regra('TOMADOR_IGUAL_AO_PRESTADOR', 'O Tomador não pode ser o próprio Prestador (E0202).');
    }
    return { valor, prestador, servico, tomador };
  }

  /**
   * Prévia de IBS/CBS: valida como `criar`, mas não grava nada nem reserva número. Informativa: em 2026
   * (ou se a calculadora falhar) devolve `disponivel: false` com o motivo.
   */
  async previa(contaId: string, dto: CriarNotaDto, agora: Date = new Date()): Promise<PreviaIbsCbsDto> {
    const { valor, prestador, servico } = await this.validar(contaId, dto, agora);
    return this.previaIbsCbs.calcular({ contaId, prestador, servico, competencia: dto.competencia, valorServico: valor });
  }

  /**
   * Valida, reserva o número da DPS e grava nota (`enfileirada`) e outbox numa única
   * transação: se qualquer passo falhar, nada fica (nem o número consumido).
   */
  async criar(contaId: string, dto: CriarNotaDto, origem: OrigemCriacao = { origem: 'manual' }, agora: Date = new Date()): Promise<NotaDetalheDto> {
    const { valor, prestador, servico, tomador } = await this.validar(contaId, dto, agora);
    const fotografia: FotografiaNotaDto = { prestador, tomador, servico };
    const serie = prestador.serieDps;

    const criada = await this.gravar(async () => this.db.transaction(async (tx) => {
      // Numeração por CNPJ + série, global (a Sefin identifica a DPS assim). Incremento atômico: o upsert trava a linha até o commit, serializando quem concorre;
      // o rollback desfaz o incremento (sem buracos).
      const r = await tx.execute<{ numero: string }>(sql`
        insert into ${seriesDps} (cnpj, serie, proximo_numero) values (${prestador.cnpj}, ${serie}, 2)
        on conflict (cnpj, serie) do update set proximo_numero = ${seriesDps.proximoNumero} + 1
        returning proximo_numero - 1 as numero`);
      const numero = Number(r.rows[0]!.numero);
      const idDps = montarIdDps({ codigoMunicipio: prestador.codigoMunicipio, cnpj: prestador.cnpj, serie, numero });
      const [n] = await tx
        .insert(notas)
        .values({
          contaId,
          prestadorId: prestador.id,
          tomadorId: tomador.id,
          servicoId: servico.id,
          competencia: dto.competencia,
          valorServico: valor,
          descricao: dto.descricao ?? servico.descricao,
          dhEmi: agora,
          serie,
          numero,
          idDps,
          status: 'enfileirada',
          origem: origem.origem,
          recorrenciaId: origem.origem === 'recorrencia' ? origem.recorrenciaId : null,
          recorrenciaCompetencia: origem.origem === 'recorrencia' ? origem.recorrenciaCompetencia : null,
          fotografia,
        })
        .returning();
      await tx.insert(outbox).values({
        tipo: OUTBOX_EMITIR_NFSE,
        chaveAgregacao: idDps,
        payload: { notaId: n!.id, contaId, idDps, ...(idCorrelacaoAtual() ? { correlationId: idCorrelacaoAtual() } : {}) },
      });
      // Acorda o publicador do worker; o NOTIFY só é entregue se a transação confirmar.
      await tx.execute(sql`select pg_notify(${CANAL_OUTBOX}, ${idDps})`);
      return n!;
    }));
    return { ...paraDto(criada), fotografia };
  }

  /** O Id da DPS é global (CNPJ + município + série + número): colisão vira 409, não 500. */
  private async gravar<T>(f: () => Promise<T>): Promise<T> {
    try {
      return await f();
    } catch (e) {
      if (violouUnicidade(e)) throw new ConflictException('Já existe uma DPS com este Id (o mesmo CNPJ de Prestador em outra conta?).');
      throw e;
    }
  }

  async listar(contaId: string, q: ListarNotasQuery): Promise<PaginaNotasDto> {
    const condicoes: SQL[] = [eq(notas.contaId, contaId)];
    if (q.status) condicoes.push(eq(notas.status, q.status));
    if (q.prestadorId) condicoes.push(eq(notas.prestadorId, q.prestadorId));
    if (q.competencia) {
      const [a, m] = q.competencia.split('-').map(Number) as [number, number];
      const proximo = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`;
      condicoes.push(gte(notas.competencia, `${q.competencia}-01`), lt(notas.competencia, proximo));
    }
    const filtro = and(...condicoes);
    const pagina = q.pagina ?? 1;
    const limite = q.limite ?? 20;
    const [linhas, [contagem]] = await Promise.all([
      this.db.select().from(notas).where(filtro).orderBy(desc(notas.criadoEm), desc(notas.id)).limit(limite).offset((pagina - 1) * limite),
      this.db.select({ total: sql<number>`count(*)::int` }).from(notas).where(filtro),
    ]);
    const itens: NotaListaDto[] = linhas.map((n) => ({ ...paraDto(n), tomadorNome: (n.fotografia as FotografiaNotaDto).tomador.nome }));
    return { itens, total: contagem!.total, pagina, limite };
  }

  async obter(contaId: string, id: string): Promise<NotaDetalheDto> {
    const [n] = await this.db.select().from(notas).where(and(eq(notas.id, id), eq(notas.contaId, contaId)));
    if (!n) throw new NotFoundException('Nota não encontrada.');
    return { ...paraDto(n), fotografia: n.fotografia as FotografiaNotaDto };
  }
}
