import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { violouReferencia } from '../comum/erro-banco.js';
import { DB, type Db } from '../db/db.module.js';
import { prestadores, servicos } from '../db/schema.js';
import { CAMPOS_CLASSIFICACAO, type AtualizarServicoDto, type CriarServicoDto, type ServicoDto } from './dto.js';
import { ClassificacoesService } from './classificacoes.service.js';
import { indicadorOperacaoExiste } from './indicadores-operacao.js';
import { tributacaoNacionalExiste } from './tributacao-nacional.js';

type Linha = typeof servicos.$inferSelect;

const paraDto = (s: Linha): ServicoDto => ({
  id: s.id,
  prestadorId: s.prestadorId,
  descricao: s.descricao,
  nbs: s.nbs,
  cTribNac: s.cTribNac,
  cClassTrib: s.cClassTrib,
  cst: s.cst,
  cIndOp: s.cIndOp,
  indFinal: s.indFinal,
  cAtivSN: s.cAtivSN,
  tribISSQN: s.tribISSQN,
  confirmadoEm: s.confirmadoEm?.toISOString() ?? null,
  confirmado: s.confirmadoEm !== null,
  criadoEm: s.criadoEm.toISOString(),
  atualizadoEm: s.atualizadoEm.toISOString(),
});

/** Toda consulta filtra por `contaId` (ADR 0008); Serviço de outra conta é 404. */
@Injectable()
export class ServicosService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly classificacoes: ClassificacoesService,
  ) {}

  /** CST coerente com o cClassTrib (E0959) e cClassTrib presente na lista da calculadora, se ela responder. */
  private async validarClassificacao(cClassTrib: string, cst: string) {
    if (cClassTrib.slice(0, 3) !== cst) throw new BadRequestException('cst deve ser igual aos 3 primeiros dígitos do cClassTrib.');
    if ((await this.classificacoes.classificacaoExiste(cClassTrib)) === false) {
      throw new BadRequestException(`cClassTrib ${cClassTrib} não existe na lista de classificações da NFS-e.`);
    }
  }

  /** cIndOp precisa constar no Anexo VII (lista local). */
  private validarIndicadorOperacao(cIndOp: string | null | undefined) {
    if (cIndOp && !indicadorOperacaoExiste(cIndOp)) {
      throw new BadRequestException(`cIndOp ${cIndOp} não existe na lista de indicadores de operação (Anexo VII da NFS-e).`);
    }
  }

  /** cTribNac precisa constar na Lista Nacional de Serviços (lista local). */
  private validarTributacaoNacional(cTribNac: string | null | undefined) {
    if (cTribNac && !tributacaoNacionalExiste(cTribNac)) {
      throw new BadRequestException(`cTribNac ${cTribNac} não existe na lista nacional de serviços (código de tributação nacional).`);
    }
  }

  async criar(contaId: string, dto: CriarServicoDto) {
    const [prestador] = await this.db
      .select({ id: prestadores.id })
      .from(prestadores)
      .where(and(eq(prestadores.id, dto.prestadorId), eq(prestadores.contaId, contaId)));
    if (!prestador) throw new NotFoundException('Prestador não encontrado.');
    await this.validarClassificacao(dto.cClassTrib, dto.cst);
    this.validarIndicadorOperacao(dto.cIndOp);
    this.validarTributacaoNacional(dto.cTribNac);
    const [s] = await this.db
      .insert(servicos)
      .values({
        contaId,
        prestadorId: dto.prestadorId,
        descricao: dto.descricao,
        nbs: dto.nbs,
        cTribNac: dto.cTribNac,
        cClassTrib: dto.cClassTrib,
        cst: dto.cst,
        cIndOp: dto.cIndOp ?? null,
        indFinal: dto.indFinal ?? 0,
        cAtivSN: dto.cAtivSN ?? null,
        tribISSQN: dto.tribISSQN ?? 1,
      })
      .returning();
    return paraDto(s!);
  }

  async listar(contaId: string, prestadorId?: string) {
    const filtro = prestadorId ? and(eq(servicos.contaId, contaId), eq(servicos.prestadorId, prestadorId)) : eq(servicos.contaId, contaId);
    const linhas = await this.db.select().from(servicos).where(filtro).orderBy(asc(servicos.descricao), asc(servicos.id));
    return linhas.map(paraDto);
  }

  private async buscar(contaId: string, id: string) {
    const [s] = await this.db.select().from(servicos).where(and(eq(servicos.id, id), eq(servicos.contaId, contaId)));
    if (!s) throw new NotFoundException('Serviço não encontrado.');
    return s;
  }

  async obter(contaId: string, id: string) {
    return paraDto(await this.buscar(contaId, id));
  }

  /** Alterar qualquer campo de classificação (valor diferente do atual) zera a confirmação. */
  async atualizar(contaId: string, id: string, dto: AtualizarServicoDto) {
    for (const campo of ['descricao', 'nbs', 'cTribNac', 'cClassTrib', 'cst', 'indFinal', 'tribISSQN'] as const) {
      if (dto[campo] === null) throw new BadRequestException(`${campo} não pode ser nulo.`);
    }
    const mudancas = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as AtualizarServicoDto;
    const atual = await this.buscar(contaId, id);
    if (Object.keys(mudancas).length === 0) return paraDto(atual);

    const classificacaoMudou = CAMPOS_CLASSIFICACAO.some((c) => c in mudancas && mudancas[c] !== atual[c]);
    if (mudancas.cClassTrib !== undefined || mudancas.cst !== undefined) {
      await this.validarClassificacao(mudancas.cClassTrib ?? atual.cClassTrib, mudancas.cst ?? atual.cst);
    }
    this.validarIndicadorOperacao(mudancas.cIndOp);
    this.validarTributacaoNacional(mudancas.cTribNac);
    const [s] = await this.db
      .update(servicos)
      .set({ ...mudancas, ...(classificacaoMudou ? { confirmadoEm: null } : {}), atualizadoEm: new Date() })
      .where(and(eq(servicos.id, id), eq(servicos.contaId, contaId)))
      .returning();
    if (!s) throw new NotFoundException('Serviço não encontrado.');
    return paraDto(s);
  }

  /** O usuário confirma a classificação atual do serviço. */
  async confirmar(contaId: string, id: string) {
    const atual = await this.buscar(contaId, id);
    await this.validarClassificacao(atual.cClassTrib, atual.cst);
    const [s] = await this.db
      .update(servicos)
      .set({ confirmadoEm: new Date(), atualizadoEm: new Date() })
      .where(and(eq(servicos.id, id), eq(servicos.contaId, contaId)))
      .returning();
    if (!s) throw new NotFoundException('Serviço não encontrado.');
    return paraDto(s);
  }

  async remover(contaId: string, id: string) {
    let r;
    try {
      r = await this.db.delete(servicos).where(and(eq(servicos.id, id), eq(servicos.contaId, contaId))).returning({ id: servicos.id });
    } catch (e) {
      if (violouReferencia(e)) throw new ConflictException('Há notas emitidas com este cadastro; ele não pode ser removido.');
      throw e;
    }
    if (r.length === 0) throw new NotFoundException('Serviço não encontrado.');
  }

  /**
   * Regra para a emissão (F4): só emite com serviço da conta, do Prestador informado (se
   * houver) e com a classificação confirmada. Devolve o serviço; senão 404 ou 422 com `codigo`.
   */
  async garantirServicoConfirmado(contaId: string, id: string, prestadorId?: string) {
    const s = await this.buscar(contaId, id);
    if (prestadorId && s.prestadorId !== prestadorId) {
      throw new UnprocessableEntityException({ statusCode: 422, codigo: 'SERVICO_DE_OUTRO_PRESTADOR', message: 'O serviço não pertence ao Prestador da nota.', error: 'Unprocessable Entity' });
    }
    if (!s.confirmadoEm) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        codigo: 'SERVICO_NAO_CONFIRMADO',
        message: 'A classificação do serviço ainda não foi confirmada; confirme-a antes de emitir.',
        error: 'Unprocessable Entity',
      });
    }
    return paraDto(s);
  }
}
