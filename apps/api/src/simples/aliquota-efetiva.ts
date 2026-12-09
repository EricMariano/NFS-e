/**
 * Alíquota efetiva do Simples Nacional (F3.2, ADR 0001). Módulo puro: sem Nest, sem banco.
 * Especificação: docs/pesquisa/aliquota-efetiva-simples.md.
 *
 *   aliqEfetiva = (RBT12 × nominal − PD) / RBT12
 *   percentual do tributo = aliqEfetiva × repartição (pp); CBS e IBS vão para a calculadora.
 */
import { Decimal } from 'decimal.js';
import type { AliquotasEfetivas, ParAliquotas } from '../calculadoras/calculadora-simples.types.js';
import {
  type Anexo,
  LIMITES_RBT12,
  type Partilha,
  TABELAS_2026,
  TABELAS_2027_EM_DIANTE,
  type TetoIss,
} from './tabelas.js';

// 40 dígitos, sem quantizar no meio do cálculo.
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
type Dec = InstanceType<typeof D>;

/** Modo de arredondamento do texto enviado à calculadora (a calculadora oficial usa HALF_EVEN). Única definição. */
const MODO_ARREDONDAMENTO_SAIDA = Decimal.ROUND_HALF_EVEN;
/** A calculadora aceita até 34 casas e usa todas (pesquisa, seção 3.5): não se arredonda antes de mandar. */
const CASAS_SAIDA_CALCULADORA = 34;
/** Casas das alíquotas na memória de cálculo (só apresentação). */
const CASAS_MEMORIA = 10;

const LIMITE_FATOR_R = new D('0.28');
const SUBLIMITE_MVP = new D('3600000.00');
const LIMITE_EPP = new D('4800000.00');
const ANEXOS: Anexo[] = ['I', 'II', 'III', 'IV', 'V'];

export type CodigoErroAliquotaEfetiva = 'FORA_DO_ESCOPO' | 'ACIMA_DO_LIMITE_EPP' | 'ENTRADA_INVALIDA';

/** Erro tipado do cálculo: o chamador decide a resposta pelo `codigo`. */
export class ErroAliquotaEfetiva extends Error {
  constructor(
    readonly codigo: CodigoErroAliquotaEfetiva,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroAliquotaEfetiva';
  }
}

export type EntradaAliquotaEfetiva = {
  /** Período de apuração, AAAA-MM. */
  competencia: string;
  /** Receita bruta (mercado interno) por mês, AAAA-MM → decimal em texto. Mês ausente vale 0. */
  receitaMensal: Record<string, string>;
  /** Folha de salários por mês (regime de caixa), AAAA-MM → decimal em texto. Mês ausente vale 0. */
  folhaMensal: Record<string, string>;
  /** Data de início de atividade (inscrição no CNPJ), AAAA-MM-DD; omitir se já passou do 13º mês. */
  dataInicioAtividade?: string;
  /** Atividade do serviço (cAtivSN), só para informar o anexo aplicado na memória. */
  cAtivSN?: string;
};

export type DetalheAnexo = {
  faixa: number;
  aliquotaNominal: string;
  parcelaDeduzir: string;
  /** Alíquota efetiva, em pontos percentuais. */
  aliquotaEfetiva: string;
  /** Percentual de cada tributo, em pontos percentuais (com redistribuição do ISS). */
  parcelas: Record<string, string>;
  /** Só quando o teto do ISS atua: percentual de cada tributo sem o excedente do ISS. */
  parcelasSemRedistribuicao?: Record<string, string>;
  tetoIssAplicado: boolean;
};

export type MemoriaCalculo = {
  competencia: string;
  /** Regra da janela: até 2026 (12 meses anteriores ao PA) ou a partir de 2027 (antecedentes ao mês anterior). */
  regraJanela: 'ate-2026' | 'a-partir-de-2027';
  periodoTabela: string;
  /** Meses somados para RBT12 e folha; `null` nos dois primeiros meses de atividade em 2027+. */
  janela: { inicio: string; fim: string; meses: string[] } | null;
  mesesSemLancamento: string[];
  inicioAtividade: { mesDeAtividade: number; regra: string } | null;
  /** Soma da receita nos meses da janela, antes de proporcionalizar. */
  receitaSomada: string | null;
  /** RBT12 usada para a faixa; `null` quando não há RBT12 (1º e 2º mês de atividade em 2027+). */
  rbt12: string | null;
  folhaSomada: string | null;
  fatorR: { razao: string; razaoTruncada: string; limite: string; atingeLimite: boolean; regra: string };
  faixa: number;
  anexoAplicado: string | null;
  anexos: Record<Anexo, DetalheAnexo>;
  avisos: string[];
};

export type ResultadoAliquotaEfetiva = {
  competencia: string;
  /** Pronto para a calculadora; ausente em 2026 (o Simples ainda não paga CBS/IBS, a calculadora recusa). */
  aliquotasEfetivas?: AliquotasEfetivas;
  memoria: MemoriaCalculo;
};

// ---------- meses ----------

const RE_COMPETENCIA = /^(\d{4})-(0[1-9]|1[0-2])$/;

function indiceMes(competencia: string): number {
  const m = RE_COMPETENCIA.exec(competencia);
  if (!m) throw new ErroAliquotaEfetiva('ENTRADA_INVALIDA', `Competência inválida: ${competencia} (esperado AAAA-MM).`);
  return Number(m[1]) * 12 + Number(m[2]) - 1;
}

function nomeMes(indice: number): string {
  const ano = Math.floor(indice / 12);
  return `${ano}-${String((indice % 12) + 1).padStart(2, '0')}`;
}

function decimalEntrada(texto: string, onde: string): Dec {
  let valor: Dec;
  try {
    valor = new D(texto);
  } catch {
    throw new ErroAliquotaEfetiva('ENTRADA_INVALIDA', `Valor inválido em ${onde}.`);
  }
  if (!valor.isFinite() || valor.isNegative()) {
    throw new ErroAliquotaEfetiva('ENTRADA_INVALIDA', `Valor inválido em ${onde}: deve ser decimal não negativo.`);
  }
  return valor;
}

function validarMapa(mapa: Record<string, string>, nome: string): Map<number, Dec> {
  const saida = new Map<number, Dec>();
  for (const [mes, valor] of Object.entries(mapa)) {
    saida.set(indiceMes(mes), decimalEntrada(valor, `${nome}[${mes}]`));
  }
  return saida;
}

// ---------- tabelas por período ----------

function periodoTabela(ano: number): string {
  if (ano <= 2026) return '2026';
  if (ano <= 2028) return '2027-2028';
  if (ano <= 2032) return String(ano);
  return '2033+';
}

type TabelaResolvida = {
  aliquotas: string[][];
  partilha: Partilha;
  teto?: TetoIss;
};

function resolverTabela(anexo: Anexo, periodo: string): TabelaResolvida {
  if (periodo === '2026') {
    const t = TABELAS_2026[anexo];
    return { aliquotas: t.aliquotas, partilha: t.partilha, teto: t.tetoISS };
  }
  const t = TABELAS_2027_EM_DIANTE[anexo];
  const chaveAliquotas = periodo === '2027-2028' ? '2027-2028' : '2029+';
  return { aliquotas: t.aliquotas[chaveAliquotas], partilha: t.partilha[periodo], teto: t.tetoISS?.[periodo] };
}

function faixaDaRbt12(rbt12: Dec): number {
  for (let i = 0; i < LIMITES_RBT12.length; i++) {
    if (rbt12.lte(LIMITES_RBT12[i])) return i + 1;
  }
  return LIMITES_RBT12.length + 1;
}

// ---------- cálculo por anexo ----------

function calcularAnexo(anexo: Anexo, periodo: string, faixa: number, rbt12: Dec | null): { detalhe: DetalheAnexo; brutos: Record<string, Dec>; brutosSem?: Record<string, Dec> } {
  const tabela = resolverTabela(anexo, periodo);
  const [nominalTxt, pdTxt] = tabela.aliquotas[faixa - 1];
  const nominal = new D(nominalTxt);
  const pd = new D(pdTxt);
  // Sem RBT12 (início de atividade) a 1ª faixa tem PD zero: efetiva = nominal. RBT12 = 0 usa 1 (manual do PGDAS-D 8.1).
  const base = rbt12 === null ? null : rbt12.isZero() ? new D(1) : rbt12;
  const efetiva = base === null ? nominal : base.times(nominal.div(100)).minus(pd).div(base).times(100);

  const { colunas, faixas } = tabela.partilha;
  const linha = faixas[faixa - 1];
  const parcelas: Record<string, Dec> = {};
  const parcelasSem: Record<string, Dec> = {};
  let tetoAplicado = false;
  const teto = tabela.teto;
  const issBruto = (() => {
    const i = colunas.indexOf('ISS');
    return i >= 0 && linha[i] !== null ? efetiva.times(linha[i] as string).div(100) : null;
  })();
  if (teto && faixa === teto.faixa && issBruto !== null && efetiva.gt(teto.limiteAliquotaEfetiva)) tetoAplicado = true;

  colunas.forEach((tributo, i) => {
    const peso = linha[i];
    if (peso === null) return;
    const normal = efetiva.times(peso).div(100);
    parcelasSem[tributo] = normal;
    if (tetoAplicado && teto) {
      if (tributo === 'ISS') parcelas[tributo] = new D(teto.tetoPercentual);
      else parcelas[tributo] = efetiva.minus(teto.tetoPercentual).times(teto.pesosExcedente[tributo]).div(100);
    } else {
      parcelas[tributo] = normal;
    }
  });

  const texto = (r: Record<string, Dec>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, apresentar(v)]));
  const detalhe: DetalheAnexo = {
    faixa,
    aliquotaNominal: nominalTxt,
    parcelaDeduzir: pdTxt,
    aliquotaEfetiva: apresentar(efetiva),
    parcelas: texto(parcelas),
    tetoIssAplicado: tetoAplicado,
  };
  if (tetoAplicado) detalhe.parcelasSemRedistribuicao = texto(parcelasSem);
  return { detalhe, brutos: parcelas, brutosSem: tetoAplicado ? parcelasSem : undefined };
}

function apresentar(valor: Dec): string {
  return valor.toDecimalPlaces(CASAS_MEMORIA, Decimal.ROUND_HALF_EVEN).toFixed();
}

/** Texto para a calculadora: todas as casas que ela aceita, sem zeros à direita. */
export function formatarParaCalculadora(valor: Dec | string): string {
  return new D(valor).toDecimalPlaces(CASAS_SAIDA_CALCULADORA, MODO_ARREDONDAMENTO_SAIDA).toFixed();
}

// ---------- RBT12, folha e fator R ----------

type Janela = { meses: number[]; divisor: number; regra: string } | null;

function escolherJanela(pa: number, ano: number, inicio: number | null): { janela: Janela; mesDeAtividade: number | null; regraInicio: string | null } {
  const novaRegra = ano >= 2027;
  const mesDeAtividade = inicio === null ? null : pa - inicio + 1;
  const faixaMeses = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);

  if (novaRegra) {
    if (mesDeAtividade !== null && mesDeAtividade <= 2) {
      return { janela: null, mesDeAtividade, regraInicio: '1º e 2º mês de atividade: sem RBT12, 1ª faixa e fator r de 0,28 (Res. CGSN 190, art. 22, § 4º)' };
    }
    if (mesDeAtividade !== null && mesDeAtividade <= 13) {
      return {
        janela: { meses: faixaMeses(inicio as number, pa - 2), divisor: mesDeAtividade - 2, regra: 'RBT12 = soma / (NMIA − 2) × 12 (P&R 5.4.2)' },
        mesDeAtividade,
        regraInicio: `${mesDeAtividade}º mês de atividade: RBT12 proporcional`,
      };
    }
    return { janela: { meses: faixaMeses(pa - 13, pa - 2), divisor: 12, regra: '12 meses antecedentes ao mês anterior ao PA' }, mesDeAtividade, regraInicio: null };
  }

  // Até 2026 (LC 123, art. 18, § 2º)
  if (mesDeAtividade !== null && mesDeAtividade <= 12) {
    if (mesDeAtividade === 1) {
      return { janela: { meses: [pa], divisor: 1, regra: 'receita do próprio mês × 12' }, mesDeAtividade, regraInicio: '1º mês de atividade: RBT12 = receita do mês × 12' };
    }
    return {
      janela: { meses: faixaMeses(inicio as number, pa - 1), divisor: mesDeAtividade - 1, regra: 'média da receita dos meses anteriores × 12' },
      mesDeAtividade,
      regraInicio: `${mesDeAtividade}º mês de atividade: RBT12 = média dos meses anteriores × 12`,
    };
  }
  return { janela: { meses: faixaMeses(pa - 12, pa - 1), divisor: 12, regra: '12 meses anteriores ao PA' }, mesDeAtividade, regraInicio: null };
}

function fatorR(fs: Dec, rbt: Dec): { razao: Dec; truncada: Dec; atinge: boolean; regra: string } {
  // Bordas do manual do PGDAS-D 8.2.1 (vigente até 2026; NÃO CONFIRMADO para 2027, pendência 2 da pesquisa).
  if (rbt.isZero()) {
    const razao = fs.isZero() ? new D('0.01') : new D('0.28');
    return { razao, truncada: razao, atinge: razao.gte(LIMITE_FATOR_R), regra: 'RBT12 zero: folha zero dá 0,01; folha positiva dá 0,28' };
  }
  if (fs.isZero()) {
    const razao = new D('0.01');
    return { razao, truncada: razao, atinge: false, regra: 'folha zero com receita positiva: 0,01' };
  }
  const razao = fs.div(rbt);
  const truncada = razao.toDecimalPlaces(2, Decimal.ROUND_DOWN);
  return { razao, truncada, atinge: truncada.gte(LIMITE_FATOR_R), regra: 'folha / receita, truncado em 2 casas, comparado com 0,28' };
}

const ANEXO_POR_ATIVIDADE: Record<string, Anexo | null> = {
  '01': 'I', '02': 'I', '03': 'II', '04': 'II', '05': 'III', '06': 'III', '07': 'III', '08': 'III',
  '10': 'III', '11': 'III', '12': 'III', '13': 'IV', '14': 'IV', '90': null,
};

function anexoAplicado(cAtivSN: string | undefined, atingeFatorR: boolean): string | null {
  if (!cAtivSN) return null;
  if (cAtivSN === '09') return atingeFatorR ? 'III' : 'V';
  return ANEXO_POR_ATIVIDADE[cAtivSN] ?? null;
}

// ---------- API ----------

export function calcularAliquotaEfetiva(entrada: EntradaAliquotaEfetiva): ResultadoAliquotaEfetiva {
  const pa = indiceMes(entrada.competencia);
  const ano = Math.floor(pa / 12);
  if (ano < 2018) {
    throw new ErroAliquotaEfetiva('ENTRADA_INVALIDA', 'Competência anterior a 2018: sem tabelas.');
  }
  const receita = validarMapa(entrada.receitaMensal, 'receitaMensal');
  const folha = validarMapa(entrada.folhaMensal, 'folhaMensal');

  let inicio: number | null = null;
  if (entrada.dataInicioAtividade !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.dataInicioAtividade)) {
      throw new ErroAliquotaEfetiva('ENTRADA_INVALIDA', 'dataInicioAtividade deve ser AAAA-MM-DD.');
    }
    inicio = indiceMes(entrada.dataInicioAtividade.slice(0, 7));
    if (inicio > pa) {
      throw new ErroAliquotaEfetiva('ENTRADA_INVALIDA', 'A competência é anterior ao início de atividade.');
    }
  }

  const periodo = periodoTabela(ano);
  const { janela, mesDeAtividade, regraInicio } = escolherJanela(pa, ano, inicio);
  const avisos: string[] = [];
  const mesesSemLancamento: string[] = [];

  let rbt12: Dec | null = null;
  let receitaSomada: Dec | null = null;
  let folhaSomada: Dec | null = null;
  let razaoFator: ReturnType<typeof fatorR>;

  if (janela === null) {
    // 1º e 2º mês de atividade em 2027+
    razaoFator = { razao: LIMITE_FATOR_R, truncada: LIMITE_FATOR_R, atinge: true, regra: '1º e 2º mês de atividade: fator r = 0,28' };
  } else {
    // Meses antes do início de atividade não contam (nem entram na lista de meses sem lançamento).
    const meses = inicio === null ? janela.meses : janela.meses.filter((m) => m >= inicio);
    receitaSomada = new D(0);
    folhaSomada = new D(0);
    for (const m of meses) {
      const r = receita.get(m);
      if (r === undefined) mesesSemLancamento.push(nomeMes(m));
      receitaSomada = receitaSomada.plus(r ?? 0);
      folhaSomada = folhaSomada.plus(folha.get(m) ?? 0);
    }
    rbt12 = receitaSomada.div(janela.divisor).times(12);
    razaoFator = fatorR(folhaSomada, receitaSomada);
    if (mesDeAtividade !== null && ano <= 2026 && mesDeAtividade <= 12) {
      avisos.push('Fator R no início de atividade em 2026: razão folha/receita dos mesmos meses (regra não confirmada na pesquisa).');
    }
  }

  const faixa = rbt12 === null ? 1 : faixaDaRbt12(rbt12);
  if (rbt12 !== null && rbt12.gt(LIMITE_EPP)) {
    throw new ErroAliquotaEfetiva('ACIMA_DO_LIMITE_EPP', `RBT12 de ${rbt12.toFixed(2)} acima do limite de R$ 4.800.000,00 do Simples Nacional.`);
  }
  if (rbt12 !== null && rbt12.gt(SUBLIMITE_MVP)) {
    throw new ErroAliquotaEfetiva('FORA_DO_ESCOPO', `RBT12 de ${rbt12.toFixed(2)} acima de R$ 3.600.000,00 (sublimite / 6ª faixa): fora do escopo do MVP.`);
  }

  const detalhes = {} as Record<Anexo, DetalheAnexo>;
  const brutos = {} as Record<Anexo, { com: Record<string, Dec>; sem?: Record<string, Dec> }>;
  for (const anexo of ANEXOS) {
    const r = calcularAnexo(anexo, periodo, faixa, rbt12);
    detalhes[anexo] = r.detalhe;
    brutos[anexo] = { com: r.brutos, sem: r.brutosSem };
  }

  const memoria: MemoriaCalculo = {
    competencia: entrada.competencia,
    regraJanela: ano >= 2027 ? 'a-partir-de-2027' : 'ate-2026',
    periodoTabela: periodo,
    janela:
      janela === null
        ? null
        : { inicio: nomeMes(Math.min(...janela.meses)), fim: nomeMes(Math.max(...janela.meses)), meses: janela.meses.map(nomeMes) },
    mesesSemLancamento,
    inicioAtividade: mesDeAtividade !== null && regraInicio !== null ? { mesDeAtividade, regra: regraInicio } : null,
    receitaSomada: receitaSomada === null ? null : receitaSomada.toFixed(),
    rbt12: rbt12 === null ? null : rbt12.toFixed(),
    folhaSomada: folhaSomada === null ? null : folhaSomada.toFixed(),
    fatorR: {
      razao: apresentar(razaoFator.razao),
      razaoTruncada: razaoFator.truncada.toFixed(),
      limite: LIMITE_FATOR_R.toFixed(),
      atingeLimite: razaoFator.atinge,
      regra: razaoFator.regra,
    },
    faixa,
    anexoAplicado: anexoAplicado(entrada.cAtivSN, razaoFator.atinge),
    anexos: detalhes,
    avisos,
  };

  if (periodo === '2026') return { competencia: entrada.competencia, memoria };

  const par = (p: Record<string, Dec>): ParAliquotas => ({
    pCBSSN: formatarParaCalculadora(p.CBS),
    pIBSSN: formatarParaCalculadora(p.IBS),
  });
  // III e IV levam sempre o par sem redistribuição (igual ao par com quando o teto não atua): a calculadora
  // avisa quando ele falta. Em 2033+ não há ISS, logo nada a redistribuir.
  const comIss = (anexo: Anexo) => {
    const b = brutos[anexo];
    const base = par(b.com);
    if (periodo === '2033+') return base;
    return { ...base, semRedistribuicaoISS: par(b.sem ?? b.com) };
  };
  const aliquotasEfetivas: AliquotasEfetivas = {
    fatorR: razaoFator.atinge,
    impedimentoSublimite: false,
    anexoI: par(brutos.I.com),
    anexoII: par(brutos.II.com),
    anexoIII: comIss('III'),
    anexoIV: comIss('IV'),
    anexoV: par(brutos.V.com),
  };
  return { competencia: entrada.competencia, aliquotasEfetivas, memoria };
}

/** Memória de cálculo em linhas legíveis (para a tela de conferência e para logs de depuração). */
export function descreverMemoria(m: MemoriaCalculo): string[] {
  const linhas = [
    `Competência ${m.competencia}; tabelas ${m.periodoTabela}; regra da janela: ${m.regraJanela === 'ate-2026' ? '12 meses anteriores ao PA' : '12 meses antecedentes ao mês anterior ao PA'}.`,
  ];
  if (m.inicioAtividade) linhas.push(`Início de atividade: ${m.inicioAtividade.regra}.`);
  if (m.janela) {
    linhas.push(`Janela: ${m.janela.inicio} a ${m.janela.fim} (${m.janela.meses.length} meses). Receita somada ${m.receitaSomada}; RBT12 usada ${m.rbt12}; folha somada ${m.folhaSomada}.`);
  } else {
    linhas.push('Sem RBT12: 1ª faixa.');
  }
  if (m.mesesSemLancamento.length) linhas.push(`Meses sem lançamento (tratados como zero): ${m.mesesSemLancamento.join(', ')}.`);
  linhas.push(`Fator R ${m.fatorR.razaoTruncada} (${m.fatorR.regra}): ${m.fatorR.atingeLimite ? 'atinge' : 'não atinge'} ${m.fatorR.limite}.`);
  if (m.anexoAplicado) linhas.push(`Anexo aplicado à atividade: ${m.anexoAplicado}.`);
  linhas.push(`Faixa ${m.faixa}.`);
  for (const anexo of ANEXOS) {
    const a = m.anexos[anexo];
    const partes = Object.entries(a.parcelas).map(([t, v]) => `${t} ${v}`).join('; ');
    linhas.push(`Anexo ${anexo}: nominal ${a.aliquotaNominal}%, PD ${a.parcelaDeduzir}, efetiva ${a.aliquotaEfetiva}%${a.tetoIssAplicado ? ' (teto do ISS aplicado)' : ''}. Parcelas (pp): ${partes}.`);
  }
  for (const aviso of m.avisos) linhas.push(`Aviso: ${aviso}`);
  return linhas;
}
