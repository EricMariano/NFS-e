import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { violouReferencia } from '../comum/erro-banco.js';
import { DB, type Db } from '../db/db.module.js';
import { prestadores } from '../db/schema.js';
import { EmissorClient } from '../emissor/emissor.client.js';
import { traduzirErroEmissor } from '../emissor/erros.js';
import { obterLog } from '../log/log.js';
import type { AtualizarPrestadorDto, CriarPrestadorDto, PrestadorDto } from './dto.js';

type Linha = typeof prestadores.$inferSelect;

const paraDto = (p: Linha): PrestadorDto => ({
  id: p.id,
  cnpj: p.cnpj,
  razaoSocial: p.razaoSocial,
  nomeFantasia: p.nomeFantasia,
  codigoMunicipio: p.codigoMunicipio,
  inscricaoMunicipal: p.inscricaoMunicipal,
  email: p.email,
  opSimpNac: p.opSimpNac as 3,
  regApTribSN: p.regApTribSN,
  anexoPadrao: p.anexoPadrao,
  atividadeSnPadrao: p.atividadeSnPadrao,
  serieDps: p.serieDps,
  dataInicioAtividade: p.dataInicioAtividade,
  dataOpcaoSimples: p.dataOpcaoSimples,
  certificadoId: p.certificadoId,
  certificadoTitular: p.certificadoTitular,
  certificadoValidoAte: p.certificadoValidoAte?.toISOString() ?? null,
  criadoEm: p.criadoEm.toISOString(),
  atualizadoEm: p.atualizadoEm.toISOString(),
});

const violouUnicidade = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string } | undefined)?.code === '23505');

/** Um PKCS#12 de A1 tem poucos KB; 64 KB cobre cadeias longas. O emissor aplica o mesmo teto. */
export const LIMITE_CERTIFICADO_BYTES = 64 * 1024;

/** Toda consulta filtra por `contaId` (ADR 0008); Prestador de outra conta é 404. */
@Injectable()
export class PrestadoresService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly emissor: EmissorClient,
  ) {}

  async criar(contaId: string, dto: CriarPrestadorDto) {
    try {
      const [p] = await this.db
        .insert(prestadores)
        .values({
          contaId,
          cnpj: dto.cnpj,
          razaoSocial: dto.razaoSocial,
          nomeFantasia: dto.nomeFantasia ?? null,
          codigoMunicipio: dto.codigoMunicipio,
          inscricaoMunicipal: dto.inscricaoMunicipal ?? null,
          email: dto.email,
          anexoPadrao: dto.anexoPadrao,
          atividadeSnPadrao: dto.atividadeSnPadrao ?? null,
          regApTribSN: dto.regApTribSN ?? 1,
          serieDps: dto.serieDps ?? 1,
          dataInicioAtividade: dto.dataInicioAtividade ?? null,
          dataOpcaoSimples: dto.dataOpcaoSimples ?? null,
        })
        .returning();
      return paraDto(p!);
    } catch (e) {
      if (violouUnicidade(e)) throw new ConflictException('Já existe um Prestador com este CNPJ nesta conta.');
      throw e;
    }
  }

  async listar(contaId: string) {
    const linhas = await this.db.select().from(prestadores).where(eq(prestadores.contaId, contaId)).orderBy(asc(prestadores.razaoSocial), asc(prestadores.id));
    return linhas.map(paraDto);
  }

  async obter(contaId: string, id: string) {
    const [p] = await this.db.select().from(prestadores).where(and(eq(prestadores.id, id), eq(prestadores.contaId, contaId)));
    if (!p) throw new NotFoundException('Prestador não encontrado.');
    return paraDto(p);
  }

  async atualizar(contaId: string, id: string, dto: AtualizarPrestadorDto) {
    // Colunas obrigatórias não aceitam null; opcionais aceitam (limpar).
    for (const campo of ['razaoSocial', 'codigoMunicipio', 'email', 'anexoPadrao', 'regApTribSN', 'serieDps'] as const) {
      if (dto[campo] === null) throw new BadRequestException(`${campo} não pode ser nulo.`);
    }
    const mudancas = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
    if (Object.keys(mudancas).length === 0) return this.obter(contaId, id);
    const [p] = await this.db
      .update(prestadores)
      .set({ ...mudancas, atualizadoEm: new Date() })
      .where(and(eq(prestadores.id, id), eq(prestadores.contaId, contaId)))
      .returning();
    if (!p) throw new NotFoundException('Prestador não encontrado.');
    return paraDto(p);
  }

  async remover(contaId: string, id: string) {
    let r;
    try {
      r = await this.db.delete(prestadores).where(and(eq(prestadores.id, id), eq(prestadores.contaId, contaId))).returning({ id: prestadores.id, certificadoId: prestadores.certificadoId });
    } catch (e) {
      if (violouReferencia(e)) throw new ConflictException('Há notas emitidas com este cadastro; ele não pode ser removido.');
      throw e;
    }
    if (r.length === 0) throw new NotFoundException('Prestador não encontrado.');
    await this.apagarCertificadoNoEmissor(r[0]!.certificadoId);
  }

  /** Não derruba a operação do usuário: se o emissor falhar, só registra (o certificado órfão é inofensivo sem Prestador). */
  private async apagarCertificadoNoEmissor(certificadoId: string | null) {
    if (!certificadoId) return;
    try {
      await this.emissor.removerCertificado(certificadoId);
    } catch (e) {
      const status = (e as { status?: number | null }).status ?? null;
      obterLog().warn({ certificadoId, status }, 'falha ao apagar certificado no emissor');
    }
  }

  /**
   * Repassa o PKCS#12 ao emissor com o CNPJ do Prestador como esperado e guarda só os
   * metadados. Arquivo e senha ficam em variáveis locais: nunca em disco, log ou erro.
   */
  async enviarCertificado(contaId: string, id: string, arquivo: Buffer, senha: string) {
    const prestador = await this.obter(contaId, id);
    const anterior = prestador.certificadoId;
    let meta;
    try {
      meta = await this.emissor.cadastrarCertificado(arquivo, senha, prestador.cnpj);
    } catch (e) {
      throw traduzirErroEmissor(e);
    }
    const [p] = await this.db
      .update(prestadores)
      .set({
        certificadoId: meta.id,
        certificadoTitular: meta.titular,
        certificadoValidoAte: new Date(meta.validadeFim),
        atualizadoEm: new Date(),
      })
      .where(and(eq(prestadores.id, id), eq(prestadores.contaId, contaId)))
      .returning();
    if (!p) throw new NotFoundException('Prestador não encontrado.');
    // O certificado substituído não pode ficar guardado no emissor.
    if (anterior && anterior !== meta.id) await this.apagarCertificadoNoEmissor(anterior);
    return paraDto(p);
  }
}
