import { BadGatewayException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { CalculadoraRegularClient, OperacaoRegimeGeral } from '../calculadoras/calculadora-regular.client.js';
import type { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import type { OperacaoNfseSimples } from '../calculadoras/calculadora-simples.types.js';
import { ErroServicoExterno } from '../calculadoras/http.js';
import type { PrestadorDto } from '../prestadores/dto.js';
import type { PrestadoresService } from '../prestadores/prestadores.service.js';
import type { ServicoDto } from '../servicos/dto.js';
import type { ServicosService } from '../servicos/servicos.service.js';
import { calcularAliquotaEfetiva } from '../simples/aliquota-efetiva.js';
import type { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import type { SimularDto } from './dto.js';
import { SimulacoesService } from './simulacoes.service.js';

const PRESTADOR = { id: 'p1', codigoMunicipio: '3550308', regApTribSN: 1, atividadeSnPadrao: 9 } as unknown as PrestadorDto;
const SERVICO = { id: 's1', prestadorId: 'p1', nbs: '115022000', cst: '000', cClassTrib: '000001', cAtivSN: null, tribISSQN: 1, confirmado: true } as unknown as ServicoDto;

// Respostas reais das calculadoras para R$ 10.000,00 (docs/pesquisa/simulador.md, seção 6.5).
const RESPOSTA_SIMPLES = {
  oper: {},
  resolucaoAliquotas: { fatorR: true, indSublimite: false, itens: [{ numero: 1, cAtivSN: '09', anexoAplicado: 'ANEXO III', tipoAliquota: 'COM_REDISTRIBUICAO', motivo: '' }] },
  objetos: [{ nObj: 1, estadoItem: 'CALCULADO', tribCalc: { vRBSNitem: '10000.00', tpRBSN: 1, tpRBSNDescricao: '', vBC: '10000.00', pCBSSN: '1.81', vCBSSN: '181.00', pIBSSN: '0.02', vIBSSN: '2.00', totalItem: '183.00' } }],
};
const regime = (vBC: string, vCBS: string, vUF: string, vMun: string, vIBS: string) => ({
  objetos: [{
    nObj: 1, calculoSimulado: true,
    tribCalc: { IBSCBS: { gIBSCBS: { vBC, vIBS, gCBS: { pCBS: '11.24', vCBS }, gIBSUF: { pIBSUF: '0.05', vIBSUF: vUF }, gIBSMun: { pIBSMun: '0.05', vIBSMun: vMun } } } },
  }],
  total: { tribCalc: { IBSCBSTot: { vBCIBSCBS: vBC, gIBS: { vIBS }, gCBS: { vCBS } } } },
});

function criar(opcoes: { simples?: (o: OperacaoNfseSimples) => unknown; regular?: (o: OperacaoRegimeGeral) => unknown; tabela?: Record<string, never> | undefined; servico?: ServicoDto } = {}) {
  const simples = { calcularNfse: vi.fn(async (o: OperacaoNfseSimples) => (opcoes.simples ? opcoes.simples(o) : RESPOSTA_SIMPLES)) };
  const regular = {
    calcularRegimeGeral: vi.fn(async (o: OperacaoRegimeGeral) =>
      opcoes.regular ? opcoes.regular(o) : o.itens[0].baseCalculo === '10000.00' ? regime('10000.00', '1120.00', '5.00', '5.00', '10.00') : regime('9640.88', '1079.78', '4.82', '4.82', '9.64'),
    ),
    calcularBaseNfse: vi.fn(async () => ({ baseCalculo: '9640.88' })),
  };
  const aliquota = {
    calcular: vi.fn(async (_c: string, _p: string, competencia: string, cAtivSN?: string) => {
      const r = calcularAliquotaEfetiva({ competencia, receitaMensal: { '2026-02': '720000.00' }, folhaMensal: { '2026-02': '201600.00' }, cAtivSN });
      return { ...r, avisos: [] as string[] };
    }),
  };
  const servico = opcoes.servico ?? SERVICO;
  const servico$ = new SimulacoesService(
    { obter: vi.fn(async () => PRESTADOR) } as unknown as PrestadoresService,
    { obter: vi.fn(async () => servico) } as unknown as ServicosService,
    aliquota as unknown as AliquotaEfetivaService,
    simples as unknown as CalculadoraSimplesClient,
    regular as unknown as CalculadoraRegularClient,
    opcoes.tabela,
  );
  return { servico$, simples, regular, aliquota };
}

const MANUAL: SimularDto = { prestadorId: 'p1', servicoId: 's1', valorMensal: '10000.00', competencia: '2027-03', rbt12: '720000.00', folha12: '201600.00' };
const valores = (r: Awaited<ReturnType<SimulacoesService['simular']>>, id: string) => r.cenarios.find((c) => c.id === id)!.valores!;
const v = (x: { valor: string }) => x.valor;

describe('SimulacoesService', () => {
  it('cenário A: 2026 sem chamar calculadora; DAS pela alíquota efetiva', async () => {
    const { servico$, simples, regular } = criar();
    const r = await servico$.simular('c1', MANUAL);
    const a = valores(r, 'A');
    expect([v(a.das), v(a.ibsCbsDestacado), v(a.creditoTomador), v(a.custoEfetivoTomador), v(a.cargaTotalPrestador)]).toEqual(['1105.00', '0.00', '0.00', '10000.00', '1105.00']);
    expect(a.das.origem).toBe('aliquota-efetiva');
    expect(r.meta.competencia2026).toBe('2026-12');
    // as chamadas das calculadoras são só dos cenários de 2027
    expect(simples.calcularNfse).toHaveBeenCalledTimes(1);
    expect(regular.calcularRegimeGeral.mock.calls.every(([o]) => o.dhFatoGerador.startsWith('2027-03'))).toBe(true);
  });

  it('cenário B: IBS/CBS por dentro vem da calculadora do Simples (183,00); crédito só o cobrado no Simples', async () => {
    const { servico$, simples } = criar();
    const r = await servico$.simular('c1', MANUAL);
    const b = valores(r, 'B');
    expect([v(b.das), v(b.ibsCbsDestacado), v(b.precoTomador), v(b.creditoTomador), v(b.custoEfetivoTomador), v(b.cargaTotalPrestador)]).toEqual(['1105.00', '183.00', '10000.00', '183.00', '9817.00', '1105.00']);
    expect(b.ibsCbsDestacado.origem).toBe('calculadora-simples');
    const op = simples.calcularNfse.mock.calls[0]![0];
    expect(op).toMatchObject({ tpDoc: '91', opSimpNac: '3', regApIBSCBSSN: '1', regApTribSN: '1', data: '2027-03-15' });
    expect(op.itens[0]).toMatchObject({ cAtivSN: '09', nbs: '115022000', cClassTrib: '000001', baseCalculo: '10000.00' });
    expect(op.aliquotasEfetivas.fatorR).toBe(true);
    expect(r.cenarios.find((c) => c.id === 'B')!.auditoria).toMatchObject({ vCBSSN: '181.00', vIBSSN: '2.00', totalItem: '183.00' });
  });

  it('cenário C: por fora, preço mais tributo, crédito integral, DAS sem as parcelas de IBS/CBS', async () => {
    const { servico$, regular } = criar();
    const r = await servico$.simular('c1', MANUAL);
    const c = valores(r, 'C');
    expect([v(c.das), v(c.ibsCbsDestacado), v(c.precoTomador), v(c.creditoTomador), v(c.custoEfetivoTomador), v(c.cargaTotalPrestador)]).toEqual(['921.57', '1130.00', '11130.00', '1130.00', '10000.00', '921.57']);
    expect(c.ibsCbsDestacado.origem).toBe('calculadora-regular');
    expect(c.das.origem).toBe('agregacao');
    const op = regular.calcularRegimeGeral.mock.calls[0]![0];
    expect(op).toMatchObject({ tpDoc: 91, municipio: 3550308, uf: 'SP' });
    expect(op.itens[0].aliquotasNominais).toEqual({ cbs: '11.2468', ibsEstadual: '0.05', ibsMunicipal: '0.05' });
    const cenario = r.cenarios.find((x) => x.id === 'C')!;
    expect(cenario.aliquotas).toMatchObject({ origem: 'aliquotas-referencia', status: 'nao_fixada' });
    expect(cenario.avisos.join(' ')).toContain('ainda não fixada');
  });

  it("cenário C': base sem o ISS (da calculadora), marcado a confirmar com o contador", async () => {
    const { servico$, regular } = criar();
    const r = await servico$.simular('c1', MANUAL);
    const cx = r.cenarios.find((c) => c.id === 'C_ISS_FORA_DA_BASE')!;
    expect(cx.aConfirmarComContador).toBe(true);
    const x = cx.valores!;
    expect([v(x.das), v(x.ibsCbsDestacado), v(x.precoTomador), v(x.creditoTomador), v(x.custoEfetivoTomador)]).toEqual(['921.57', '1089.42', '11089.42', '1089.42', '10000.00']);
    expect(regular.calcularBaseNfse).toHaveBeenCalledWith({ anoFatoGerador: 2027, valorServico: '10000.00', iss: '359.12' });
    expect(cx.auditoria).toMatchObject({ issDoSimples: '359.12', baseCalculo: '9640.88' });
  });

  it('crédito das compras informado entra só na carga do Prestador por fora', async () => {
    const { servico$ } = criar();
    const r = await servico$.simular('c1', { ...MANUAL, creditoComprasPrestador: '100' });
    const c = valores(r, 'C');
    expect(v(c.cargaTotalPrestador)).toBe('821.57');
    expect(c.creditoComprasPrestador).toEqual({ valor: '100.00', origem: 'informado' });
    expect(v(valores(r, 'B').cargaTotalPrestador)).toBe('1105.00');
    expect(r.cenarios.find((x) => x.id === 'B')!.avisos.join(' ')).toContain('não foi considerado');
  });

  it('sem RBT12 e folha usa os movimentos lançados (com a atividade do serviço)', async () => {
    const { servico$, aliquota } = criar();
    const r = await servico$.simular('c1', { prestadorId: 'p1', servicoId: 's1', valorMensal: '10000', competencia: '2027-03' });
    expect(r.meta.fonteAliquotaEfetiva).toBe('movimentos');
    expect(aliquota.calcular).toHaveBeenCalledWith('c1', 'p1', '2027-03', '09');
    expect(aliquota.calcular).toHaveBeenCalledWith('c1', 'p1', '2026-12', '09');
    expect(r.meta).toMatchObject({ rbt12: '720000.00', fatorR: true, anexo: 'III' });
  });

  it('competência de 2026: 2027 usa janeiro', async () => {
    const { servico$ } = criar();
    const r = await servico$.simular('c1', { ...MANUAL, competencia: '2026-10' });
    expect(r.meta).toMatchObject({ competencia2026: '2026-10', competencia2027: '2027-01' });
  });

  it('sem alíquota de referência no ano, C e C\' ficam indisponíveis sem chamar a calculadora regular', async () => {
    const { servico$, regular } = criar({ tabela: {} });
    const r = await servico$.simular('c1', MANUAL);
    for (const id of ['C', 'C_ISS_FORA_DA_BASE']) {
      const c = r.cenarios.find((x) => x.id === id)!;
      expect(c).toMatchObject({ disponivel: false, valores: null });
      expect(c.motivoIndisponivel).toContain('2027');
    }
    expect(regular.calcularRegimeGeral).not.toHaveBeenCalled();
    expect(r.cenarios.find((c) => c.id === 'B')!.disponivel).toBe(true);
  });

  it('recusa 422 da calculadora do Simples deixa só o B indisponível', async () => {
    const { servico$ } = criar({ simples: () => { throw new ErroServicoExterno('calculadora-simples', 422, { detail: "VSN-015 tpDoc '91'" }); } });
    const r = await servico$.simular('c1', MANUAL);
    const b = r.cenarios.find((c) => c.id === 'B')!;
    expect(b.disponivel).toBe(false);
    expect(b.motivoIndisponivel).toContain('VSN-015');
    expect(r.cenarios.find((c) => c.id === 'C')!.disponivel).toBe(true);
  });

  it('NAO_CALCULADO no B deixa o cenário indisponível', async () => {
    const { servico$ } = criar({ simples: () => ({ objetos: [{ nObj: 1, estadoItem: 'NAO_CALCULADO', motivoEstado: { codigo: 'X', descricao: 'Somente receita' } }] }) });
    const b = (await servico$.simular('c1', MANUAL)).cenarios.find((c) => c.id === 'B')!;
    expect(b).toMatchObject({ disponivel: false, valores: null });
    expect(b.motivoIndisponivel).toContain('NAO_CALCULADO');
  });

  it('calculadora fora do ar (5xx) vira 502', async () => {
    const { servico$ } = criar({ regular: () => { throw new ErroServicoExterno('calculadora-regular', 500, {}); } });
    await expect(servico$.simular('c1', MANUAL)).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('valida entradas: rbt12 sem folha12, valor zero, serviço de outro Prestador, atividade ausente', async () => {
    const { servico$ } = criar();
    await expect(servico$.simular('c1', { ...MANUAL, folha12: undefined })).rejects.toMatchObject({ response: { codigo: 'RBT12_E_FOLHA_JUNTOS' } });
    await expect(servico$.simular('c1', { ...MANUAL, valorMensal: '0.00' })).rejects.toBeInstanceOf(UnprocessableEntityException);
    const outro = criar({ servico: { ...SERVICO, prestadorId: 'p2' } });
    await expect(outro.servico$.simular('c1', MANUAL)).rejects.toMatchObject({ response: { codigo: 'SERVICO_DE_OUTRO_PRESTADOR' } });
  });

  it('RBT12 acima do limite do MVP vira 422 do cálculo da alíquota efetiva', async () => {
    const { servico$ } = criar();
    await expect(servico$.simular('c1', { ...MANUAL, rbt12: '4000000.00' })).rejects.toMatchObject({ response: { codigo: 'FORA_DO_ESCOPO' } });
  });
});
