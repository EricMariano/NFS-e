import { describe, expect, it, vi } from 'vitest';
import type { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { ErroServicoExterno } from '../calculadoras/http.js';
import { ClassificacoesService } from './classificacoes.service.js';

const nfse = [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }];
const classif = (codigo: string, tipos = nfse) => ({
  codigo,
  descricao: `Desc ${codigo}`,
  descricaoTratamentoTributario: 'Tributação integral',
  exigeGrupoDesoneracao: false,
  percentualReducaoCbs: '0.0',
  percentualReducaoIbsUf: '0.0',
  percentualReducaoIbsMun: '0.0',
  tiposDfeClassificacao: tipos,
});

function criar(sobrescritas: Partial<Record<keyof CalculadoraRegularClient, unknown>> = {}) {
  const calc = {
    classificacoesCbsIbs: vi.fn(async () => [classif('200001'), classif('000001'), classif('550001', [{ sigla: 'NF-e', tipo: 55, descricao: 'y' }])]),
    nbsLista: vi.fn(async () => [
      { codigo: '115022000', descricao: 'Serviços de programação' },
      { codigo: '114031000', descricao: 'Consultoria em engenharia' },
    ]),
    nbsAplicaveis: vi.fn(async () => [{ codigo: '114031000', descricao: 'Consultoria em engenharia' }]),
    classificacoesPorNbs: vi.fn(async () => ['000001']),
    ...sobrescritas,
  };
  return { servico: new ClassificacoesService(calc as unknown as CalculadoraRegularClient), calc };
}

describe('ClassificacoesService', () => {
  it('lista só classificações de NFS-e, ordenadas, com CST = 3 primeiros dígitos', async () => {
    const { servico } = criar();
    const lista = await servico.classificacoes();
    expect(lista.map((c) => [c.cClassTrib, c.cst])).toEqual([['000001', '000'], ['200001', '200']]);
    expect(lista[0]).toMatchObject({ tratamento: 'Tributação integral', percentualReducaoCbs: '0.0' });
  });

  it('usa cache dentro do TTL e recarrega depois', async () => {
    const { servico, calc } = criar();
    let agora = 0;
    servico.agora = () => agora;
    servico.ttlMs = 1000;
    await servico.classificacoes();
    await servico.classificacoes();
    expect(calc.classificacoesCbsIbs).toHaveBeenCalledTimes(1);
    agora = 1001;
    await servico.classificacoes();
    expect(calc.classificacoesCbsIbs).toHaveBeenCalledTimes(2);
  });

  it('não guarda falha em cache', async () => {
    const falha = vi.fn().mockRejectedValueOnce(new ErroServicoExterno('c', 500, null)).mockResolvedValue([classif('000001')]);
    const { servico } = criar({ classificacoesCbsIbs: falha });
    await expect(servico.classificacoes()).rejects.toBeInstanceOf(ErroServicoExterno);
    expect(await servico.classificacoes()).toHaveLength(1);
  });

  it('filtra classificações por NBS e NBS por texto (sem acento) e limite', async () => {
    const { servico } = criar();
    expect((await servico.classificacoesDoNbs('115022000')).map((c) => c.cClassTrib)).toEqual(['000001']);
    expect(await servico.nbs({ q: 'PROGRAMACAO' })).toEqual([{ codigo: '115022000', descricao: 'Serviços de programação' }]);
    expect(await servico.nbs({ q: '1140' })).toHaveLength(1);
    expect(await servico.nbs({ limite: 1 })).toHaveLength(1);
    expect(await servico.nbs({ cClassTrib: '000001' })).toHaveLength(1);
  });

  it('classificacaoExiste: true, false e null com a calculadora fora do ar', async () => {
    const { servico } = criar();
    expect(await servico.classificacaoExiste('000001')).toBe(true);
    expect(await servico.classificacaoExiste('550001')).toBe(false);
    const fora = criar({ classificacoesCbsIbs: vi.fn(async () => { throw new TypeError('fetch failed'); }) });
    expect(await fora.servico.classificacaoExiste('000001')).toBeNull();
  });
});
