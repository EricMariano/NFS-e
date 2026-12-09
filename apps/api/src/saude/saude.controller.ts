import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { Publico } from '../auth/publico.decorator.js';
import { DB, type Db } from '../db/db.module.js';

type EstadoDependencia = { ok: boolean; detalhe?: string };

@Publico()
@Controller('saude')
export class SaudeController {
  constructor(
    private readonly simples: CalculadoraSimplesClient,
    private readonly regular: CalculadoraRegularClient,
    @Inject(DB) private readonly db: Db,
  ) {}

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
