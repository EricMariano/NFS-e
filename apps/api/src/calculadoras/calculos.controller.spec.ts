import { BadGatewayException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { CalculadoraSimplesClient } from './calculadora-simples.client.js';
import { CalculosController } from './calculos.controller.js';
import { EXEMPLO_NFSE_DEV } from './exemplo-nfse.js';
import { ErroServicoExterno } from './http.js';

function criar(calcularNfse: (...args: never[]) => unknown) {
  const cliente = { calcularNfse: vi.fn(calcularNfse) } as unknown as CalculadoraSimplesClient;
  return { controller: new CalculosController(cliente), calcularNfse: cliente.calcularNfse as ReturnType<typeof vi.fn> };
}

describe('CalculosController', () => {
  it('repassa o resultado da calculadora sem alterar', async () => {
    const resultado = { total: '1.00' };
    const { controller, calcularNfse } = criar(async () => resultado);
    await expect(controller.calcular(EXEMPLO_NFSE_DEV)).resolves.toBe(resultado);
    expect(calcularNfse).toHaveBeenCalledWith(EXEMPLO_NFSE_DEV);
  });

  it('exemplo usa a operação de exemplo', async () => {
    const { controller, calcularNfse } = criar(async () => ({}));
    await controller.exemplo();
    expect(calcularNfse).toHaveBeenCalledWith(EXEMPLO_NFSE_DEV);
  });

  it('erro do serviço externo vira 502 com serviço, status e resposta', async () => {
    const { controller } = criar(async () => {
      throw new ErroServicoExterno('calculadora-simples', 422, { erro: 'x' });
    });
    const erro = await controller.calcular(EXEMPLO_NFSE_DEV).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(BadGatewayException);
    const e = erro as BadGatewayException;
    expect(e.getStatus()).toBe(502);
    expect(e.getResponse()).toMatchObject({ servico: 'calculadora-simples', status: 422, resposta: { erro: 'x' } });
  });

  it('erros que não são do serviço externo são propagados', async () => {
    const { controller } = criar(async () => {
      throw new TypeError('falha local');
    });
    await expect(controller.calcular(EXEMPLO_NFSE_DEV)).rejects.toBeInstanceOf(TypeError);
  });
});
