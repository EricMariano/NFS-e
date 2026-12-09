import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { violouReferencia } from '../comum/erro-banco.js';
import { DB, type Db } from '../db/db.module.js';
import { tomadores } from '../db/schema.js';
import type { AtualizarTomadorDto, CriarTomadorDto, EnderecoDto, TipoTomador, TomadorDto } from './dto.js';
import { erros } from './regras.js';

type Linha = typeof tomadores.$inferSelect;

function enderecoDe(t: Linha): EnderecoDto | null {
  if (t.logradouro === null || t.numero === null || t.bairro === null) return null;
  return {
    logradouro: t.logradouro,
    numero: t.numero,
    complemento: t.complemento,
    bairro: t.bairro,
    nacional: t.municipio !== null && t.cep !== null ? { municipio: t.municipio, cep: t.cep } : null,
    exterior:
      t.pais !== null && t.codigoPostal !== null && t.cidade !== null && t.estadoProvincia !== null
        ? { pais: t.pais, codigoPostal: t.codigoPostal, cidade: t.cidade, estadoProvinciaRegiao: t.estadoProvincia }
        : null,
  };
}

const paraDto = (t: Linha): TomadorDto => ({
  id: t.id,
  tipo: t.tipo as TipoTomador,
  cnpj: t.cnpj,
  cpf: t.cpf,
  nif: t.nif,
  motivoSemNif: t.cNaoNif,
  nome: t.nome,
  email: t.email,
  telefone: t.telefone,
  endereco: enderecoDe(t),
  criadoEm: t.criadoEm.toISOString(),
  atualizadoEm: t.atualizadoEm.toISOString(),
});

/** Colunas de endereço a partir do DTO (tudo null sem endereço). */
const colunasEndereco = (e: EnderecoDto | null | undefined) => ({
  logradouro: e?.logradouro ?? null,
  numero: e?.numero ?? null,
  complemento: e?.complemento ?? null,
  bairro: e?.bairro ?? null,
  municipio: e?.nacional?.municipio ?? null,
  cep: e?.nacional?.cep ?? null,
  pais: e?.exterior?.pais ?? null,
  codigoPostal: e?.exterior?.codigoPostal ?? null,
  cidade: e?.exterior?.cidade ?? null,
  estadoProvincia: e?.exterior?.estadoProvinciaRegiao ?? null,
});

const violouUnicidade = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string } | undefined)?.code === '23505');

/** Toda consulta filtra por `contaId` (ADR 0008); Tomador de outra conta é 404. */
@Injectable()
export class TomadoresService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private conferir(c: Parameters<typeof erros>[0]) {
    const e = erros(c);
    if (e.length) throw new BadRequestException(e);
  }

  async criar(contaId: string, dto: CriarTomadorDto) {
    this.conferir(dto);
    try {
      const [t] = await this.db
        .insert(tomadores)
        .values({
          contaId,
          tipo: dto.tipo,
          cnpj: dto.cnpj ?? null,
          cpf: dto.cpf ?? null,
          nif: dto.nif ?? null,
          cNaoNif: dto.motivoSemNif ?? null,
          nome: dto.nome,
          email: dto.email ?? null,
          telefone: dto.telefone ?? null,
          ...colunasEndereco(dto.endereco),
        })
        .returning();
      return paraDto(t!);
    } catch (e) {
      if (violouUnicidade(e)) throw new ConflictException('Já existe um Tomador com este documento nesta conta.');
      throw e;
    }
  }

  async listar(contaId: string, tipo?: TipoTomador) {
    const filtro = tipo ? and(eq(tomadores.contaId, contaId), eq(tomadores.tipo, tipo)) : eq(tomadores.contaId, contaId);
    const linhas = await this.db.select().from(tomadores).where(filtro).orderBy(asc(tomadores.nome), asc(tomadores.id));
    return linhas.map(paraDto);
  }

  private async buscar(contaId: string, id: string) {
    const [t] = await this.db.select().from(tomadores).where(and(eq(tomadores.id, id), eq(tomadores.contaId, contaId)));
    if (!t) throw new NotFoundException('Tomador não encontrado.');
    return t;
  }

  async obter(contaId: string, id: string) {
    return paraDto(await this.buscar(contaId, id));
  }

  /**
   * Mescla o PATCH com o estado atual (undefined mantém, null limpa) e confere as regras do
   * tipo sobre o resultado inteiro, para nunca gravar um Tomador que a DPS recusaria.
   */
  async atualizar(contaId: string, id: string, dto: AtualizarTomadorDto) {
    if (dto.nome === null) throw new BadRequestException('nome não pode ser nulo.');
    const atual = await this.buscar(contaId, id);
    const mudancas = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as AtualizarTomadorDto;
    if (Object.keys(mudancas).length === 0) return paraDto(atual);

    const final = {
      tipo: atual.tipo as TipoTomador,
      cnpj: 'cnpj' in mudancas ? mudancas.cnpj : atual.cnpj,
      cpf: 'cpf' in mudancas ? mudancas.cpf : atual.cpf,
      nif: 'nif' in mudancas ? mudancas.nif : atual.nif,
      motivoSemNif: 'motivoSemNif' in mudancas ? mudancas.motivoSemNif : atual.cNaoNif,
      endereco: 'endereco' in mudancas ? mudancas.endereco : enderecoDe(atual),
    };
    this.conferir(final);
    try {
      const [t] = await this.db
        .update(tomadores)
        .set({
          cnpj: final.cnpj ?? null,
          cpf: final.cpf ?? null,
          nif: final.nif ?? null,
          cNaoNif: final.motivoSemNif ?? null,
          nome: mudancas.nome ?? atual.nome,
          email: 'email' in mudancas ? (mudancas.email ?? null) : atual.email,
          telefone: 'telefone' in mudancas ? (mudancas.telefone ?? null) : atual.telefone,
          ...colunasEndereco(final.endereco),
          atualizadoEm: new Date(),
        })
        .where(and(eq(tomadores.id, id), eq(tomadores.contaId, contaId)))
        .returning();
      if (!t) throw new NotFoundException('Tomador não encontrado.');
      return paraDto(t);
    } catch (e) {
      if (violouUnicidade(e)) throw new ConflictException('Já existe um Tomador com este documento nesta conta.');
      throw e;
    }
  }

  async remover(contaId: string, id: string) {
    let r;
    try {
      r = await this.db.delete(tomadores).where(and(eq(tomadores.id, id), eq(tomadores.contaId, contaId))).returning({ id: tomadores.id });
    } catch (e) {
      if (violouReferencia(e)) throw new ConflictException('Há notas emitidas com este cadastro; ele não pode ser removido.');
      throw e;
    }
    if (r.length === 0) throw new NotFoundException('Tomador não encontrado.');
  }
}
