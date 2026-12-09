import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { chamarJson } from './http.js';

/** Cliente HTTP da calculadora RTC do regime regular (sidecar da Receita). */
@Injectable()
export class CalculadoraRegularClient {
  private readonly baseUrl: string;

  constructor(config: ConfigService) {
    this.baseUrl = config.get('CALCULADORA_REGULAR_URL', 'http://localhost:8081/api');
  }

  /** No regime regular a versão fica em dados abertos (no Simples é /versao). */
  versao() {
    return chamarJson<Record<string, unknown>>('calculadora-regular', `${this.baseUrl}/calculadora/dados-abertos/versao`, {
      timeoutMs: 3_000,
    });
  }
}
