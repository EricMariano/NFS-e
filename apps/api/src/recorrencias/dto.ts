import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { NotaDetalheDto } from '../notas/dto.js';

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const aparaOuNulo = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
const comoInteiro = ({ value }: { value: unknown }) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value);

const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;

export class CriarRecorrenciaDto {
  @ApiProperty({ format: 'uuid', description: 'Prestador da conta, com certificado A1 válido no dia da geração.' })
  @IsUUID()
  prestadorId!: string;

  @ApiProperty({ format: 'uuid', description: 'Tomador da conta; não pode ser o próprio Prestador (E0202).' })
  @IsUUID()
  tomadorId!: string;

  @ApiProperty({ format: 'uuid', description: 'Serviço do mesmo Prestador, com a classificação confirmada no dia da geração.' })
  @IsUUID()
  servicoId!: string;

  @ApiProperty({ type: String, example: '1500.00', description: 'Valor mensal em reais, texto decimal com ponto, no máximo 2 casas, maior que zero.' })
  @Transform(aparar)
  @IsString()
  @MaxLength(18)
  valorServico!: string;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 3, maxLength: 1000, description: 'Descrição do serviço nas notas geradas (xDescServ). Sem valor, usa a descrição do Serviço.' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  descricao?: string | null;

  @ApiProperty({
    type: Number, minimum: 1, maximum: 28, example: 5,
    description: 'Dia do mês em que a nota é emitida, de 1 a 28. Não aceita 29, 30 e 31 porque esses dias não existem em todos os meses (fevereiro): a nota ficaria sem gerar em alguns meses. Quem quer o fim do mês usa 28.',
  })
  @Transform(comoInteiro)
  @IsInt()
  @Min(1)
  @Max(28)
  diaEmissao!: number;

  @ApiProperty({ example: '2027-01', description: 'Primeira competência (AAAA-MM) em que a nota é gerada.' })
  @Transform(aparar)
  @Matches(COMPETENCIA, { message: 'inicio deve estar no formato AAAA-MM.' })
  inicio!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2027-12', description: 'Última competência (AAAA-MM), inclusive; não pode ser anterior ao início. Sem valor, não tem fim.' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @Matches(COMPETENCIA, { message: 'fim deve estar no formato AAAA-MM.' })
  fim?: string | null;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Recorrência desativada não gera notas.' })
  @IsOptional()
  @IsBoolean()
  ativa?: boolean;
}

/** Atualização parcial; `null` em `descricao` e `fim` limpa o campo. */
export class AtualizarRecorrenciaDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() prestadorId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() tomadorId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() servicoId?: string;

  @ApiPropertyOptional({ type: String, example: '1500.00' })
  @Transform(aparar)
  @IsOptional()
  @IsString()
  @MaxLength(18)
  valorServico?: string;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 3, maxLength: 1000 })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  descricao?: string | null;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 28, description: 'De 1 a 28 (29 a 31 não existem em todos os meses).' })
  @Transform(comoInteiro)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  diaEmissao?: number;

  @ApiPropertyOptional({ example: '2027-01' })
  @Transform(aparar)
  @IsOptional()
  @Matches(COMPETENCIA, { message: 'inicio deve estar no formato AAAA-MM.' })
  inicio?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2027-12' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @Matches(COMPETENCIA, { message: 'fim deve estar no formato AAAA-MM.' })
  fim?: string | null;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  ativa?: boolean;
}

export class ListarRecorrenciasQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  prestadorId?: string;
}

export class RecorrenciaIdParams {
  @IsUUID() id!: string;
}

export class RecorrenciaDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) prestadorId!: string;
  @ApiProperty({ format: 'uuid' }) tomadorId!: string;
  @ApiProperty({ format: 'uuid' }) servicoId!: string;
  @ApiProperty({ type: String, example: '1500.00' }) valorServico!: string;
  @ApiProperty({ type: String, nullable: true }) descricao!: string | null;
  @ApiProperty({ type: Number, minimum: 1, maximum: 28 }) diaEmissao!: number;
  @ApiProperty({ example: '2027-01' }) inicio!: string;
  @ApiProperty({ type: String, nullable: true, example: '2027-12' }) fim!: string | null;
  @ApiProperty() ativa!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Última tentativa de geração que falhou ou gerou nota (a que não achou nada a fazer não conta).' }) ultimaExecucao!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Motivo da falha da última geração; null se deu certo.' }) ultimoErro!: string | null;
  @ApiProperty({ format: 'date-time' }) criadoEm!: string;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
}

export class GerarAgoraDto {
  @ApiProperty({ description: 'true se esta chamada criou a nota; false se a competência atual já tinha nota.' }) criada!: boolean;
  @ApiProperty({ type: NotaDetalheDto, description: 'A nota da competência atual.' }) nota!: NotaDetalheDto;
}
