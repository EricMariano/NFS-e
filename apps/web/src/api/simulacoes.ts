import { useMutation } from '@tanstack/react-query';
import type { components } from '@nfse/contratos';
import { api } from './cliente';
import { resolver } from './erros';

export type Simular = components['schemas']['SimularDto'];
export type Simulacao = components['schemas']['SimulacaoDto'];
export type Cenario = components['schemas']['CenarioDto'];
export type ValorOrigem = components['schemas']['ValorOrigemDto'];
export type ValoresCenario = components['schemas']['ValoresCenarioDto'];

/** Nada é gravado: é uma consulta, por isso uma mutation (POST) sem invalidar cache. */
export function useSimular() {
  return useMutation({
    mutationFn: async (dados: Simular) => (await resolver(api.POST('/simulacoes', { body: dados })))!,
  });
}
