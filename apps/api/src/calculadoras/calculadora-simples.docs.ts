import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  AliquotasEfetivas,
  AnexoComIss,
  EstadoItem,
  ItemNfse,
  OperacaoNfseSimples,
  ParAliquotas,
  ResultadoSimples,
  TributosItem,
} from './calculadora-simples.types.js';

/**
 * Classes só para documentação OpenAPI do contrato da calculadora do Simples.
 * Não são usadas em runtime pela validação (o controller recebe o type alias);
 * os `implements` fazem o compilador acusar divergência em relação a `calculadora-simples.types.ts`.
 */

const DEC = { type: 'string', example: '1000.00', description: 'Decimal como texto.' } as const;
const ESTADOS: EstadoItem[] = ['CALCULADO', 'CALCULO_SIMULADO', 'NAO_CALCULADO', 'INCONSISTENCIA_ENTRADA', 'NAO_IMPLEMENTADO', 'FALHA_TECNICA'];

export class ParAliquotasDoc implements ParAliquotas {
  @ApiProperty(DEC) pCBSSN!: string;
  @ApiProperty({ ...DEC, required: false, nullable: true }) pIBSSN?: string | null;
}

export class AnexoComIssDoc extends ParAliquotasDoc implements AnexoComIss {
  @ApiProperty({ type: ParAliquotasDoc, required: false, nullable: true }) semRedistribuicaoISS?: ParAliquotasDoc | null;
}

export class AliquotasEfetivasDoc implements AliquotasEfetivas {
  @ApiProperty() fatorR!: boolean;
  @ApiProperty({ required: false }) impedimentoSublimite?: boolean;
  @ApiProperty({ type: ParAliquotasDoc, required: false }) anexoI?: ParAliquotasDoc;
  @ApiProperty({ type: ParAliquotasDoc, required: false }) anexoII?: ParAliquotasDoc;
  @ApiProperty({ type: AnexoComIssDoc, required: false }) anexoIII?: AnexoComIssDoc;
  @ApiProperty({ type: AnexoComIssDoc, required: false }) anexoIV?: AnexoComIssDoc;
  @ApiProperty({ type: AnexoComIssDoc, required: false }) anexoV?: AnexoComIssDoc;
}

export class ItemNfseDoc implements ItemNfse {
  @ApiProperty({ enum: [1] }) numero!: 1;
  @ApiProperty() cAtivSN!: string;
  @ApiProperty() cClassTrib!: string;
  @ApiProperty() nbs!: string;
  @ApiProperty(DEC) baseCalculo!: string;
  @ApiProperty({ enum: ['1', '2', '3', '4'], required: false, description: '1 tributável; 2 imunidade; 3 exportação; 4 não incidência.' })
  tribISSQN?: '1' | '2' | '3' | '4';
  @ApiProperty({ enum: ['1', '2', '3'], required: false, description: '1 não retido; 2 retido pelo tomador; 3 retido pelo intermediário.' })
  tpRetISSQN?: '1' | '2' | '3';
}

export class OperacaoNfseSimplesDoc implements OperacaoNfseSimples {
  @ApiProperty() id!: string;
  @ApiProperty() versao!: string;
  @ApiProperty() data!: string;
  @ApiProperty({ enum: ['91'] }) tpDoc!: '91';
  @ApiProperty({ enum: ['3', '4'], description: '3 = ME/EPP optante do Simples. MEI (2) está fora do escopo da calculadora.' })
  opSimpNac!: '3' | '4';
  @ApiProperty({ enum: ['1', '2', '3'] }) regApIBSCBSSN!: '1' | '2' | '3';
  @ApiProperty({ enum: ['1', '2', '3'] }) regApTribSN!: '1' | '2' | '3';
  @ApiProperty({ type: AliquotasEfetivasDoc }) aliquotasEfetivas!: AliquotasEfetivasDoc;
  @ApiProperty({ type: [ItemNfseDoc], minItems: 1, maxItems: 1 }) itens!: [ItemNfseDoc];
}

export class TributosItemDoc implements TributosItem {
  @ApiProperty(DEC) vRBSNitem!: string;
  @ApiProperty() tpRBSN!: number;
  @ApiProperty() tpRBSNDescricao!: string;
  @ApiProperty(DEC) vBC!: string;
  @ApiProperty({ ...DEC, required: false }) pIBSSN?: string;
  @ApiProperty({ ...DEC, required: false }) vIBSSN?: string;
  @ApiProperty({ ...DEC, required: false }) vIBSPendSusp?: string;
  @ApiProperty({ ...DEC, required: false }) pCBSSN?: string;
  @ApiProperty({ ...DEC, required: false }) vCBSSN?: string;
  @ApiProperty({ ...DEC, required: false }) vCBSPendSusp?: string;
  @ApiProperty(DEC) totalItem!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true, description: 'Memória de cálculo da calculadora (estrutura livre).' })
  memoriaCalculo?: unknown;
}

class ItemResolucaoDoc {
  @ApiProperty() numero!: number;
  @ApiProperty() cAtivSN!: string;
  @ApiProperty() anexoAplicado!: string;
  @ApiProperty() tipoAliquota!: string;
  @ApiProperty({ ...DEC, required: false }) pCBSSN?: string;
  @ApiProperty({ ...DEC, required: false }) pIBSSN?: string;
  @ApiProperty() motivo!: string;
}

class ResolucaoAliquotasDoc {
  @ApiProperty() fatorR!: boolean;
  @ApiProperty() indSublimite!: boolean;
  @ApiProperty({ type: [ItemResolucaoDoc] }) itens!: ItemResolucaoDoc[];
}

class MotivoEstadoDoc {
  @ApiProperty() codigo!: string;
  @ApiProperty() descricao!: string;
}

class ErroCalculoDoc {
  @ApiProperty() code!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ required: false }) pointer?: string;
  @ApiProperty({ required: false }) detail?: string;
}

class ObjetoResultadoDoc {
  @ApiProperty() nObj!: number;
  @ApiProperty({ enum: ESTADOS }) estadoItem!: EstadoItem;
  @ApiProperty({ type: MotivoEstadoDoc, required: false }) motivoEstado?: MotivoEstadoDoc;
  @ApiProperty({ type: TributosItemDoc, required: false }) tribCalc?: TributosItemDoc;
  @ApiProperty({ type: [ErroCalculoDoc], required: false }) erros?: ErroCalculoDoc[];
}

class TotalResultadoDoc {
  @ApiProperty(DEC) vRBSNtot!: string;
  @ApiProperty(DEC) vBC!: string;
  @ApiProperty(DEC) vIBSSNtot!: string;
  @ApiProperty(DEC) vCBSSNtot!: string;
  @ApiProperty(DEC) totalTributos!: string;
}

export class ResultadoSimplesDoc implements ResultadoSimples {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) oper!: Record<string, string>;
  @ApiProperty({ type: ResolucaoAliquotasDoc, required: false }) resolucaoAliquotas?: ResolucaoAliquotasDoc;
  @ApiProperty({ type: [ObjetoResultadoDoc] }) objetos!: ObjetoResultadoDoc[];
  @ApiProperty({ type: TotalResultadoDoc, required: false }) total?: TotalResultadoDoc;
}

/** Erro devolvido quando a calculadora oficial falha (HTTP 502). */
export class ErroServicoExternoDoc {
  @ApiProperty() servico!: string;
  @ApiProperty() status!: number;
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Corpo da resposta do serviço externo (JSON livre).' }) resposta!: unknown;
}
