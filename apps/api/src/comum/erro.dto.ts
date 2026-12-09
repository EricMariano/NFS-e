import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Corpo dos erros 4xx da API (formato do Nest, com `codigo` nos 422 de regra de negócio). */
export class ErroApiDto {
  @ApiProperty({ type: Number, example: 422 }) statusCode!: number;
  @ApiProperty({ oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: 'Texto em português; lista nos erros de validação (400).' })
  message!: string | string[];
  @ApiPropertyOptional({ type: String, example: 'Unprocessable Entity' }) error?: string;
  @ApiPropertyOptional({ type: String, example: 'SERVICO_NAO_CONFIRMADO', description: 'Código estável de regra de negócio (422): ex. VENCIDO, CNPJ_DIVERGENTE, SERVICO_NAO_CONFIRMADO.' })
  codigo?: string;
}
