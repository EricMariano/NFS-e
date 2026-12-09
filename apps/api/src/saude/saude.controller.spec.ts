import { describe, expect, it, vi } from 'vitest';
import type { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import type { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import type { Db } from '../db/db.module.js';
import { SaudeController } from './saude.controller.js';

const calc = { versao: vi.fn(async () => ({})) };

function criar(execute: () => Promise<unknown>) {
  return new SaudeController(
    calc as unknown as CalculadoraSimplesClient,
    calc as unknown as CalculadoraRegularClient,
    { execute } as unknown as Db,
  );
}

describe('SaudeController', () => {
  it('inclui o Postgres como dependência ok', async () => {
    const r = await criar(async () => ({ rows: [] })).verificar();
    expect(r.dependencias.postgres).toEqual({ ok: true });
  });

  it('Postgres fora do ar aparece com detalhe, sem derrubar a rota', async () => {
    const r = await criar(async () => {
      throw new Error('conexão recusada');
    }).verificar();
    expect(r.dependencias.postgres).toEqual({ ok: false, detalhe: 'conexão recusada' });
    expect(r.dependencias['calculadora-simples']).toEqual({ ok: true });
  });
});
