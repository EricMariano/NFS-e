import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CalculadoraSimplesClient } from './calculadora-simples.client.js';
import type { OperacaoNfseSimples } from './calculadora-simples.types.js';

// Integração com o sidecar real; pulada se a calculadora do Simples não responder.
const URL_BASE = process.env.CALCULADORA_SIMPLES_URL ?? 'http://localhost:8082/api';

async function disponivel() {
  try {
    return (await fetch(`${URL_BASE}/versao`, { signal: AbortSignal.timeout(1_500) })).ok;
  } catch {
    return false;
  }
}

describe('calculadora do Simples (integração)', () => {
  let noAr = false;
  beforeAll(async () => {
    noAr = await disponivel();
  });

  const cliente = new CalculadoraSimplesClient(new ConfigService({ CALCULADORA_SIMPLES_URL: URL_BASE }));

  it('informa a versão da base', async (ctx) => {
    if (!noAr) ctx.skip();
    const versao = await cliente.versao();
    expect(versao).toHaveProperty('versaoDb');
  });

  it('calcula o exemplo de exemplos/ sem float nos valores', async (ctx) => {
    if (!noAr) ctx.skip();
    const caminho = resolve(process.cwd(), '../../exemplos/nfse-simples-dev-anexo-iii.json');
    const operacao = JSON.parse(readFileSync(caminho, 'utf8')) as OperacaoNfseSimples;
    const resultado = await cliente.calcularNfse(operacao);
    expect(resultado).toBeTruthy();
    // decimais voltam como texto (parseJsonDecimal), nunca como number fracionário
    const numerosFracionarios: unknown[] = [];
    JSON.stringify(resultado, (_k, v) => {
      if (typeof v === 'number' && !Number.isInteger(v)) numerosFracionarios.push(v);
      return v;
    });
    expect(numerosFracionarios).toEqual([]);
  });
});
