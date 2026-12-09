import { beforeAll, describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import type { PrestadorDto } from '../prestadores/dto.js';
import type { PrestadoresService } from '../prestadores/prestadores.service.js';
import type { ServicoDto } from '../servicos/dto.js';
import type { ServicosService } from '../servicos/servicos.service.js';
import type { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import { SimulacoesService } from './simulacoes.service.js';

// Integração com os sidecars reais; pulada se algum não responder.
const URL_SIMPLES = process.env.CALCULADORA_SIMPLES_URL ?? 'http://localhost:8082/api';
const URL_REGULAR = process.env.CALCULADORA_REGULAR_URL ?? 'http://localhost:8081/api';

async function responde(url: string) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(1_500) })).ok;
  } catch {
    return false;
  }
}

describe('simulador com as calculadoras locais (integração)', () => {
  let noAr = false;
  beforeAll(async () => {
    noAr = (await responde(`${URL_SIMPLES}/versao`)) && (await responde(`${URL_REGULAR}/calculadora/dados-abertos/versao`));
  });

  it('reproduz o exemplo de R$ 10.000,00 da pesquisa (alíquotas ilustrativas: CBS 11,2%)', async (ctx) => {
    if (!noAr) ctx.skip();
    const prestador = { id: 'p1', codigoMunicipio: '3550308', regApTribSN: 1, atividadeSnPadrao: 9 } as unknown as PrestadorDto;
    const servico = { id: 's1', prestadorId: 'p1', nbs: '115022000', cst: '000', cClassTrib: '000001', cAtivSN: null, tribISSQN: 1, confirmado: true } as unknown as ServicoDto;
    const service = new SimulacoesService(
      { obter: async () => prestador } as unknown as PrestadoresService,
      { obter: async () => servico } as unknown as ServicosService,
      {} as AliquotaEfetivaService,
      new CalculadoraSimplesClient(new ConfigService({ CALCULADORA_SIMPLES_URL: URL_SIMPLES })),
      new CalculadoraRegularClient(new ConfigService({ CALCULADORA_REGULAR_URL: URL_REGULAR })),
      { '2027': { cbs: '11.2', ibsEstadual: '0.05', ibsMunicipal: '0.05', status: 'nao_fixada', fonte: 'ilustrativa (docs/pesquisa/simulador.md, seção 6.5)' } },
    );

    const r = await service.simular('conta', { prestadorId: 'p1', servicoId: 's1', valorMensal: '10000.00', competencia: '2027-03', rbt12: '720000.00', folha12: '201600.00' });
    const por = (id: string) => r.cenarios.find((c) => c.id === id)!;
    const linha = (id: string) => {
      const x = por(id).valores!;
      return [x.das, x.ibsCbsDestacado, x.precoTomador, x.creditoTomador, x.custoEfetivoTomador].map((o) => o.valor);
    };

    expect(linha('A')).toEqual(['1105.00', '0.00', '10000.00', '0.00', '10000.00']);
    expect(linha('B')).toEqual(['1105.00', '183.00', '10000.00', '183.00', '9817.00']);
    expect(linha('C')).toEqual(['921.57', '1130.00', '11130.00', '1130.00', '10000.00']);
    expect(linha('C_ISS_FORA_DA_BASE')).toEqual(['921.57', '1089.42', '11089.42', '1089.42', '10000.00']);
    expect(por('B').auditoria).toMatchObject({ vCBSSN: '181.00', vIBSSN: '2.00' });
    expect(por('C').auditoria).toMatchObject({ vBC: '10000.00', vCBS: '1120.00', vIBS: '10.00' });
  });
});
