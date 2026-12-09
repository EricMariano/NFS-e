import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { App } from './App';
import { diferencaDecimal } from './util/dinheiro';

const resumo = { usuario: { id: 'u1', email: 'ana@exemplo.com' }, conta: { id: 'c1', nome: 'Acme' } };
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: corpo === undefined ? {} : { 'content-type': 'application/json' } });

const prestador = { id: 'p1', razaoSocial: 'Acme TI Ltda' };
const servico = { id: 's1', prestadorId: 'p1', descricao: 'Desenvolvimento de software', confirmado: true };

const v = (valor: string, origem = 'calculadora-simples') => ({ valor, origem });
const valores = (das: string, ibs: string, credito: string, custo: string, carga: string) => ({
  das: v(das, 'aliquota-efetiva'), ibsCbsDestacado: v(ibs), precoTomador: v('10000.00', 'agregacao'), creditoTomador: v(credito, 'agregacao'),
  custoEfetivoTomador: v(custo, 'agregacao'), cargaTotalPrestador: v(carga, 'agregacao'),
});
const cenario = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
  id, nome, explicacao: `Explicação ${id}`, ano: 2027, competencia: '2027-01', disponivel: true, motivoIndisponivel: null, aConfirmarComContador: false,
  valores: null, aliquotas: null, avisos: [], auditoria: { anexo: 'III', aliquotaEfetivaPp: '7.2' }, ...extra,
});
const simulacao = (extra: { c?: Record<string, unknown>; aliquotas?: Record<string, unknown> } = {}) => ({
  valorMensal: '10000.00',
  meta: { fonteAliquotaEfetiva: 'movimentos', competencia2026: '2026-12', competencia2027: '2027-01', rbt12: '720000.00', fatorR: true, anexo: 'III', modoPreco: 'preco_mais_tributo', avisos: ['Aviso geral da API.'] },
  cenarios: [
    cenario('A', '2026 hoje', { ano: 2026, valores: valores('720.00', '0.00', '0.00', '10000.00', '720.00') }),
    cenario('B', '2027 por dentro', { valores: valores('720.00', '183.00', '183.00', '9817.00', '720.00') }),
    cenario('C', '2027 por fora', {
      valores: valores('537.00', '1130.00', '1130.00', '10000.00', '537.00'),
      aliquotas: { origem: 'aliquotas-referencia', cbs: '11.2', ibs: '0.1', status: 'nao_fixada', fonte: 'ilustrativa (pesquisa)', ...extra.aliquotas },
      ...extra.c,
    }),
    cenario('C_ISS_FORA_DA_BASE', 'Por fora, ISS fora da base', { aConfirmarComContador: true, valores: valores('537.00', '1089.42', '1089.42', '10000.00', '537.00') }),
  ],
});

function fetchFalso(resposta: () => Response) {
  const chamadas: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      chamadas.push(req.clone());
      const { pathname } = new URL(req.url);
      if (pathname === '/api/auth/eu') return json(200, resumo);
      if (pathname === '/api/prestadores') return json(200, [prestador]);
      if (pathname === '/api/servicos') return json(200, [servico]);
      if (pathname === '/api/simulacoes') return resposta();
      return json(404);
    }),
  );
  return chamadas;
}

async function abrir(resposta: () => Response) {
  const chamadas = fetchFalso(resposta);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/simulador']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('option', { name: 'Desenvolvimento de software' });
  return chamadas;
}

it('tem o link Simulador no menu', async () => {
  await abrir(() => json(200, simulacao()));
  expect(await screen.findByRole('link', { name: 'Simulador' })).toHaveAttribute('href', '/simulador');
});

it('simula: envia strings decimais e mostra os 4 cenários, conclusão, avisos e origem', async () => {
  const chamadas = await abrir(() => json(200, simulacao()));
  await userEvent.type(screen.getByLabelText(/Valor mensal/), '1000000');
  expect(screen.getByLabelText(/Valor mensal/)).toHaveValue('10.000,00');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));

  const resultado = await screen.findByRole('region', { name: 'Resultado da simulação' });
  const corpo = await chamadas.find((c) => c.url.endsWith('/simulacoes'))!.json();
  expect(corpo).toEqual({ prestadorId: 'p1', servicoId: 's1', valorMensal: '10000.00', modoPreco: 'preco_mais_tributo' });

  const tabela = within(resultado).getByRole('table');
  expect(within(tabela).getByText('2026 hoje')).toBeInTheDocument();
  expect(within(tabela).getByText('2027 por dentro')).toBeInTheDocument();
  expect(within(tabela).getByText('2027 por fora')).toBeInTheDocument();
  const custo = within(tabela).getByRole('row', { name: /Custo efetivo para o Tomador/ });
  expect(custo).toHaveTextContent('R$ 9.817,00');
  expect(within(tabela).getByRole('row', { name: /IBS\/CBS destacado/ })).toHaveTextContent('R$ 1.130,00');
  expect(within(tabela).getAllByText(/Calculadora oficial/).length).toBeGreaterThan(0);
  expect(within(tabela).getAllByText(/Alíquota efetiva/).length).toBeGreaterThan(0);

  expect(within(resultado).getByText(/custo efetivo fica/)).toHaveTextContent('R$ 9.817,00 no cenário por dentro e R$ 10.000,00 por fora (maior: R$ 183,00)');
  expect(within(resultado).getByText('Simulação informativa. Confirme a decisão com seu contador.')).toBeInTheDocument();
  expect(within(resultado).getByText('Aviso geral da API.')).toBeInTheDocument();
  expect(within(resultado).getByText(/próxima vai de 1º a 31\/3\/2027/)).toBeInTheDocument();
  expect(within(resultado).getByText(/Variação: Por fora, ISS fora da base/)).toBeInTheDocument();
  expect(within(resultado).getByText('a confirmar com o contador')).toBeInTheDocument();

  await userEvent.click(within(resultado).getByText('Como calculamos'));
  expect(within(resultado).getByText('Anexo aplicado').nextSibling).toHaveTextContent('III');
});

it('mostra o rótulo "alíquota de 2027 ainda não fixada" com a fonte', async () => {
  await abrir(() => json(200, simulacao()));
  await userEvent.type(screen.getByLabelText(/Valor mensal/), '100000');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  const aviso = await screen.findByText(/Alíquota de 2027 ainda não fixada/);
  expect(aviso.parentElement).toHaveTextContent('CBS 11,20%');
  expect(aviso.parentElement).toHaveTextContent('Fonte: ilustrativa (pesquisa)');
});

it('não mostra o rótulo quando a alíquota é oficial', async () => {
  await abrir(() => json(200, simulacao({ aliquotas: { status: 'oficial' } })));
  await userEvent.type(screen.getByLabelText(/Valor mensal/), '100000');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  await screen.findByRole('region', { name: 'Resultado da simulação' });
  expect(screen.queryByText(/ainda não fixada/)).not.toBeInTheDocument();
});

it('cenário indisponível mostra o motivo e não inventa números', async () => {
  const motivo = 'Não há alíquota de referência configurada para 2027.';
  await abrir(() => json(200, simulacao({ c: { disponivel: false, motivoIndisponivel: motivo, valores: null, aliquotas: null } })));
  await userEvent.type(screen.getByLabelText(/Valor mensal/), '100000');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  expect(await screen.findByText(new RegExp(`Cenário indisponível: ${motivo}`))).toBeInTheDocument();
  expect(screen.getAllByText('Indisponível').length).toBeGreaterThan(0);
  expect(screen.getByText(/um dos cenários está indisponível/)).toBeInTheDocument();
});

it('valida o valor mensal e o par RBT12/folha antes de chamar a API', async () => {
  const chamadas = await abrir(() => json(200, simulacao()));
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Informe o valor mensal, maior que zero.');

  await userEvent.type(screen.getByLabelText(/Valor mensal/), '100000');
  await userEvent.click(screen.getByText(/Opcional: RBT12/));
  await userEvent.type(screen.getByLabelText(/RBT12/), '72000000');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('juntas');
  expect(chamadas.some((c) => c.url.endsWith('/simulacoes'))).toBe(false);

  await userEvent.type(screen.getByLabelText(/Folha dos últimos/), '20160000');
  await userEvent.type(screen.getByLabelText(/Crédito de compras/), '15000');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  await screen.findByRole('region', { name: 'Resultado da simulação' });
  expect(await chamadas.find((c) => c.url.endsWith('/simulacoes'))!.json()).toEqual({
    prestadorId: 'p1', servicoId: 's1', valorMensal: '1000.00', modoPreco: 'preco_mais_tributo', rbt12: '720000.00', folha12: '201600.00', creditoComprasPrestador: '150.00',
  });
});

it('mostra a mensagem da API quando a simulação falha (422)', async () => {
  await abrir(() => json(422, { statusCode: 422, message: 'Serviço sem atividade do Simples.', codigo: 'ATIVIDADE_SN_AUSENTE' }));
  await userEvent.type(screen.getByLabelText(/Valor mensal/), '100000');
  await userEvent.click(screen.getByRole('button', { name: 'Simular' }));
  expect(await screen.findByText('Serviço sem atividade do Simples.')).toBeInTheDocument();
});

it('diferencaDecimal faz a conta em centavos, sem float', () => {
  expect(diferencaDecimal('10000.00', '9817.00')).toBe('183.00');
  expect(diferencaDecimal('0.10', '0.30')).toBe('-0.20');
  expect(diferencaDecimal('5', '5.00')).toBe('0.00');
});
