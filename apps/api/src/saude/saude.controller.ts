import { Controller, Get } from '@nestjs/common';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';

type EstadoDependencia = { ok: boolean; detalhe?: string };

@Controller('saude')
export class SaudeController {
  constructor(
    private readonly simples: CalculadoraSimplesClient,
    private readonly regular: CalculadoraRegularClient,
  ) {}

  @Get()
  async verificar() {
    const [simples, regular] = await Promise.all([
      estado(() => this.simples.versao()),
      estado(() => this.regular.versao()),
    ]);
    return {
      api: 'ok' as const,
      dependencias: { 'calculadora-simples': simples, 'calculadora-regular': regular },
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
