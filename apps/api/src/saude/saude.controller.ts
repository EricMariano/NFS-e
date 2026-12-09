import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { Publico } from '../auth/publico.decorator.js';
import { DB, type Db } from '../db/db.module.js';

type EstadoDependencia = { ok: boolean; detalhe?: string };

class EstadoDependenciaDto implements EstadoDependencia {
  @ApiProperty() ok!: boolean;
  @ApiProperty({ required: false }) detalhe?: string;
}

class DependenciasDto {
  @ApiProperty({ type: EstadoDependenciaDto }) postgres!: EstadoDependenciaDto;
  @ApiProperty({ type: EstadoDependenciaDto }) 'calculadora-simples'!: EstadoDependenciaDto;
  @ApiProperty({ type: EstadoDependenciaDto }) 'calculadora-regular'!: EstadoDependenciaDto;
}

class SaudeDto {
  @ApiProperty({ enum: ['ok'] }) api!: 'ok';
  @ApiProperty({ type: DependenciasDto }) dependencias!: DependenciasDto;
}

@ApiTags('saude')
@Publico()
@Controller('saude')
export class SaudeController {
  constructor(
    private readonly simples: CalculadoraSimplesClient,
    private readonly regular: CalculadoraRegularClient,
    @Inject(DB) private readonly db: Db,
  ) {}

  @ApiOperation({ summary: 'Estado da API e de suas dependências.' })
  @ApiOkResponse({ type: SaudeDto })
  @Get()
  async verificar() {
    const [simples, regular, postgres] = await Promise.all([
      estado(() => this.simples.versao()),
      estado(() => this.regular.versao()),
      estado(() => this.db.execute(sql`select 1`)),
    ]);
    return {
      api: 'ok' as const,
      dependencias: { postgres, 'calculadora-simples': simples, 'calculadora-regular': regular },
    };
  }
}

async function estado(sonda: () => Promise<unknown>): Promise<EstadoDependencia> {
  try {
    await sonda();
    return { ok: true };
  } catch (e) {
    return { ok: false, detalhe: e instanceof Error ? e.message : String(e) };
  }
}
