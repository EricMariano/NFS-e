import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { STATUS_ALIQUOTA, type StatusAliquota } from './aliquotas-referencia.js';

export const ORIGENS_VALOR = ['calculadora-simples', 'calculadora-regular', 'aliquota-efetiva', 'agregacao', 'informado'] as const;
export type OrigemValor = (typeof ORIGENS_VALOR)[number];
export const MODOS_PRECO = ['preco_mais_tributo'] as const;
export type ModoPreco = (typeof MODOS_PRECO)[number];
export const IDS_CENARIO = ['A', 'B', 'C', 'C_ISS_FORA_DA_BASE'] as const;
export type IdCenario = (typeof IDS_CENARIO)[number];

const RE_COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;
const RE_DINHEIRO = /^(0|[1-9]\d{0,14})\.\d{2}$/;

/** Valor em reais: até 15 inteiros e 2 casas; devolve com 2 casas. Qualquer outra coisa fica como veio e falha na validação. */
const dinheiro = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const m = /^(0|[1-9]\d{0,14})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return m ? `${m[1]}.${(m[2] ?? '').padEnd(2, '0')}` : value;
};

export class SimularDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  prestadorId!: string;

  @ApiProperty({ format: 'uuid', description: 'Serviço do Prestador (NBS, cClassTrib e atividade do Simples vêm dele).' })
  @IsUUID()
  servicoId!: string;

  @ApiProperty({ type: String, example: '10000.00', description: 'Faturamento do mês com este serviço, em reais (decimal com ponto, até 2 casas, maior que zero).' })
  @Transform(dinheiro)
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'valorMensal deve ser um valor em reais com até 2 casas decimais.' })
  valorMensal!: string;

  @ApiPropertyOptional({
    example: '2027-03',
    description:
      'Competência (AAAA-MM) de referência da alíquota efetiva. O cenário de 2027 usa esta competência se ela for de 2027 em diante (senão 2027-01); o de 2026 usa se for de 2026 (senão 2026-12). Padrão: o mês atual.',
  })
  @IsOptional()
  @Matches(RE_COMPETENCIA, { message: 'competencia deve estar no formato AAAA-MM.' })
  competencia?: string;

  @ApiPropertyOptional({
    type: String,
    example: '720000.00',
    description: 'RBT12 informada à mão, para quem ainda não lançou a receita mensal. Exige `folha12`; sem os dois, usa os movimentos lançados do Prestador (F3.3).',
  })
  @Transform(dinheiro)
  @IsOptional()
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'rbt12 deve ser um valor em reais com até 2 casas decimais.' })
  rbt12?: string;

  @ApiPropertyOptional({ type: String, example: '201600.00', description: 'Folha dos últimos 12 meses (base do Fator R), informada à mão. Exige `rbt12`.' })
  @Transform(dinheiro)
  @IsOptional()
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'folha12 deve ser um valor em reais com até 2 casas decimais.' })
  folha12?: string;

  @ApiPropertyOptional({
    type: String,
    example: '150.00',
    description: 'IBS/CBS destacado nas compras creditáveis do Prestador no mês (só vale "por fora"). É somado como informado, sem cálculo.',
  })
  @Transform(dinheiro)
  @IsOptional()
  @IsString()
  @Matches(RE_DINHEIRO, { message: 'creditoComprasPrestador deve ser um valor em reais com até 2 casas decimais.' })
  creditoComprasPrestador?: string;

  @ApiPropertyOptional({
    enum: MODOS_PRECO,
    default: 'preco_mais_tributo',
    description: 'Quem arca com o IBS/CBS "por fora": `preco_mais_tributo` = o Tomador paga o valor mais o tributo.',
  })
  @IsOptional()
  @IsIn(MODOS_PRECO)
  modoPreco?: ModoPreco;
}

export class ValorOrigemDto {
  @ApiProperty({ type: String, example: '1105.00', description: 'Valor em reais, texto decimal com 2 casas.' }) valor!: string;
  @ApiProperty({
    enum: ORIGENS_VALOR,
    description:
      '`calculadora-simples` e `calculadora-regular`: devolvido pela calculadora oficial; `aliquota-efetiva`: alíquota efetiva do Simples calculada pelo produto (ADR 0001); `agregacao`: soma ou diferença de outros valores; `informado`: digitado pelo usuário.',
  })
  origem!: OrigemValor;
}

export class ValoresCenarioDto {
  @ApiProperty({ type: ValorOrigemDto, description: 'DAS do Prestador no mês.' }) das!: ValorOrigemDto;
  @ApiProperty({ type: ValorOrigemDto, description: 'IBS e CBS destacados na NFS-e.' }) ibsCbsDestacado!: ValorOrigemDto;
  @ApiProperty({ type: ValorOrigemDto, description: 'Valor que o Tomador paga ao Prestador (valor do serviço mais o IBS/CBS por fora, no modo `preco_mais_tributo`).' }) precoTomador!: ValorOrigemDto;
  @ApiProperty({ type: ValorOrigemDto, description: 'Crédito de IBS/CBS que o Tomador do regime regular aproveita.' }) creditoTomador!: ValorOrigemDto;
  @ApiProperty({ type: ValorOrigemDto, description: 'Preço pago pelo Tomador menos o crédito.' }) custoEfetivoTomador!: ValorOrigemDto;
  @ApiProperty({
    type: ValorOrigemDto,
    description: 'Tributo próprio do Prestador: DAS (menos as parcelas de IBS/CBS "por fora") menos o crédito das compras informado. O IBS/CBS por fora é repassado ao Tomador no preço e não entra aqui.',
  })
  cargaTotalPrestador!: ValorOrigemDto;
  @ApiPropertyOptional({ type: ValorOrigemDto, description: 'Crédito das compras do Prestador informado pelo usuário e considerado (só "por fora").' }) creditoComprasPrestador?: ValorOrigemDto;
}

export class AliquotasUsadasDto {
  @ApiProperty({ enum: ['calculadora-simples', 'aliquotas-referencia'] }) origem!: 'calculadora-simples' | 'aliquotas-referencia';
  @ApiPropertyOptional({ type: String, description: 'CBS em pontos percentuais.' }) cbs?: string;
  @ApiPropertyOptional({ type: String, description: 'IBS (estadual + municipal no "por fora") em pontos percentuais.' }) ibs?: string;
  @ApiPropertyOptional({ type: String, description: 'Só "por fora": IBS estadual em pontos percentuais.' }) ibsEstadual?: string;
  @ApiPropertyOptional({ type: String, description: 'Só "por fora": IBS municipal em pontos percentuais.' }) ibsMunicipal?: string;
  @ApiPropertyOptional({ enum: STATUS_ALIQUOTA, description: 'Só "por fora": `nao_fixada` = alíquota de referência ainda sem ato oficial (a tela mostra "ainda não fixada").' }) status?: StatusAliquota;
  @ApiPropertyOptional({ type: String, description: 'Só "por fora": de onde vem a alíquota.' }) fonte?: string;
}

export class CenarioDto {
  @ApiProperty({ enum: IDS_CENARIO, description: 'A: 2026, Simples atual. B: 2027, Simples por dentro. C: 2027, IBS/CBS por fora. C_ISS_FORA_DA_BASE: variação de C com o ISS fora da base (a confirmar com o contador).' }) id!: IdCenario;
  @ApiProperty() nome!: string;
  @ApiProperty({ description: 'Explicação curta, em linguagem simples.' }) explicacao!: string;
  @ApiProperty({ type: Number, example: 2027 }) ano!: number;
  @ApiProperty({ example: '2027-01', description: 'Competência usada para a alíquota efetiva.' }) competencia!: string;
  @ApiProperty({ description: '`false` quando a calculadora recusou ou não há alíquota configurada; `motivoIndisponivel` explica e `valores` vem nulo.' }) disponivel!: boolean;
  @ApiProperty({ type: String, nullable: true }) motivoIndisponivel!: string | null;
  @ApiProperty({ description: 'Variação que depende de confirmação do contador (cenário C_ISS_FORA_DA_BASE).' }) aConfirmarComContador!: boolean;
  @ApiProperty({ type: ValoresCenarioDto, nullable: true }) valores!: ValoresCenarioDto | null;
  @ApiProperty({ type: AliquotasUsadasDto, nullable: true }) aliquotas!: AliquotasUsadasDto | null;
  @ApiProperty({ type: String, isArray: true }) avisos!: string[];
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Resposta das calculadoras resumida (campos usados), para auditoria. Decimais como texto.',
  })
  auditoria!: Record<string, unknown>;
}

export class MetaSimulacaoDto {
  @ApiProperty({ enum: ['movimentos', 'manual'], description: '`movimentos`: receita e folha lançadas (F3.3); `manual`: RBT12 e folha informadas na requisição.' }) fonteAliquotaEfetiva!: 'movimentos' | 'manual';
  @ApiProperty({ example: '2026-12' }) competencia2026!: string;
  @ApiProperty({ example: '2027-01' }) competencia2027!: string;
  @ApiProperty({ type: String, nullable: true, description: 'RBT12 usada na competência de 2027.' }) rbt12!: string | null;
  @ApiProperty({ type: Boolean, description: 'Fator R atingido na competência de 2027.' }) fatorR!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Anexo aplicado na competência de 2027.' }) anexo!: string | null;
  @ApiProperty({ enum: MODOS_PRECO }) modoPreco!: ModoPreco;
  @ApiProperty({ type: String, isArray: true, description: 'Avisos gerais (alíquota efetiva, janela de opção).' }) avisos!: string[];
}

export class SimulacaoDto {
  @ApiProperty({ type: String, example: '10000.00' }) valorMensal!: string;
  @ApiProperty({ type: MetaSimulacaoDto }) meta!: MetaSimulacaoDto;
  @ApiProperty({ type: CenarioDto, isArray: true }) cenarios!: CenarioDto[];
}
