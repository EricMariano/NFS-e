import { BadGatewayException, Inject, Injectable, Optional, UnprocessableEntityException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CalculadoraRegularClient, type AliquotasNominais, type ResultadoRegimeGeral } from '../calculadoras/calculadora-regular.client.js';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import type { AliquotasEfetivas, OperacaoNfseSimples, ResultadoSimples } from '../calculadoras/calculadora-simples.types.js';
import { ErroServicoExterno } from '../calculadoras/http.js';
import { PrestadoresService } from '../prestadores/prestadores.service.js';
import type { PrestadorDto } from '../prestadores/dto.js';
import { ServicosService } from '../servicos/servicos.service.js';
import type { ServicoDto } from '../servicos/dto.js';
import { AliquotaEfetivaService, para422 } from '../simples/aliquota-efetiva.service.js';
import { calcularAliquotaEfetiva, ErroAliquotaEfetiva, type MemoriaCalculo } from '../simples/aliquota-efetiva.js';
import { aliquotasDoAno, ALIQUOTAS_REFERENCIA, type TabelaAliquotasReferencia } from './aliquotas-referencia.js';
import type { CenarioDto, IdCenario, SimularDto, SimulacaoDto } from './dto.js';
import { dec, parcelasIbsCbsDoDas, parDoAnexo, percentualDeReceita, reais, valoresCenarioA, valoresCenarioB, valoresCenarioC, type Dec } from './simulador.js';
import { ufDoMunicipio } from './uf.js';

/** Token para trocar a tabela de alíquotas de referência (testes). */
export const TABELA_ALIQUOTAS_REFERENCIA = 'TABELA_ALIQUOTAS_REFERENCIA';

const AVISO_JANELA_OPCAO =
  'A opção pelo regime regular de IBS/CBS é semestral e irretratável: janela em setembro (efeitos em janeiro) e em março (efeitos em julho). Confirme prazos com o contador (Resolução CGSN 190/2026, a conferir no DOU).';
const AVISO_DEDUCAO_DAS = 'O DAS "por fora" é o DAS menos as parcelas de CBS e IBS da faixa (Res. CGSN 190, art. 22-A); a forma exata da dedução ainda precisa de confirmação.';
const AVISO_CREDITO_ARREDONDADO =
  'A calculadora do Simples arredonda a alíquota antes de aplicar: o IBS/CBS destacado (e o crédito do Tomador) pode diferir centavos da parcela exata dentro do DAS.';

type Calculo = { aliquotasEfetivas?: AliquotasEfetivas; memoria: MemoriaCalculo; avisos: string[] };

const mesAtualNoBrasil = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
const regra = (codigo: string, message: string) =>
  new UnprocessableEntityException({ statusCode: 422, codigo, message, error: 'Unprocessable Entity' });

/** Resumo legível da recusa (422/400) de uma calculadora. */
function descreverRecusa(servico: string, corpo: unknown): string {
  const c = (corpo ?? {}) as { detail?: string; title?: string; erros?: Array<{ code?: string; title?: string }>; errors?: Array<{ code?: string; title?: string }> };
  const lista = c.erros ?? c.errors;
  const texto = c.detail ?? c.title ?? (lista?.[0] ? `${lista[0].code ?? ''} ${lista[0].title ?? ''}`.trim() : undefined) ?? JSON.stringify(corpo ?? {}).slice(0, 300);
  return `A ${servico} recusou o cálculo: ${texto}`;
}

type Tentativa<T> = { ok: true; valor: T } | { ok: false; motivo: string };

/**
 * Simulador (F6.2): roda os cenários nas calculadoras oficiais e agrega. A alíquota efetiva do Simples é a
 * exceção da ADR 0001; todo valor de IBS/CBS e base de cálculo vem das calculadoras.
 */
@Injectable()
export class SimulacoesService {
  constructor(
    private readonly prestadores: PrestadoresService,
    private readonly servicos: ServicosService,
    private readonly aliquota: AliquotaEfetivaService,
    private readonly simples: CalculadoraSimplesClient,
    private readonly regular: CalculadoraRegularClient,
    @Optional() @Inject(TABELA_ALIQUOTAS_REFERENCIA) private readonly tabela: TabelaAliquotasReferencia = ALIQUOTAS_REFERENCIA,
  ) {}

  async simular(contaId: string, dto: SimularDto): Promise<SimulacaoDto> {
    const valorMensal = dec(dto.valorMensal);
    if (!valorMensal.gt(0)) throw regra('VALOR_INVALIDO', 'valorMensal deve ser maior que zero.');
    if ((dto.rbt12 === undefined) !== (dto.folha12 === undefined)) {
      throw regra('RBT12_E_FOLHA_JUNTOS', 'Informe rbt12 e folha12 juntos, ou nenhum dos dois (usa os movimentos lançados).');
    }
    const modoPreco = dto.modoPreco ?? 'preco_mais_tributo';

    const prestador = await this.prestadores.obter(contaId, dto.prestadorId);
    const servico = await this.servicos.obter(contaId, dto.servicoId);
    if (servico.prestadorId !== prestador.id) throw regra('SERVICO_DE_OUTRO_PRESTADOR', 'O serviço não pertence ao Prestador informado.');
    const cAtivNumero = servico.cAtivSN ?? prestador.atividadeSnPadrao;
    if (cAtivNumero === null) {
      throw regra('ATIVIDADE_SN_AUSENTE', 'Informe a atividade do Simples (cAtivSN) no serviço ou no cadastro do Prestador.');
    }
    const cAtivSN = String(cAtivNumero).padStart(2, '0');

    const competencia = dto.competencia ?? mesAtualNoBrasil();
    const ano = Number(competencia.slice(0, 4));
    const competencia2026 = ano === 2026 ? competencia : '2026-12';
    const competencia2027 = ano >= 2027 ? competencia : '2027-01';

    const manual = dto.rbt12 !== undefined && dto.folha12 !== undefined ? { rbt12: dto.rbt12, folha12: dto.folha12 } : undefined;
    const calcular = (comp: string) => this.aliquotaEfetiva(contaId, prestador.id, comp, cAtivSN, manual);
    const calculo2026 = await calcular(competencia2026);
    const calculo2027 = await calcular(competencia2027);

    const avisosGerais = [...new Set([...calculo2027.avisos, AVISO_JANELA_OPCAO])];
    if (manual) avisosGerais.unshift('RBT12 e folha informadas à mão: o cálculo usa uma série mensal sintética coerente com esses totais.');
    const avisosServico = servico.confirmado ? [] : ['A classificação do serviço ainda não foi confirmada; o simulador usa o NBS e o cClassTrib como estão.'];

    const cenarios: CenarioDto[] = [
      this.cenarioA(valorMensal, competencia2026, calculo2026),
      ...(await this.cenariosDe2027({ valorMensal, competencia: competencia2027, calculo: calculo2027, prestador, servico, cAtivSN, creditoCompras: dto.creditoComprasPrestador })),
    ];
    for (const c of cenarios) c.avisos.unshift(...avisosServico);

    const anexo2027 = calculo2027.memoria.anexoAplicado;
    return {
      valorMensal: reais(valorMensal),
      meta: {
        fonteAliquotaEfetiva: manual ? 'manual' : 'movimentos',
        competencia2026,
        competencia2027,
        rbt12: calculo2027.memoria.rbt12 === null ? null : reais(dec(calculo2027.memoria.rbt12)),
        fatorR: calculo2027.memoria.fatorR.atingeLimite,
        anexo: anexo2027,
        modoPreco,
        avisos: avisosGerais,
      },
      cenarios,
    };
  }

  /**
   * Alíquota efetiva da competência. Com RBT12 e folha informadas à mão, chama o módulo puro com uma série
   * sintética (todo o total no primeiro mês da janela): é a forma mais simples de reaproveitar o cálculo
   * da ADR 0001 sem lançar movimentos.
   */
  private async aliquotaEfetiva(contaId: string, prestadorId: string, competencia: string, cAtivSN: string, manual?: { rbt12: string; folha12: string }): Promise<Calculo> {
    if (!manual) return this.aliquota.calcular(contaId, prestadorId, competencia, cAtivSN);
    try {
      const vazio = calcularAliquotaEfetiva({ competencia, receitaMensal: {}, folhaMensal: {}, cAtivSN });
      const mes = vazio.memoria.janela?.meses[0];
      if (!mes) throw new Error('Janela da RBT12 indisponível para a competência.');
      const r = calcularAliquotaEfetiva({ competencia, receitaMensal: { [mes]: manual.rbt12 }, folhaMensal: { [mes]: manual.folha12 }, cAtivSN });
      const avisos = [...r.memoria.avisos];
      if (!r.aliquotasEfetivas) avisos.push('Em 2026 o Simples ainda não recolhe CBS e IBS: não há alíquotas para a calculadora.');
      return { ...r, avisos };
    } catch (e) {
      if (e instanceof ErroAliquotaEfetiva) throw para422(e);
      throw e;
    }
  }

  private anexoOuErro(memoria: MemoriaCalculo): string {
    if (!memoria.anexoAplicado) throw regra('ANEXO_INDEFINIDO', 'A atividade do serviço não define o anexo do Simples (atividade 90 ou desconhecida).');
    return memoria.anexoAplicado;
  }

  private cenarioA(valorMensal: Dec, competencia: string, calculo: Calculo): CenarioDto {
    const anexo = this.anexoOuErro(calculo.memoria);
    const efetiva = dec(calculo.memoria.anexos[anexo as 'I'].aliquotaEfetiva);
    const das = percentualDeReceita(valorMensal, efetiva);
    return {
      id: 'A',
      nome: '2026: Simples como hoje',
      explicacao: 'Em 2026 o Simples não paga IBS e CBS. Você paga só o DAS, e o seu cliente não tem crédito de IBS/CBS.',
      ano: 2026,
      competencia,
      disponivel: true,
      motivoIndisponivel: null,
      aConfirmarComContador: false,
      valores: valoresCenarioA({ valorMensal, das }),
      aliquotas: null,
      avisos: ['Em 2026 as alíquotas de teste de IBS/CBS não se aplicam ao optante do Simples (LC 214/2025, art. 348, III, "c"). Nenhuma calculadora foi consultada.', ...calculo.avisos],
      auditoria: { anexo, aliquotaEfetivaPp: efetiva.toFixed(), regraJanela: calculo.memoria.regraJanela },
    };
  }

  private async cenariosDe2027(e: {
    valorMensal: Dec;
    competencia: string;
    calculo: Calculo;
    prestador: PrestadorDto;
    servico: ServicoDto;
    cAtivSN: string;
    creditoCompras?: string;
  }): Promise<CenarioDto[]> {
    const { valorMensal, competencia, calculo, prestador, servico } = e;
    const ano = Number(competencia.slice(0, 4));
    const anexo = this.anexoOuErro(calculo.memoria);
    const efetiva = dec(calculo.memoria.anexos[anexo as 'I'].aliquotaEfetiva);
    const das = percentualDeReceita(valorMensal, efetiva);
    const creditoCompras = e.creditoCompras === undefined ? undefined : dec(e.creditoCompras);
    const par = calculo.aliquotasEfetivas ? parDoAnexo(calculo.aliquotasEfetivas, anexo, prestador.regApTribSN) : undefined;
    const base = { ano, competencia, aConfirmarComContador: false, valores: null, aliquotas: null, auditoria: {} };
    const indisponivel = (id: IdCenario, nome: string, explicacao: string, motivo: string, extra: Partial<CenarioDto> = {}): CenarioDto => ({
      ...base, id, nome, explicacao, disponivel: false, motivoIndisponivel: motivo, avisos: [], ...extra,
    });

    // B: Simples por dentro
    const nomeB = '2027: Simples com IBS/CBS por dentro';
    const explicacaoB = 'O IBS e a CBS continuam dentro do DAS. O seu cliente aproveita como crédito só a parte de IBS/CBS que o Simples cobra.';
    let cenarioB: CenarioDto;
    if (!calculo.aliquotasEfetivas || !par) {
      cenarioB = indisponivel('B', nomeB, explicacaoB, 'Sem alíquotas efetivas de CBS/IBS para a competência.');
    } else {
      const tentativa = await this.chamar<ResultadoSimples>('calculadora do Simples', () =>
        this.simples.calcularNfse(this.operacaoSimples(e.competencia, calculo.aliquotasEfetivas!, prestador, servico, e.cAtivSN, valorMensal)),
      );
      if (!tentativa.ok) cenarioB = indisponivel('B', nomeB, explicacaoB, tentativa.motivo);
      else {
        const obj = tentativa.valor.objetos[0];
        const t = obj?.tribCalc;
        if (!obj || obj.estadoItem !== 'CALCULADO' || !t) {
          cenarioB = indisponivel('B', nomeB, explicacaoB, `A calculadora do Simples não calculou o item (estado ${obj?.estadoItem ?? 'ausente'}${obj?.motivoEstado ? `: ${obj.motivoEstado.descricao}` : ''}).`, {
            auditoria: { estadoItem: obj?.estadoItem, motivoEstado: obj?.motivoEstado, erros: obj?.erros },
          });
        } else {
          const vCBS = dec(t.vCBSSN);
          const vIBS = dec(t.vIBSSN);
          cenarioB = {
            ...base, id: 'B', nome: nomeB, explicacao: explicacaoB, disponivel: true, motivoIndisponivel: null,
            valores: valoresCenarioB({ valorMensal, das, vCBS, vIBS }),
            aliquotas: { origem: 'calculadora-simples', cbs: t.pCBSSN, ibs: t.pIBSSN },
            avisos: [AVISO_CREDITO_ARREDONDADO, ...(creditoCompras ? ['Por dentro não há crédito das compras do Prestador (LC 214/2025, art. 47, § 9º, I): o valor informado não foi considerado.'] : [])],
            auditoria: {
              estadoItem: obj.estadoItem, pCBSSN: t.pCBSSN, vCBSSN: t.vCBSSN, pIBSSN: t.pIBSSN, vIBSSN: t.vIBSSN, totalItem: t.totalItem,
              anexoAplicado: tentativa.valor.resolucaoAliquotas?.itens[0]?.anexoAplicado, tipoAliquota: tentativa.valor.resolucaoAliquotas?.itens[0]?.tipoAliquota,
              aliquotaEfetivaPp: efetiva.toFixed(),
            },
          };
        }
      }
    }

    // C e C': IBS/CBS por fora
    const nomeC = '2027: IBS/CBS por fora (regime regular)';
    const explicacaoC = 'Você opta por apurar IBS e CBS no regime regular. Seu DAS cai pelas parcelas de IBS/CBS, o tributo é somado ao preço e o seu cliente aproveita o crédito integral.';
    const nomeCx = "2027: IBS/CBS por fora, com o ISS fora da base";
    const explicacaoCx = 'Igual ao anterior, mas supondo que o ISS do Simples sai da base de cálculo do IBS/CBS (LC 214/2025, art. 12, § 2º, V). Esta hipótese precisa ser confirmada com o seu contador.';
    const ref = aliquotasDoAno(ano, this.tabela);
    if (!ref) {
      const motivo = `Não há alíquotas de IBS/CBS de referência configuradas para ${ano}.`;
      return [cenarioB, indisponivel('C', nomeC, explicacaoC, motivo), indisponivel('C_ISS_FORA_DA_BASE', nomeCx, explicacaoCx, motivo, { aConfirmarComContador: true })];
    }
    const aliquotasNominais: AliquotasNominais = { cbs: ref.cbs, ibsEstadual: ref.ibsEstadual, ibsMunicipal: ref.ibsMunicipal };
    const usadas: CenarioDto['aliquotas'] = {
      origem: 'aliquotas-referencia', cbs: ref.cbs, ibs: dec(ref.ibsEstadual).plus(ref.ibsMunicipal).toFixed(), ibsEstadual: ref.ibsEstadual, ibsMunicipal: ref.ibsMunicipal, status: ref.status, fonte: ref.fonte,
    };
    const avisosRef = ref.status === 'nao_fixada' ? ['Alíquota ainda não fixada: o valor de IBS/CBS "por fora" usa a alíquota de referência e pode mudar quando o Senado fixar a CBS.'] : [];
    const parcelasSn = par ? parcelasIbsCbsDoDas(valorMensal, par) : undefined;
    const avisosC = [...avisosRef, AVISO_DEDUCAO_DAS, 'O crédito das compras do Prestador é só o valor que você informou; nenhuma calculadora o calcula.'];

    const rodarPorFora = async (id: IdCenario, nome: string, explicacao: string, baseCalculo: Dec, avisosExtra: string[], auditoriaExtra: Record<string, unknown>, confirmar: boolean): Promise<CenarioDto> => {
      if (!parcelasSn) return indisponivel(id, nome, explicacao, 'Sem alíquotas efetivas de CBS/IBS para a competência.', { aConfirmarComContador: confirmar });
      const uf = ufDoMunicipio(prestador.codigoMunicipio);
      if (!uf) return indisponivel(id, nome, explicacao, 'Não foi possível identificar a UF pelo código do município do Prestador.', { aConfirmarComContador: confirmar });
      const tentativa = await this.chamar<ResultadoRegimeGeral>('calculadora do regime regular', () =>
        this.regular.calcularRegimeGeral({
          id: randomUUID().replaceAll('-', ''),
          versao: '1.0.0',
          dhFatoGerador: `${competencia}-15T10:00:00-03:00`,
          municipio: Number(prestador.codigoMunicipio),
          uf,
          tpDoc: 91,
          itens: [{ numero: 1, nbs: servico.nbs, cst: servico.cst, cClassTrib: servico.cClassTrib, baseCalculo: reais(baseCalculo), quantidade: 1, unidade: 'UN', aliquotasNominais }],
        }),
      );
      if (!tentativa.ok) return indisponivel(id, nome, explicacao, tentativa.motivo, { aConfirmarComContador: confirmar, aliquotas: usadas });
      const g = tentativa.valor.objetos[0]?.tribCalc?.IBSCBS?.gIBSCBS;
      const tot = tentativa.valor.total?.tribCalc?.IBSCBSTot;
      const vCBS = dec(tot?.gCBS?.vCBS ?? g?.gCBS.vCBS);
      const vIBS = dec(tot?.gIBS?.vIBS ?? g?.vIBS);
      const simulado = tentativa.valor.objetos[0]?.calculoSimulado === true;
      return {
        ...base, id, nome, explicacao, disponivel: true, motivoIndisponivel: null, aConfirmarComContador: confirmar,
        valores: valoresCenarioC({ valorMensal, das, parcelasSn, vCBS, vIBS, creditoCompras }),
        aliquotas: usadas,
        avisos: [...avisosC, ...avisosExtra, ...(simulado ? ['A calculadora marcou o cálculo como simulado (alíquotas informadas pelo produto, não as do banco dela).'] : [])],
        auditoria: {
          ...auditoriaExtra, vBC: g?.vBC ?? tot?.vBCIBSCBS, pCBS: g?.gCBS.pCBS, vCBS: vCBS.toFixed(2), pIBSUF: g?.gIBSUF.pIBSUF, vIBSUF: g?.gIBSUF.vIBSUF,
          pIBSMun: g?.gIBSMun.pIBSMun, vIBSMun: g?.gIBSMun.vIBSMun, vIBS: vIBS.toFixed(2), calculoSimulado: simulado, aliquotaEfetivaPp: efetiva.toFixed(), parcelasIbsCbsNoDas: reais(parcelasSn),
        },
      };
    };

    const cenarioC = await rodarPorFora('C', nomeC, explicacaoC, valorMensal, [], {}, false);

    // C': base sem o ISS (a base vem da calculadora; o ISS é a parcela da alíquota efetiva)
    const issPp = calculo.memoria.anexos[anexo as 'I'].parcelas.ISS;
    let cenarioCx: CenarioDto;
    if (issPp === undefined) {
      cenarioCx = indisponivel('C_ISS_FORA_DA_BASE', nomeCx, explicacaoCx, `O anexo ${anexo} não tem parcela de ISS na competência (${competencia}).`, { aConfirmarComContador: true, aliquotas: usadas });
    } else {
      const iss = percentualDeReceita(valorMensal, dec(issPp));
      const baseNfse = await this.chamar<{ baseCalculo: string | number }>('calculadora do regime regular', () =>
        this.regular.calcularBaseNfse({ anoFatoGerador: ano, valorServico: reais(valorMensal), iss: reais(iss) }),
      );
      cenarioCx = !baseNfse.ok
        ? indisponivel('C_ISS_FORA_DA_BASE', nomeCx, explicacaoCx, baseNfse.motivo, { aConfirmarComContador: true, aliquotas: usadas })
        : await rodarPorFora('C_ISS_FORA_DA_BASE', nomeCx, explicacaoCx, dec(baseNfse.valor.baseCalculo), ['A variação "ISS fora da base" é uma hipótese: confirme com o contador antes de usar.'], {
            issDoSimples: reais(iss), baseCalculo: String(baseNfse.valor.baseCalculo),
          }, true);
    }
    return [cenarioB, cenarioC, cenarioCx];
  }

  private operacaoSimples(competencia: string, aliquotasEfetivas: AliquotasEfetivas, prestador: PrestadorDto, servico: ServicoDto, cAtivSN: string, valorMensal: Dec): OperacaoNfseSimples {
    return {
      id: randomUUID().replaceAll('-', ''),
      versao: '3.0.0',
      data: `${competencia}-15`,
      tpDoc: '91',
      opSimpNac: '3',
      regApIBSCBSSN: '1',
      regApTribSN: String(prestador.regApTribSN) as '1' | '2' | '3',
      aliquotasEfetivas,
      itens: [{ numero: 1, cAtivSN, cClassTrib: servico.cClassTrib, nbs: servico.nbs, baseCalculo: reais(valorMensal), tribISSQN: String(servico.tribISSQN) as '1', tpRetISSQN: '1' }],
    };
  }

  /** Recusa da calculadora (400/422) deixa o cenário indisponível; falha de rede ou 5xx vira 502. */
  private async chamar<T>(nome: string, f: () => Promise<T>): Promise<Tentativa<T>> {
    try {
      return { ok: true, valor: await f() };
    } catch (e) {
      if (e instanceof ErroServicoExterno) {
        if (e.status === 400 || e.status === 422) return { ok: false, motivo: descreverRecusa(nome, e.corpo) };
        throw new BadGatewayException({ servico: e.servico, status: e.status });
      }
      if (e instanceof TypeError || (e as Error)?.name === 'TimeoutError') throw new BadGatewayException({ servico: nome, status: 0 });
      throw e;
    }
  }
}
