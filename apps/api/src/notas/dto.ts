import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PrestadorDto } from '../prestadores/dto.js';
import { ServicoDto } from '../servicos/dto.js';
import { TomadorDto } from '../tomadores/dto.js';
import { ORIGENS_NOTA, STATUS_NOTA } from '../db/schema.js';

export type StatusNota = (typeof STATUS_NOTA)[number];
export type OrigemNota = (typeof ORIGENS_NOTA)[number];

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const aparaOuNulo = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? undefined : v;
};
const comoInteiro = ({ value }: { value: unknown }) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value);

export class CriarNotaDto {
  @ApiProperty({ format: 'uuid', description: 'Prestador da conta, com certificado A1 válido.' })
  @IsUUID()
  prestadorId!: string;

  @ApiProperty({ format: 'uuid', description: 'Tomador da conta; não pode ser o próprio Prestador (E0202).' })
  @IsUUID()
  tomadorId!: string;

  @ApiProperty({ format: 'uuid', description: 'Serviço do Prestador, com a classificação confirmada.' })
  @IsUUID()
  servicoId!: string;

  @ApiProperty({ example: '2026-12-01', description: 'Competência (dCompet): data da prestação, AAAA-MM-DD, não futura.' })
  @Transform(aparar)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'competencia deve estar no formato AAAA-MM-DD.' })
  competencia!: string;

  @ApiProperty({ type: String, example: '1500.00', description: 'Valor do serviço em reais, texto decimal com ponto, no máximo 2 casas, maior que zero.' })
  @Transform(aparar)
  @IsString()
  @MaxLength(18)
  valorServico!: string;

  @ApiPropertyOptional({ type: String, minLength: 3, maxLength: 1000, description: 'Descrição do serviço nesta nota (xDescServ). Sem valor, usa a descrição do Serviço.' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  descricao?: string;
}

export class ListarNotasQuery {
  @ApiPropertyOptional({ enum: STATUS_NOTA })
  @IsOptional()
  @IsIn(STATUS_NOTA)
  status?: StatusNota;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  prestadorId?: string;

  @ApiPropertyOptional({ example: '2026-12', description: 'Mês da competência, AAAA-MM.' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'competencia deve estar no formato AAAA-MM.' })
  competencia?: string;

  @ApiPropertyOptional({ type: Number, minimum: 1, default: 1 })
  @Transform(comoInteiro)
  @IsOptional()
  @IsInt()
  @Min(1)
  pagina?: number;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 20 })
  @Transform(comoInteiro)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limite?: number;
}

export class TributoPreviaDto {
  @ApiProperty({ type: String, example: '2.22', description: 'Alíquota efetiva aplicada pela calculadora, em %.' }) aliquota!: string;
  @ApiProperty({ type: String, example: '33.30', description: 'Valor em reais.' }) valor!: string;
}

/** Prévia de IBS/CBS de uma NFS-e do Simples: informativa; o valor oficial vem na NFS-e devolvida pela Sefin. */
export class PreviaIbsCbsDto {
  @ApiProperty({ description: 'false quando não há prévia; o motivo vem em `motivo`.' }) disponivel!: boolean;
  @ApiProperty({ type: String, nullable: true, example: 'Em 2026 o Simples não recolhe IBS/CBS na NFS-e.', description: 'Por que não há prévia (null quando disponível).' }) motivo!: string | null;
  @ApiProperty({ example: '2027-03-15', description: 'Competência usada no cálculo.' }) competencia!: string;
  @ApiProperty({ type: String, nullable: true, example: '1500.00' }) baseCalculo!: string | null;
  @ApiProperty({ type: TributoPreviaDto, nullable: true }) cbs!: TributoPreviaDto | null;
  @ApiProperty({ type: TributoPreviaDto, nullable: true }) ibs!: TributoPreviaDto | null;
  @ApiProperty({ type: String, nullable: true, example: '33.75', description: 'CBS + IBS em reais.' }) total!: string | null;
}

export class NotaIdParams {
  @IsUUID() id!: string;
}

export class ErroSefinDto {
  @ApiProperty({ type: String, example: 'E0014' }) codigo!: string;
  @ApiProperty({ type: String }) descricao!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) complemento?: string | null;
}

export class NotaDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) prestadorId!: string;
  @ApiProperty({ format: 'uuid' }) tomadorId!: string;
  @ApiProperty({ format: 'uuid' }) servicoId!: string;
  @ApiProperty({ example: '2026-12-01', description: 'dCompet, AAAA-MM-DD.' }) competencia!: string;
  @ApiProperty({ type: String, example: '1500.00' }) valorServico!: string;
  @ApiProperty() descricao!: string;
  @ApiProperty({ format: 'date-time', description: 'dhEmi da DPS, fixado na criação.' }) dhEmi!: string;
  @ApiProperty({ type: Number }) serie!: number;
  @ApiProperty({ type: Number, description: 'nDPS (sem zeros à esquerda).' }) numero!: number;
  @ApiProperty({ example: 'DPS355030821234567800019500001000000000000001', description: 'Id da DPS (45 posições): idempotência da emissão.' }) idDps!: string;
  @ApiProperty({ enum: STATUS_NOTA }) status!: StatusNota;
  @ApiProperty({ enum: ORIGENS_NOTA }) origem!: OrigemNota;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) recorrenciaId!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Competência da recorrência, AAAA-MM-DD.' }) recorrenciaCompetencia!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Chave de acesso da NFS-e (50 posições), depois de emitida.' }) chaveAcesso!: string | null;
  @ApiProperty({ type: String, nullable: true }) numeroNfse!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Chave do objeto do XML no bucket (ADR 0006).' }) chaveObjeto!: string | null;
  @ApiProperty({ type: String, nullable: true }) sha256!: string | null;
  @ApiProperty({ type: ErroSefinDto, isArray: true, nullable: true, description: 'Erros da Sefin na rejeição.' }) errosSefin!: ErroSefinDto[] | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true, description: 'Valores de IBS/CBS lidos do XML oficial da NFS-e.' }) ibsCbsOficial!: Record<string, unknown> | null;
  @ApiProperty({ type: PreviaIbsCbsDto, nullable: true, description: 'Prévia de IBS/CBS calculada pela calculadora, antes da emissão (ou o motivo de não haver).' }) ibsCbsPrevia!: PreviaIbsCbsDto | null;
  @ApiProperty({ format: 'date-time' }) criadoEm!: string;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) emitidaEm!: string | null;
}

/** Item da lista: a nota com o nome do Tomador (da fotografia). */
export class NotaListaDto extends NotaDto {
  @ApiProperty({ description: 'Nome do Tomador no momento da criação da nota.' }) tomadorNome!: string;
}

export class FotografiaNotaDto {
  @ApiProperty({ type: PrestadorDto }) prestador!: PrestadorDto;
  @ApiProperty({ type: TomadorDto }) tomador!: TomadorDto;
  @ApiProperty({ type: ServicoDto }) servico!: ServicoDto;
}

export class NotaDetalheDto extends NotaDto {
  @ApiProperty({ type: FotografiaNotaDto, description: 'Dados de Prestador, Tomador e Serviço no momento da criação; editar o cadastro depois não os muda.' })
  fotografia!: FotografiaNotaDto;
}

export class PaginaNotasDto {
  @ApiProperty({ type: NotaListaDto, isArray: true }) itens!: NotaListaDto[];
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: Number }) pagina!: number;
  @ApiProperty({ type: Number }) limite!: number;
}
