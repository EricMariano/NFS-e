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

  /** Cálculo de IBS/CBS de uma NFS-e (tpDoc 91) pelo regime regular; de 2027 em diante exige `aliquotasNominais` no item. */
  calcularRegimeGeral(operacao: OperacaoRegimeGeral) {
    return chamarJson<ResultadoRegimeGeral>('calculadora-regular', `${this.baseUrl}/calculadora/regime-geral`, {
      method: 'POST',
      body: JSON.stringify(operacao),
      timeoutMs: 20_000,
    });
  }

  /** Base de cálculo de IBS/CBS da NFS-e (exclui o ISS no período de transição). */
  calcularBaseNfse(entrada: BaseCalculoNfseEntrada) {
    return chamarJson<{ baseCalculo: string | number }>('calculadora-regular', `${this.baseUrl}/calculadora/nfse/base-calculo`, {
      method: 'POST',
      body: JSON.stringify(entrada),
    });
  }

  private dadosAbertos<T>(caminho: string) {
    return chamarJson<T>('calculadora-regular', `${this.baseUrl}/calculadora/dados-abertos/${caminho}`, { timeoutMs: 20_000 });
  }
}

/** Alíquotas nominais em pontos percentuais, texto decimal. */
export type AliquotasNominais = { cbs: string; ibsEstadual: string; ibsMunicipal: string };

/** Payload mínimo de `POST /calculadora/regime-geral` para uma NFS-e (docs/pesquisa/simulador.md, seção 3.3). */
export type OperacaoRegimeGeral = {
  id: string;
  versao: string;
  dhFatoGerador: string;
  municipio: number;
  uf: string;
  tpDoc: 91;
  itens: [
    {
      numero: 1;
      nbs: string;
      cst: string;
      cClassTrib: string;
      baseCalculo: string;
      quantidade: 1;
      unidade: 'UN';
      aliquotasNominais?: AliquotasNominais;
    },
  ];
};

/** Recorte da resposta do regime regular que o simulador lê (decimais como texto). */
export type ResultadoRegimeGeral = {
  objetos: Array<{
    nObj: number;
    tribCalc?: {
      IBSCBS?: {
        CST?: string;
        cClassTrib?: string;
        gIBSCBS?: {
          vBC: string;
          vIBS: string;
          gCBS: { pCBS: string; vCBS: string };
          gIBSUF: { pIBSUF: string; vIBSUF: string };
          gIBSMun: { pIBSMun: string; vIBSMun: string };
        };
      };
    };
    calculoSimulado?: boolean;
  }>;
  total?: { tribCalc?: { IBSCBSTot?: { vBCIBSCBS?: string; gIBS?: { vIBS: string }; gCBS?: { vCBS: string } } } };
};

export type BaseCalculoNfseEntrada = { anoFatoGerador: number; valorServico: string; iss?: string };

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
