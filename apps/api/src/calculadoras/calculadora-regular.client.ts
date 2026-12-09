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

  /** Classificações tributárias de CBS/IBS vigentes na data (yyyy-MM-dd), de todos os tipos de DF-e. */
  classificacoesCbsIbs(data: string) {
    return this.dadosAbertos<ClassificacaoCalculadora[]>(`classificacoes-tributarias/cbs-ibs?data=${data}`);
  }

  /** Lista de NBS vigentes na data. */
  nbsLista(data: string) {
    return this.dadosAbertos<ItemCodigoDescricao[]>(`nbs/lista?data=${data}`);
  }

  /** NBS em que o cClassTrib se aplica (404 se o cClassTrib não existe na data). */
  nbsAplicaveis(cClassTrib: string, data: string) {
    return this.dadosAbertos<ItemCodigoDescricao[]>(`nbs-aplicaveis?cClassTrib=${encodeURIComponent(cClassTrib)}&data=${data}`);
  }

  /** cClassTrib aplicáveis a um NBS na data. */
  classificacoesPorNbs(nbs: string, data: string) {
    return this.dadosAbertos<string[]>(`classificacoes-tributarias/nbs?nbs=${encodeURIComponent(nbs)}&data=${data}`);
  }

  private dadosAbertos<T>(caminho: string) {
    return chamarJson<T>('calculadora-regular', `${this.baseUrl}/calculadora/dados-abertos/${caminho}`, { timeoutMs: 20_000 });
  }
}

export type ItemCodigoDescricao = { codigo: string; descricao: string };

/** Parte do retorno de `classificacoes-tributarias/cbs-ibs` que usamos (decimais chegam como texto, ver parseJsonDecimal). */
export type ClassificacaoCalculadora = {
  codigo: string;
  descricao: string;
  descricaoTratamentoTributario: string;
  exigeGrupoDesoneracao: boolean;
  percentualReducaoCbs: string | number;
  percentualReducaoIbsUf: string | number;
  percentualReducaoIbsMun: string | number;
  tiposDfeClassificacao: { sigla: string; tipo: number; descricao: string }[];
};
