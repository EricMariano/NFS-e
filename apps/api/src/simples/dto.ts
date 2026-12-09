import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { AliquotasEfetivasDoc } from '../calculadoras/calculadora-simples.docs.js';

export const ORIGENS_RECEITA_API = ['manual', 'notas'] as const;
export type OrigemReceitaApi = (typeof ORIGENS_RECEITA_API)[number];
export const STATUS_CONFERENCIA = ['confere', 'diverge', 'sem_conferencia'] as const;
export type StatusConferencia = (typeof STATUS_CONFERENCIA)[number];

const RE_COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;
const MSG_COMPETENCIA = 'competencia deve estar no formato AAAA-MM.';
const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Valor em reais: até 15 inteiros e 2 casas; devolve com 2 casas (zero vale). Qualquer outra coisa fica como veio e falha na validação. */
const dinheiro = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const m = /^(0|[1-9]\d{0,14})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return m ? `${m[1]}.${(m[2] ?? '').padEnd(2, '0')}` : value;
};
const RE_DINHEIRO = /^(0|[1-9]\d{0,14})\.\d{2}$/;

/** Alíquota em pontos percentuais: até 3 inteiros e 4 casas, de 0 a 100; devolve com 4 casas. */
const aliquota = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const m = /^(0|[1-9]\d{0,2})(?:\.(\d{1,4}))?$/.exec(value.trim());
  if (!m || Number(m[1]) > 100 || (m[1] === '100' && /[1-9]/.test(m[2] ?? ''))) return value;
  return `${m[1]}.${(m[2] ?? '').padEnd(4, '0')}`;
};
const RE_ALIQUOTA = /^(?:(?:0|[1-9]\d?)\.\d{4}|100\.0000)$/;

export class PrestadorIdParams {
  @IsUUID() id!: string;
}

export class CompetenciaParams extends PrestadorIdParams {
  @Matches(RE_COMPETENCIA, { message: MSG_COMPETENCIA }) competencia!: string;
}

export class IntervaloQuery {
  @ApiPropertyOptional({ example: '2026-01', description: 'Primeira competência (AAAA-MM), inclusive.' })
  @IsOptional()
  @Matches(RE_COMPETENCIA, { message: 'de deve estar no formato AAAA-MM.' })
  de?: string;

  @ApiPropertyOptional({ example: '2026-12', description: 'Última competência (AAAA-MM), inclusive.' })
  @IsOptional()
  @Matches(RE_COMPETENCIA, { message: 'ate deve estar no formato AAAA-MM.' })
  ate?: string;
}

export class CompetenciaQuery {
  @ApiProperty({ example: '2027-03', description: 'Período de apuração (AAAA-MM).' })
  @Matches(RE_COMPETENCIA, { message: MSG_COMPETENCIA })
  competencia!: string;
}

export class SalvarMovimentoDto {
  @ApiProperty({ type: String, example: '60000.00', description: 'Receita bruta do mês em reais (decimal com ponto, até 2 casas; zero vale).' })
  @Transform(dinheiro)
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'receitaBruta deve ser um valor em reais com até 2 casas decimais.' })
  receitaBruta!: string;

  @ApiProperty({ type: String, example: '20000.00', description: 'Folha do mês: salários, pró-labore e encargos (base do Fator R).' })
  @Transform(dinheiro)
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'folha deve ser um valor em reais com até 2 casas decimais.' })
  folha!: string;

  @ApiPropertyOptional({ enum: ORIGENS_RECEITA_API, default: 'manual', description: '`notas` quando a receita veio da soma das NFS-e emitidas (sugestão aceita pelo usuário).' })
  @IsOptional()
  @IsIn(ORIGENS_RECEITA_API)
  origemReceita?: OrigemReceitaApi;
}

export class MovimentoDto {
  @ApiProperty({ example: '2027-01' }) competencia!: string;
  @ApiProperty({ type: String, example: '60000.00' }) receitaBruta!: string;
  @ApiProperty({ type: String, example: '20000.00' }) folha!: string;
  @ApiProperty({ enum: ORIGENS_RECEITA_API }) origemReceita!: OrigemReceitaApi;
  @ApiProperty({ format: 'date-time' }) criadoEm!: string;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
}

export class SugestaoReceitaDto {
  @ApiProperty({ example: '2027-01' }) competencia!: string;
  @ApiProperty({ type: String, example: '58000.00', description: 'Soma de `valorServico` das notas `emitida` do Prestador emitidas no mês (data de emissão, fuso de Brasília).' })
  receitaSugerida!: string;
  @ApiProperty({ type: Number, description: 'Quantidade de notas somadas.' }) quantidadeNotas!: number;
}

export class SalvarConferenciaDasDto {
  @ApiProperty({ type: String, example: '7.5750', description: 'Alíquota efetiva do extrato do DAS, em pontos percentuais (decimal com ponto, até 4 casas).' })
  @Transform(aliquota)
  @IsString()
  @Matches(RE_ALIQUOTA, { message: 'aliquotaInformada deve ser um percentual de 0 a 100 com até 4 casas decimais.' })
  aliquotaInformada!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '4545.00', description: 'Valor do DAS no extrato, se o usuário quiser guardá-lo.' })
  @Transform(({ value }) => (value === '' ? null : dinheiro({ value })))
  @IsOptional()
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'valorDas deve ser um valor em reais com até 2 casas decimais.' })
  valorDas?: string | null;
}

export class ConferenciaDasDto {
  @ApiProperty({ example: '2027-03' }) competencia!: string;
  @ApiProperty({ type: String, example: '7.5750' }) aliquotaInformada!: string;
  @ApiProperty({ type: String, nullable: true, example: '4545.00' }) valorDas!: string | null;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
}

export class ResultadoConferenciaDto extends ConferenciaDasDto {
  @ApiProperty({ example: 'III', description: 'Anexo cuja alíquota foi comparada: o aplicado à atividade do Prestador (considerando o Fator R) ou, sem atividade, o Anexo padrão.' })
  anexoConferido!: string;
  @ApiProperty({ type: String, example: '7.5750', description: 'Alíquota efetiva calculada, em pontos percentuais, arredondada a 4 casas só para mostrar.' })
  aliquotaCalculada!: string;
  @ApiProperty({ type: String, example: '0.0000', description: 'Calculada menos informada, em pontos percentuais (4 casas; pode ser negativa).' })
  diferenca!: string;
  @ApiProperty({ enum: STATUS_CONFERENCIA, description: '`confere` se |diferença| ≤ 0,01 ponto percentual; `diverge` se maior.' })
  status!: StatusConferencia;
}

// ---------- memória de cálculo (espelha MemoriaCalculo, em ./aliquota-efetiva.ts) ----------

export class DetalheAnexoDto {
  @ApiProperty({ type: Number }) faixa!: number;
  @ApiProperty({ type: String }) aliquotaNominal!: string;
  @ApiProperty({ type: String }) parcelaDeduzir!: string;
  @ApiProperty({ type: String, description: 'Alíquota efetiva, em pontos percentuais.' }) aliquotaEfetiva!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, description: 'Percentual de cada tributo, em pontos percentuais.' })
  parcelas!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, description: 'Só quando o teto do ISS atua.' })
  parcelasSemRedistribuicao?: Record<string, string>;
  @ApiProperty() tetoIssAplicado!: boolean;
}

class JanelaDto {
  @ApiProperty({ example: '2026-02' }) inicio!: string;
  @ApiProperty({ example: '2027-01' }) fim!: string;
  @ApiProperty({ type: [String] }) meses!: string[];
}

class InicioAtividadeDto {
  @ApiProperty({ type: Number }) mesDeAtividade!: number;
  @ApiProperty() regra!: string;
}

class FatorRDto {
  @ApiProperty({ type: String }) razao!: string;
  @ApiProperty({ type: String }) razaoTruncada!: string;
  @ApiProperty({ type: String }) limite!: string;
  @ApiProperty() atingeLimite!: boolean;
  @ApiProperty() regra!: string;
}

@ApiExtraModels(DetalheAnexoDto)
export class MemoriaCalculoDto {
  @ApiProperty({ example: '2027-03' }) competencia!: string;
  @ApiProperty({ enum: ['ate-2026', 'a-partir-de-2027'] }) regraJanela!: 'ate-2026' | 'a-partir-de-2027';
  @ApiProperty() periodoTabela!: string;
  @ApiProperty({ type: JanelaDto, nullable: true }) janela!: JanelaDto | null;
  @ApiProperty({ type: [String] }) mesesSemLancamento!: string[];
  @ApiProperty({ type: InicioAtividadeDto, nullable: true }) inicioAtividade!: InicioAtividadeDto | null;
  @ApiProperty({ type: String, nullable: true }) receitaSomada!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Receita bruta dos últimos 12 meses (RBT12); nula nos 2 primeiros meses de atividade em 2027 ou depois.' }) rbt12!: string | null;
  @ApiProperty({ type: String, nullable: true }) folhaSomada!: string | null;
  @ApiProperty({ type: FatorRDto }) fatorR!: FatorRDto;
  @ApiProperty({ type: Number, description: 'Faixa da tabela (1 a 6).' }) faixa!: number;
  @ApiProperty({ type: String, nullable: true, example: 'III' }) anexoAplicado!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(DetalheAnexoDto) },
    description: 'Detalhe por anexo (chaves I, II, III, IV, V).',
  })
  anexos!: Record<string, DetalheAnexoDto>;
  @ApiProperty({ type: [String] }) avisos!: string[];
}

export class AliquotaEfetivaDto {
  @ApiProperty({ example: '2027-03' }) competencia!: string;
  @ApiPropertyOptional({ type: AliquotasEfetivasDoc, description: 'Pronto para a calculadora do Simples. Ausente em 2026: a calculadora recusa NFS-e daquele ano (o Simples ainda não paga CBS/IBS).' })
  aliquotasEfetivas?: AliquotasEfetivasDoc;
  @ApiProperty({ type: MemoriaCalculoDto }) memoria!: MemoriaCalculoDto;
  @ApiProperty({ type: [String], description: 'A memória de cálculo em frases.' }) memoriaLegivel!: string[];
  @ApiProperty({ type: [String], description: 'Meses da janela sem lançamento de receita (tratados como zero).' }) mesesSemLancamento!: string[];
  @ApiProperty({ type: [String], description: 'Avisos do cálculo e do cadastro (ex.: meses sem lançamento, 2026, datas do Prestador).' }) avisos!: string[];
  @ApiProperty({ type: ResultadoConferenciaDto, nullable: true, description: 'Conferência com o extrato do DAS; nula se o usuário não informou.' })
  conferencia!: ResultadoConferenciaDto | null;
  @ApiProperty({ enum: STATUS_CONFERENCIA }) statusConferencia!: StatusConferencia;
}
