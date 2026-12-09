import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { apenasDigitos, normalizarCnpj } from '../comum/documentos.js';
import { IsCnpj, IsDataIso, IsMunicipioIbge } from '../comum/validadores.js';

export const ANEXOS = ['I', 'II', 'III', 'IV', 'V'] as const;
/** Códigos de atividade do Simples (cAtvSN) da NT 009: ver docs/pesquisa/emissao-nfse-nacional.md. */
export const ATIVIDADES_SN = [7, 8, 9, 10, 11, 12, 13, 14, 90] as const;

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Texto opcional: vazio vira null.
const aparaOuNulo = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
const comoCnpj = ({ value }: { value: unknown }) => (typeof value === 'string' ? normalizarCnpj(value) : value);
const soDigitos = ({ value }: { value: unknown }) => (typeof value === 'string' ? apenasDigitos(value) : value);

export class CriarPrestadorDto {
  @ApiProperty({ example: '12345678000195', description: 'CNPJ numérico ou alfanumérico; aceita máscara e minúsculas, é guardado com 14 caracteres [0-9A-Z].' })
  @Transform(comoCnpj)
  @IsCnpj()
  cnpj!: string;

  @ApiProperty({ minLength: 2, maxLength: 150 })
  @Transform(aparar)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  razaoSocial!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 150 })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  nomeFantasia?: string | null;

  @ApiProperty({ example: '3550308', description: 'Município do endereço no cadastro CNPJ, código IBGE de 7 dígitos (cLocEmi da DPS).' })
  @Transform(soDigitos)
  @IsMunicipioIbge()
  codigoMunicipio!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 30, description: 'Só se o Prestador tiver cadastro no município emissor.' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  inscricaoMunicipal?: string | null;

  @ApiProperty({ format: 'email', maxLength: 254 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: ANEXOS, example: 'III', description: 'Anexo padrão do Simples (LC 123/2006).' })
  @IsIn(ANEXOS)
  anexoPadrao!: (typeof ANEXOS)[number];

  @ApiPropertyOptional({
    type: Number,
    enum: ATIVIDADES_SN,
    nullable: true,
    description: 'Atividade do Simples padrão (cAtvSN: 7, 8, 9, 10 a 14, 90); cada serviço pode sobrescrever.',
  })
  @IsOptional()
  @IsIn(ATIVIDADES_SN)
  atividadeSnPadrao?: (typeof ATIVIDADES_SN)[number] | null;

  @ApiPropertyOptional({ type: Number, enum: [1, 2, 3], default: 1, description: 'regApTribSN: 1 = federais e ISSQN pelo Simples; 2 = ISSQN pela NFS-e (legislação municipal); 3 = ambos fora do Simples.' })
  @IsOptional()
  @IsInt()
  @IsIn([1, 2, 3])
  regApTribSN?: 1 | 2 | 3;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 49999, description: 'Série da DPS das notas novas (1 a 49999, emissão com aplicativo próprio; padrão 1). Cada série tem numeração própria, a partir de 1.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(49999)
  serieDps?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: '2024-03-15',
    description: 'Data de abertura do CNPJ (início de atividade). Só importa para empresas com até 13 meses de atividade: muda o cálculo do RBT12.',
  })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsDataIso()
  dataInicioAtividade?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true, description: 'Data da opção pelo Simples Nacional (informativa).' })
  @Transform(aparaOuNulo)
  @IsOptional()
  @IsDataIso()
  dataOpcaoSimples?: string | null;
}

/** O CNPJ não muda: identifica o Prestador e o certificado. */
export class AtualizarPrestadorDto extends PartialType(OmitType(CriarPrestadorDto, ['cnpj'] as const)) {}

export class PrestadorDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() cnpj!: string;
  @ApiProperty() razaoSocial!: string;
  @ApiProperty({ nullable: true, type: String }) nomeFantasia!: string | null;
  @ApiProperty() codigoMunicipio!: string;
  @ApiProperty({ nullable: true, type: String }) inscricaoMunicipal!: string | null;
  @ApiProperty() email!: string;
  @ApiProperty({ type: Number, enum: [3], description: 'opSimpNac: 3 = ME/EPP.' }) opSimpNac!: 3;
  @ApiProperty({ type: Number, enum: [1, 2, 3] }) regApTribSN!: number;
  @ApiProperty({ enum: ANEXOS }) anexoPadrao!: string;
  @ApiProperty({ nullable: true, type: Number }) atividadeSnPadrao!: number | null;
  @ApiProperty({ type: Number, minimum: 1, maximum: 49999, description: 'Série da DPS das notas novas.' }) serieDps!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date' }) dataInicioAtividade!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date' }) dataOpcaoSimples!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Preenchido no upload do certificado.' }) certificadoId!: string | null;
  @ApiProperty({ nullable: true, type: String }) certificadoTitular!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) certificadoValidoAte!: string | null;
  @ApiProperty({ format: 'date-time' }) criadoEm!: string;
  @ApiProperty({ format: 'date-time' }) atualizadoEm!: string;
}

export class IdParams {
  @IsUUID() id!: string;
}

/** Campo de texto do multipart de upload do certificado (o arquivo vai em `arquivo`, lido pelo multer). */
export class EnviarCertificadoDto {
  @ApiProperty({ format: 'password', maxLength: 256, description: 'Senha do arquivo; repassada ao emissor e nunca guardada nem registrada na API.' })
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  senha!: string;
}

/** Só para o OpenAPI: forma completa do multipart. */
export class EnviarCertificadoMultipartDto extends EnviarCertificadoDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'PKCS#12 (.pfx/.p12) do certificado A1, até 256 KB.' })
  arquivo!: unknown;
}
