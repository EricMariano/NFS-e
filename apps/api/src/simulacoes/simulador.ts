/**
 * Agregação do simulador (F6.2). Funções puras: só soma, diferença e a conversão de percentual
 * da alíquota efetiva em reais. Nenhum valor de IBS/CBS nem base de cálculo nasce aqui: vêm das calculadoras
 * (docs/pesquisa/simulador.md, seção 6.4).
 */
import { Decimal } from 'decimal.js';
import type { AnexoComIss, AliquotasEfetivas, ParAliquotas } from '../calculadoras/calculadora-simples.types.js';
import type { OrigemValor, ValoresCenarioDto } from './dto.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
export type Dec = InstanceType<typeof D>;

export const dec = (valor: unknown): Dec => new D(valor === undefined || valor === null || valor === '' ? 0 : String(valor));

/** Reais com 2 casas, arredondamento HALF_EVEN (o mesmo da calculadora oficial). */
export const reais = (v: Dec): string => v.toFixed(2, Decimal.ROUND_HALF_EVEN);

const vo = (v: Dec, origem: OrigemValor) => ({ valor: reais(v), origem });

/** Valor em reais de um percentual (pontos percentuais) sobre a receita, arredondado a 2 casas. */
export function percentualDeReceita(receita: Dec, pontosPercentuais: Dec): Dec {
  return dec(reais(receita.times(pontosPercentuais).div(100)));
}

/** Par de alíquotas CBS/IBS do anexo: com ISS fora do Simples (`regApTribSN` 2 ou 3) vale o par sem redistribuição do ISS. */
export function parDoAnexo(aliquotas: AliquotasEfetivas, anexo: string, regApTribSN: number): ParAliquotas | undefined {
  const chave = `anexo${anexo}` as 'anexoI' | 'anexoII' | 'anexoIII' | 'anexoIV' | 'anexoV';
  const a = aliquotas[chave];
  if (!a) return undefined;
  const semRedistribuicao = (a as AnexoComIss).semRedistribuicaoISS;
  return regApTribSN !== 1 && semRedistribuicao ? semRedistribuicao : a;
}

/** Parcelas de CBS e IBS dentro do DAS, em reais (alíquota efetiva exata × receita). */
export function parcelasIbsCbsDoDas(receita: Dec, par: ParAliquotas): Dec {
  return percentualDeReceita(receita, dec(par.pCBSSN).plus(dec(par.pIBSSN)));
}

type EntradaValores = { valorMensal: Dec; das: Dec };

/** Cenário A: 2026, o Simples ainda não recolhe IBS/CBS. */
export function valoresCenarioA({ valorMensal, das }: EntradaValores): ValoresCenarioDto {
  return {
    das: vo(das, 'aliquota-efetiva'),
    ibsCbsDestacado: vo(dec(0), 'agregacao'),
    precoTomador: vo(valorMensal, 'agregacao'),
    creditoTomador: vo(dec(0), 'agregacao'),
    custoEfetivoTomador: vo(valorMensal, 'agregacao'),
    cargaTotalPrestador: vo(das, 'aliquota-efetiva'),
  };
}

/** Cenário B: IBS/CBS por dentro (no DAS); o crédito do Tomador é o valor cobrado pelo Simples. */
export function valoresCenarioB({ valorMensal, das, vCBS, vIBS }: EntradaValores & { vCBS: Dec; vIBS: Dec }): ValoresCenarioDto {
  const destacado = vCBS.plus(vIBS);
  return {
    das: vo(das, 'aliquota-efetiva'),
    ibsCbsDestacado: vo(destacado, 'calculadora-simples'),
    precoTomador: vo(valorMensal, 'agregacao'),
    creditoTomador: vo(destacado, 'calculadora-simples'),
    custoEfetivoTomador: vo(valorMensal.minus(destacado), 'agregacao'),
    cargaTotalPrestador: vo(das, 'aliquota-efetiva'),
  };
}

/** Cenário C (e variação): IBS/CBS por fora, preço mais tributo; o crédito do Tomador é integral. */
export function valoresCenarioC({
  valorMensal,
  das,
  parcelasSn,
  vCBS,
  vIBS,
  creditoCompras,
}: EntradaValores & { parcelasSn: Dec; vCBS: Dec; vIBS: Dec; creditoCompras?: Dec }): ValoresCenarioDto {
  const destacado = vCBS.plus(vIBS);
  const dasPorFora = das.minus(parcelasSn);
  const preco = valorMensal.plus(destacado);
  const carga = dasPorFora.minus(creditoCompras ?? 0);
  return {
    das: vo(dasPorFora, 'agregacao'),
    ibsCbsDestacado: vo(destacado, 'calculadora-regular'),
    precoTomador: vo(preco, 'agregacao'),
    creditoTomador: vo(destacado, 'calculadora-regular'),
    custoEfetivoTomador: vo(preco.minus(destacado), 'agregacao'),
    cargaTotalPrestador: vo(carga, 'agregacao'),
    ...(creditoCompras ? { creditoComprasPrestador: vo(creditoCompras, 'informado') } : {}),
  };
}
