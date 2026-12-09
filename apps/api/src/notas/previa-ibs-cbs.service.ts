import { HttpException, Injectable, Logger } from '@nestjs/common';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import type { OperacaoNfseSimples, ResultadoSimples } from '../calculadoras/calculadora-simples.types.js';
import { ErroServicoExterno } from '../calculadoras/http.js';
import type { PrestadorDto } from '../prestadores/dto.js';
import type { ServicoDto } from '../servicos/dto.js';
import { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import type { PreviaIbsCbsDto } from './dto.js';

/** A partir de 1/1/2027 o Simples passa a recolher CBS e IBS; antes disso a calculadora recusa a NFS-e (VSN-015). */
export const PRIMEIRA_COMPETENCIA_COM_IBS_CBS = '2027-01-01';
export const MOTIVO_2026 = 'Em 2026 o Simples não recolhe IBS/CBS na NFS-e.';
const VERSAO_CALCULADORA = '3.0.0';

export type EntradaPrevia = {
  contaId: string;
  prestador: Pick<PrestadorDto, 'id' | 'atividadeSnPadrao' | 'regApTribSN' | 'opSimpNac'>;
  servico: Pick<ServicoDto, 'cAtivSN' | 'cClassTrib' | 'nbs' | 'tribISSQN'>;
  /** AAAA-MM-DD */
  competencia: string;
  valorServico: string;
  /** Só identifica a operação nos logs da calculadora. */
  referencia?: string;
};

const indisponivel = (competencia: string, motivo: string): PreviaIbsCbsDto => ({
  disponivel: false,
  motivo,
  competencia,
  baseCalculo: null,
  cbs: null,
  ibs: null,
  total: null,
});

/**
 * Prévia de IBS/CBS (F4.3): alíquotas efetivas da F3 + calculadora oficial do Simples. Informativa: nunca lança,
 * qualquer falha vira `disponivel: false` com o motivo. Nenhum valor é calculado aqui; tudo vem da calculadora.
 */
@Injectable()
export class PreviaIbsCbsService {
  private readonly log = new Logger(PreviaIbsCbsService.name);

  constructor(
    private readonly aliquotas: AliquotaEfetivaService,
    private readonly calculadora: CalculadoraSimplesClient,
  ) {}

  async calcular(e: EntradaPrevia): Promise<PreviaIbsCbsDto> {
    if (e.competencia < PRIMEIRA_COMPETENCIA_COM_IBS_CBS) return indisponivel(e.competencia, MOTIVO_2026);
    const cAtivSN = e.servico.cAtivSN ?? e.prestador.atividadeSnPadrao;
    if (cAtivSN === null || cAtivSN === undefined) {
      return indisponivel(e.competencia, 'Informe a atividade do Simples (cAtivSN) no Serviço ou no Prestador para calcular a prévia.');
    }

    let aliquotasEfetivas;
    try {
      aliquotasEfetivas = await this.aliquotas.obterAliquotasEfetivas(e.contaId, e.prestador.id, e.competencia.slice(0, 7));
    } catch (erro) {
      if (erro instanceof HttpException) return indisponivel(e.competencia, `Alíquota efetiva do Simples indisponível: ${erro.message}`);
      this.log.warn(`Alíquota efetiva falhou: ${(erro as Error).constructor.name}`);
      return indisponivel(e.competencia, 'Não foi possível obter a alíquota efetiva do Simples agora.');
    }
    if (!aliquotasEfetivas) return indisponivel(e.competencia, MOTIVO_2026);

    const operacao: OperacaoNfseSimples = {
      id: `previa-${e.referencia ?? 'simulacao'}`,
      versao: VERSAO_CALCULADORA,
      data: e.competencia,
      tpDoc: '91',
      opSimpNac: String(e.prestador.opSimpNac) as '3',
      regApIBSCBSSN: '1',
      regApTribSN: String(e.prestador.regApTribSN) as '1',
      aliquotasEfetivas,
      itens: [
        {
          numero: 1,
          cAtivSN: String(cAtivSN).padStart(2, '0'),
          cClassTrib: e.servico.cClassTrib,
          nbs: e.servico.nbs,
          baseCalculo: e.valorServico,
          tribISSQN: String(e.servico.tribISSQN) as '1',
          tpRetISSQN: '1',
        },
      ],
    };

    let r: ResultadoSimples;
    try {
      r = await this.calculadora.calcularNfse(operacao);
    } catch (erro) {
      if (erro instanceof ErroServicoExterno) {
        this.log.warn(`Calculadora do Simples respondeu HTTP ${erro.status}`);
        return indisponivel(e.competencia, `A calculadora oficial recusou o cálculo (HTTP ${erro.status}).`);
      }
      this.log.warn('Calculadora do Simples indisponível');
      return indisponivel(e.competencia, 'A calculadora oficial está indisponível no momento.');
    }

    const obj = r.objetos?.[0];
    const t = obj?.tribCalc;
    if (obj?.estadoItem !== 'CALCULADO' || !t || t.pCBSSN === undefined || t.vCBSSN === undefined) {
      const detalhe = obj?.motivoEstado?.descricao ?? obj?.erros?.[0]?.title ?? 'resultado sem os valores de CBS e IBS';
      return indisponivel(e.competencia, `A calculadora não calculou o item: ${detalhe}.`);
    }
    return {
      disponivel: true,
      motivo: null,
      competencia: e.competencia,
      baseCalculo: t.vBC,
      cbs: { aliquota: t.pCBSSN, valor: t.vCBSSN },
      ibs: { aliquota: t.pIBSSN ?? '0.00', valor: t.vIBSSN ?? '0.00' },
      total: t.totalItem,
    };
  }
}
