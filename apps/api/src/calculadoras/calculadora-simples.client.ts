import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { chamarJson } from './http.js';
import type { OperacaoNfseSimples, ResultadoSimples } from './calculadora-simples.types.js';

/** Cliente HTTP da calculadora RTC do Simples Nacional (sidecar da Receita). */
@Injectable()
export class CalculadoraSimplesClient {
  private readonly baseUrl: string;

  constructor(config: ConfigService) {
    this.baseUrl = config.get('CALCULADORA_SIMPLES_URL', 'http://localhost:8082/api');
  }

  versao() {
    return chamarJson<Record<string, unknown>>('calculadora-simples', `${this.baseUrl}/versao`, {
      timeoutMs: 3_000,
    });
  }

  /** NFS-e só é aceita no endpoint não assistido (tpDoc 91, um item). */
  calcularNfse(operacao: OperacaoNfseSimples) {
    return chamarJson<ResultadoSimples>(
      'calculadora-simples',
      `${this.baseUrl}/calculadora/observabilidade/simples-nacional/nao-assistido`,
      { method: 'POST', body: JSON.stringify(operacao) },
    );
  }
}
