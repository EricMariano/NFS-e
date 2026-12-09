import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { apenasDigitos, normalizarCnpj } from '../comum/documentos.js';
import { IsCnpj, IsCpf, IsMunicipioIbge } from '../comum/validadores.js';

export const TIPOS_TOMADOR = ['pj', 'pf', 'exterior'] as const;
export type TipoTomador = (typeof TIPOS_TOMADOR)[number];

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Texto opcional: vazio vira null.
const aparaOuNulo = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
const soDigitos = ({ value }: { value: unknown }) => (typeof value === 'string' ? apenasDigitos(value) : value);
const soDigitosOuNulo = ({ value }: { value: unknown }) => (typeof value === 'string' ? apenasDigitos(value) || null : value);
const comoCnpj = ({ value }: { value: unknown }) => (typeof value === 'string' ? normalizarCnpj(value) : value);
const maiusculo = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

export class EnderecoNacionalDto {
  @ApiProperty({ example: '3304557', description: 'Município IBGE, 7 dígitos (cMun).' })
  @Transform(soDigitos)
  @IsMunicipioIbge()
  municipio!: string;

  @ApiProperty({ example: '20040020', description: 'CEP, 8 dígitos; aceita máscara.' })
  @Transform(soDigitos)
  @Matches(/^\d{8}$/, { message: 'cep deve ter 8 dígitos.' })
  cep!: string;
}

export class EnderecoExteriorDto {
  @ApiProperty({ example: 'US', description: 'País ISO 3166 alfa-2, diferente de BR (cPais).' })
  @Transform(maiusculo)
  @Matches(/^(?!BR$)[A-Z]{2}$/, { message: 'pais deve ser ISO 3166 alfa-2 (duas letras), diferente de BR.' })
  pais!: string;

  @ApiProperty({ maxLength: 11, description: 'Código postal (cEndPost).' })
  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(11)
  codigoPostal!: string;

  @ApiProperty({ maxLength: 60 })
  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  cidade!: string;

  @ApiProperty({ maxLength: 60, description: 'Estado, província ou região (xEstProvReg).' })
  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  estadoProvinciaRegiao!: string;
}

/** Informe `nacional` ou `exterior`, nunca os dois (o tipo do Tomador decide qual). */
export class EnderecoDto {
  @ApiProperty({ maxLength: 255 })
  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  logradouro!: string;

  @ApiProperty({ maxLength: 60 })
  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  numero!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 156 })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MaxLength(156)
  complemento?: string | null;

  @ApiProperty({ maxLength: 60 })
  @Transform(aparar)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  bairro!: string;

  @ApiPropertyOptional({ type: EnderecoNacionalDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => EnderecoNacionalDto)
  nacional?: EnderecoNacionalDto | null;

  @ApiPropertyOptional({ type: EnderecoExteriorDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => EnderecoExteriorDto)
  exterior?: EnderecoExteriorDto | null;
}

export class CriarTomadorDto {
  @ApiProperty({
    enum: TIPOS_TOMADOR,
    description: 'pj: CNPJ nacional (endereço nacional obrigatório). pf: CPF (endereço nacional opcional). exterior: NIF ou motivo de não ter, e endereço no exterior obrigatório.',
  })
  @IsIn(TIPOS_TOMADOR)
  tipo!: TipoTomador;

  @ApiPropertyOptional({ type: String, nullable: true, example: '12ABC34501DE35', description: 'Só no tipo pj. CNPJ numérico ou alfanumérico; aceita máscara e minúsculas.' })
  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : comoCnpj({ value })))
  @IsOptional()
  @IsCnpj()
  cnpj?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '52998224725', description: 'Só no tipo pf; aceita máscara.' })
  @Transform(soDigitosOuNulo)
  @IsOptional()
  @IsCpf()
  cpf?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 1, maxLength: 40, description: 'Só no tipo exterior: número de identificação fiscal. Exclusivo com `motivoSemNif`.' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  nif?: string | null;

  @ApiPropertyOptional({ type: Number, enum: [1, 2], nullable: true, description: 'Só no tipo exterior, no lugar do NIF (cNaoNIF): 1 = dispensado do NIF, 2 = não exigência do NIF. 0 é rejeitado pela Sefin.' })
  @IsOptional()
  @IsInt()
  @IsIn([1, 2])
  motivoSemNif?: 1 | 2 | null;

  @ApiProperty({ minLength: 2, maxLength: 300, description: 'Nome ou razão social (xNome).' })
  @Transform(aparar)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  nome!: string;

  @ApiPropertyOptional({ type: String, nullable: true, format: 'email', maxLength: 80 })
  @Transform(({ value }) => {
    const v = aparaOuNulo({ value });
    return typeof v === 'string' ? v.toLowerCase() : v;
  })
  @IsOptional()
  @IsEmail()
  @MaxLength(80)
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1133334444', description: 'De 6 a 20 dígitos; aceita máscara.' })
  @Transform(soDigitosOuNulo)
  @IsOptional()
  @Matches(/^\d{6,20}$/, { message: 'telefone deve ter de 6 a 20 dígitos.' })
  telefone?: string | null;

  @ApiPropertyOptional({ type: EnderecoDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => EnderecoDto)
  endereco?: EnderecoDto | null;
}

/** O tipo não muda; os demais campos substituem os atuais (null limpa os opcionais). `endereco` é substituído por inteiro. */
export class AtualizarTomadorDto extends PartialType(OmitType(CriarTomadorDto, ['tipo'] as const)) {}

export class TomadorDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: TIPOS_TOMADOR }) tipo!: TipoTomador;
  @ApiProperty({ nullable: true, type: String }) cnpj!: string | null;
  @ApiProperty({ nullable: true, type: String }) cpf!: string | null;
  @ApiProperty({ nullable: true, type: String }) nif!: string | null;
  @ApiProperty({ nullable: true, type: Number, enum: [1, 2] }) motivoSemNif!: number | null;
  @ApiProperty() nome!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ nullable: true, type: String }) telefone!: string | null;
  @ApiProperty({ type: EnderecoDto, nullable: true }) endereco!: EnderecoDto | null;
  @ApiProperty({ format: 'date-time' }) criadoEm!: string;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
}

export class ListarTomadoresQuery {
  @ApiPropertyOptional({ enum: TIPOS_TOMADOR })
  @IsOptional()
  @IsIn(TIPOS_TOMADOR)
  tipo?: TipoTomador;
}

export class TomadorIdParams {
  @IsUUID() id!: string;
}
