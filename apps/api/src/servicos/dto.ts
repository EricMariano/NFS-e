import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ATIVIDADES_SN } from '../prestadores/dto.js';
import { IsCodigoNumerico } from '../comum/validadores.js';

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const aparaOuNulo = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
const comoInteiro = ({ value }: { value: unknown }) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value);

export const TRIB_ISSQN = [1, 2, 3, 4] as const;

/** Campos que mudam a classificação fiscal: alterar qualquer um zera `confirmadoEm`. */
export const CAMPOS_CLASSIFICACAO = ['nbs', 'cTribNac', 'cClassTrib', 'cst', 'cIndOp', 'cAtivSN', 'tribISSQN'] as const;

export class CriarServicoDto {
  @ApiProperty({ format: 'uuid', description: 'Prestador da conta que presta o serviço.' })
  @IsUUID()
  prestadorId!: string;

  @ApiProperty({ minLength: 3, maxLength: 1000, description: 'Descrição do serviço (xDescServ da DPS).' })
  @Transform(aparar)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  descricao!: string;

  @ApiProperty({ example: '115022000', description: 'NBS, 9 dígitos (cNBS).' })
  @Transform(aparar)
  @IsCodigoNumerico(9, 'nbs')
  nbs!: string;

  @ApiProperty({ example: '010101', description: 'Código de tributação nacional (LC 116), 6 dígitos (cTribNac).' })
  @Transform(aparar)
  @IsCodigoNumerico(6, 'cTribNac')
  cTribNac!: string;

  @ApiProperty({ example: '000001', description: 'Classificação tributária de IBS/CBS, 6 dígitos; precisa existir na lista da calculadora (quando disponível).' })
  @Transform(aparar)
  @IsCodigoNumerico(6, 'cClassTrib')
  cClassTrib!: string;

  @ApiProperty({ example: '000', description: 'CST, 3 dígitos; igual aos 3 primeiros dígitos do cClassTrib.' })
  @Transform(aparar)
  @IsCodigoNumerico(3, 'cst')
  cst!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '100301', description: 'Indicador de operação (cIndOp), 6 dígitos; só quando há tributação.' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsCodigoNumerico(6, 'cIndOp')
  cIndOp?: string | null;

  @ApiPropertyOptional({ type: Number, enum: [0, 1], default: 0, description: 'indFinal: 1 = uso ou consumo pessoal.' })
  @Transform(comoInteiro)
  @IsOptional()
  @IsInt()
  @IsIn([0, 1])
  indFinal?: 0 | 1;

  @ApiPropertyOptional({ type: Number, enum: ATIVIDADES_SN, nullable: true, description: 'cAtvSN; vazio usa a atividade padrão do Prestador.' })
  @IsOptional()
  @IsIn(ATIVIDADES_SN)
  cAtivSN?: (typeof ATIVIDADES_SN)[number] | null;

  @ApiPropertyOptional({ type: Number, enum: TRIB_ISSQN, default: 1, description: 'tribISSQN: 1 tributável, 2 imunidade, 3 exportação, 4 não incidência.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  tribISSQN?: (typeof TRIB_ISSQN)[number];
}

/** O Prestador do serviço não muda. */
export class AtualizarServicoDto extends PartialType(OmitType(CriarServicoDto, ['prestadorId'] as const)) {}

export class ServicoDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) prestadorId!: string;
  @ApiProperty() descricao!: string;
  @ApiProperty() nbs!: string;
  @ApiProperty() cTribNac!: string;
  @ApiProperty() cClassTrib!: string;
  @ApiProperty() cst!: string;
  @ApiProperty({ nullable: true, type: String }) cIndOp!: string | null;
  @ApiProperty({ type: Number, enum: [0, 1] }) indFinal!: number;
  @ApiProperty({ nullable: true, type: Number }) cAtivSN!: number | null;
  @ApiProperty({ type: Number, enum: TRIB_ISSQN }) tribISSQN!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: 'Quando o usuário confirmou a classificação; null = não pode emitir.' }) confirmadoEm!: string | null;
  @ApiProperty() confirmado!: boolean;
  @ApiProperty({ format: 'date-time' }) criadoEm!: string;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
}

export class ListarServicosQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  prestadorId?: string;
}

export class ClassificacaoOpcaoDto {
  @ApiProperty() cClassTrib!: string;
  @ApiProperty({ description: 'Três primeiros dígitos do cClassTrib.' }) cst!: string;
  @ApiProperty() descricao!: string;
  @ApiProperty({ description: 'Tratamento tributário, ex.: Tributação integral.' }) tratamento!: string;
  @ApiProperty({ description: 'Decimal em texto, em %.' }) percentualReducaoCbs!: string;
  @ApiProperty() percentualReducaoIbsUf!: string;
  @ApiProperty() percentualReducaoIbsMun!: string;
  @ApiProperty() exigeGrupoDesoneracao!: boolean;
}

export class NbsOpcaoDto {
  @ApiProperty({ example: '115022000' }) codigo!: string;
  @ApiProperty() descricao!: string;
}

export class TributacaoNacionalOpcaoDto {
  @ApiProperty({ example: '010101', description: 'cTribNac, 6 dígitos.' }) codigo!: string;
  @ApiProperty({ example: 'Análise e desenvolvimento de sistemas.' }) descricao!: string;
}

export class TributacaoNacionalQuery {
  @ApiPropertyOptional({ description: 'Texto: prefixo do código ou parte da descrição, sem distinção de acento.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 500, type: Number })
  @Transform(comoInteiro)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}

export class ClassificacoesQuery {
  @ApiPropertyOptional({ example: '115022000', description: 'Só as classificações aplicáveis a este NBS.' })
  @IsOptional()
  @IsCodigoNumerico(9, 'nbs')
  nbs?: string;
}

export class NbsQuery {
  @ApiPropertyOptional({ description: 'Texto: prefixo do código ou parte da descrição.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ example: '000001', description: 'Só os NBS aplicáveis a este cClassTrib.' })
  @IsOptional()
  @IsCodigoNumerico(6, 'cClassTrib')
  cClassTrib?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 500, type: Number })
  @Transform(comoInteiro)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}


export class IndicadorOperacaoDto {
  @ApiProperty({ example: '100301', description: 'cIndOp, 6 dígitos.' }) codigo!: string;
  @ApiProperty({ nullable: true, type: String }) tipoOperacao!: string | null;
  @ApiProperty({ nullable: true, type: String }) caracteristicaFornecimento!: string | null;
  @ApiProperty({ nullable: true, type: String }) localFornecimento!: string | null;
  @ApiProperty({ nullable: true, type: String }) dispositivoLegal!: string | null;
  @ApiProperty({ nullable: true, type: String }) observacao!: string | null;
  @ApiProperty({ description: 'Usável em NF-e (indNFe).' }) indNFe!: boolean;
  @ApiProperty({ description: 'Usável em NFS-e (indNFSe).' }) indNFSe!: boolean;
  @ApiProperty({ description: 'Usável em NFS-e Via (indNFSeVia).' }) indNFSeVia!: boolean;
  @ApiProperty({ nullable: true, type: String, description: 'Local de incidência do IBS na NFS-e (NFSeLocIncidIBS).' }) localIncidenciaIbs!: string | null;
}
