import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { App } from './App';
import { formatarPercentual, razaoParaPercentual, somarMeses } from './util/percentual';

const resumo = { usuario: { id: 'u1', email: 'ana@exemplo.com' }, conta: { id: 'c1', nome: 'Acme' } };

const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), {
    status,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
  });

const prestador = (extra: Record<string, unknown> = {}) => ({
  id: 'p1', cnpj: '12345678000195', razaoSocial: 'Acme TI Ltda', nomeFantasia: null, codigoMunicipio: '3550308', inscricaoMunicipal: null,
  email: 'contato@acme.com', opSimpNac: 3, regApTribSN: 1, anexoPadrao: 'III', atividadeSnPadrao: 9, serieDps: 1,
  dataInicioAtividade: '2020-01-10', dataOpcaoSimples: null,
  certificadoId: null, certificadoTitular: null, certificadoValidoAte: null,
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});

const movimento = (competencia: string, receitaBruta: string, folha: string, extra: Record<string, unknown> = {}) => ({
  competencia, receitaBruta, folha, origemReceita: 'manual', criadoEm: '2026-12-01T00:00:00.000Z', atualizadoEm: '2026-12-01T00:00:00.000Z', ...extra,
});

const detalheAnexo = (aliquotaEfetiva: string, faixa = 3) => ({ faixa, aliquotaNominal: '10.00', parcelaDeduzir: '1000.00', aliquotaEfetiva, parcelas: { CBS: '1.8' }, tetoIssAplicado: false });

/** Resultado de 2027-03 com RBT12 de 720.000,00 (caso da pesquisa). */
const calculo = (extra: Record<string, unknown> = {}) => ({
  competencia: '2027-03',
  aliquotasEfetivas: {
    fatorR: true,
    impedimentoSublimite: false,
    anexoI: { pCBSSN: '1.1612475', pIBSSN: '0.0128775' },
    anexoII: { pCBSSN: '1.0', pIBSSN: '0.01' },
    anexoIII: { pCBSSN: '1.813305', pIBSSN: '0.0205', semRedistribuicaoISS: { pCBSSN: '1.813305', pIBSSN: '0.0205' } },
    anexoIV: { pCBSSN: '2.0', pIBSSN: '0.9', semRedistribuicaoISS: { pCBSSN: '2.0', pIBSSN: '0.9' } },
    anexoV: { pCBSSN: '3.25', pIBSSN: '0.04' },
  },
  memoria: {
    competencia: '2027-03', regraJanela: 'a-partir-de-2027', periodoTabela: '2027-2028',
    janela: { inicio: '2026-02', fim: '2027-01', meses: [] }, mesesSemLancamento: ['2026-03'], inicioAtividade: null,
    receitaSomada: '720000', rbt12: '720000', folhaSomada: '201600',
    fatorR: { razao: '0.28', razaoTruncada: '0.28', limite: '0.28', atingeLimite: true, regra: 'folha / receita' },
    faixa: 3, anexoAplicado: 'III',
    anexos: { I: detalheAnexo('7.575'), II: detalheAnexo('8.1'), III: detalheAnexo('7.2552123456'), IV: detalheAnexo('9.0'), V: detalheAnexo('10.0') },
    avisos: [],
  },
  memoriaLegivel: ['Competência 2027-03; tabelas 2027-2028.', 'Fator R 0.28.'],
  mesesSemLancamento: ['2026-03'],
  avisos: ['Há 1 mês(es) da janela sem lançamento de receita, tratados como zero: 2026-03.'],
  conferencia: null,
  statusConferencia: 'sem_conferencia',
  ...extra,
});

type Rota = (req: Request) => Response | Promise<Response>;

function fetchFalso(rotas: Record<string, Rota>) {
  const chamadas: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      chamadas.push(req.clone());
      const { pathname } = new URL(req.url);
      if (pathname === '/api/auth/eu') return json(200, resumo);
      const rota = rotas[`${req.method} ${pathname.replace('/api', '')}`];
      return rota ? rota(req) : json(404);
    }),
  );
  return chamadas;
}

function renderizar(rota: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function abrirTela(rotas: Record<string, Rota>, prest = prestador()) {
  const chamadas = fetchFalso({ 'GET /prestadores': () => json(200, [prest]), ...rotas });
  renderizar('/aliquota-efetiva');
  fireEvent.change(await screen.findByLabelText(/Competência/), { target: { value: '2027-03' } });
  return chamadas;
}

const corpoDe = async (chamadas: Request[], metodo: string, fim: string) => chamadas.find((c) => c.method === metodo && c.url.endsWith(fim))!.json();

it('explica RBT12 e Fator R e mostra a grade dos 13 meses com o que já foi lançado', async () => {
  await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, [movimento('2026-02', '720000.00', '201600.00')]),
    'GET /prestadores/p1/aliquota-efetiva': () => json(200, calculo()),
  });

  expect(await screen.findByText('O que é RBT12 e Fator R?')).toBeInTheDocument();
  expect(screen.getByText(/receita bruta total dos últimos 12 meses/)).toBeInTheDocument();
  expect(await screen.findByLabelText('Receita bruta de 02/2026')).toHaveValue('720.000,00');
  expect(screen.getByLabelText('Folha de 02/2026')).toHaveValue('201.600,00');
  expect(screen.getByLabelText('Receita bruta de 03/2026')).toHaveValue('');
  expect(screen.getByLabelText('Receita bruta de 02/2027')).toBeInTheDocument();
  expect(screen.queryByLabelText('Receita bruta de 01/2026')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Receita bruta de 03/2027')).not.toBeInTheDocument();
  expect(screen.getAllByLabelText(/^Receita bruta de /)).toHaveLength(13);
});

it('lança receita e folha de um mês com máscara de dinheiro e envia strings decimais', async () => {
  const chamadas = await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, []),
    'GET /prestadores/p1/aliquota-efetiva': () => json(200, calculo()),
    'PUT /prestadores/p1/movimentos/2026-05': async (req) => json(200, movimento('2026-05', ...(Object.values(await req.json()) as [string, string]))),
  });

  await userEvent.type(await screen.findByLabelText('Receita bruta de 05/2026'), '1500000');
  expect(screen.getByLabelText('Receita bruta de 05/2026')).toHaveValue('15.000,00');
  await userEvent.type(screen.getByLabelText('Folha de 05/2026'), '420050');
  await userEvent.click(screen.getByRole('button', { name: 'Salvar 05/2026' }));

  await vi.waitFor(() => expect(chamadas.some((c) => c.method === 'PUT')).toBe(true));
  expect(await corpoDe(chamadas, 'PUT', '/movimentos/2026-05')).toEqual({ receitaBruta: '15000.00', folha: '4200.50', origemReceita: 'manual' });
});

it('traz a soma das notas emitidas só como sugestão: grava depois do Salvar, com origem notas', async () => {
  const chamadas = await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, []),
    'GET /prestadores/p1/aliquota-efetiva': () => json(200, calculo()),
    'GET /prestadores/p1/movimentos/2026-06/sugestao': () => json(200, { competencia: '2026-06', receitaSugerida: '3000.30', quantidadeNotas: 2 }),
    'PUT /prestadores/p1/movimentos/2026-06': async (req) => json(200, { ...movimento('2026-06', '3000.30', '0.00'), ...(await req.json()) }),
  });

  await userEvent.click(await screen.findByRole('button', { name: 'Usar a soma das notas emitidas em 06/2026' }));
  expect(await screen.findByText(/Soma de 2 nota\(s\) emitida\(s\): R\$ 3\.000,30/)).toBeInTheDocument();
  expect(screen.getByLabelText('Receita bruta de 06/2026')).toHaveValue('3.000,30');
  expect(chamadas.some((c) => c.method === 'PUT')).toBe(false); // nada gravado automaticamente

  await userEvent.click(screen.getByRole('button', { name: 'Salvar 06/2026' }));
  await vi.waitFor(() => expect(chamadas.some((c) => c.method === 'PUT')).toBe(true));
  expect(await corpoDe(chamadas, 'PUT', '/movimentos/2026-06')).toEqual({ receitaBruta: '3000.30', folha: '0.00', origemReceita: 'notas' });
});

it('mostra RBT12, Fator R, faixa, a alíquota por anexo e a memória de cálculo', async () => {
  await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, []),
    'GET /prestadores/p1/aliquota-efetiva': () => json(200, calculo()),
  });

  const resultado = await screen.findByRole('region', { name: 'Resultado de 03/2027' });
  const r = within(resultado);
  expect(await r.findByText('R$ 720.000,00')).toBeInTheDocument();
  expect(r.getByText('R$ 201.600,00')).toBeInTheDocument();
  expect(r.getByText(/28% — atinge o mínimo de 28%/)).toBeInTheDocument();
  expect(r.getByText('3ª')).toBeInTheDocument();
  expect(r.getByText('Anexo III')).toBeInTheDocument();
  const linhaIII = r.getByRole('row', { name: /^III / });
  expect(within(linhaIII).getByText('7,2552%')).toBeInTheDocument(); // 7.2552123456 arredondado a 4 casas
  expect(within(linhaIII).getByText('1,8133%')).toBeInTheDocument(); // CBS
  expect(within(linhaIII).getByText('0,0205%')).toBeInTheDocument(); // IBS
  expect(r.getByText(/sem lançamento de receita, tratados como zero/)).toBeInTheDocument();
  expect(r.getByText('Fator R 0.28.')).toBeInTheDocument(); // memória legível
});

it('mostra a mensagem da API quando o cálculo é recusado (422)', async () => {
  await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, []),
    'GET /prestadores/p1/aliquota-efetiva': () =>
      json(422, { statusCode: 422, codigo: 'FORA_DO_ESCOPO', message: 'RBT12 de 4000000.00 acima de R$ 3.600.000,00: fora do escopo do MVP.', error: 'Unprocessable Entity' }),
  });
  expect(await screen.findByText(/fora do escopo do MVP/)).toBeInTheDocument();
  expect(screen.queryByText('Confere')).not.toBeInTheDocument();
});

it('confere com o extrato do DAS: envia a alíquota com ponto e mostra o selo', async () => {
  let atual = calculo();
  const chamadas = await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, []),
    'GET /prestadores/p1/aliquota-efetiva': () => json(200, atual),
    'PUT /prestadores/p1/conferencias-das/2027-03': async (req) => {
      const corpo = (await req.json()) as { aliquotaInformada: string; valorDas?: string | null };
      const conferencia = {
        competencia: '2027-03', aliquotaInformada: corpo.aliquotaInformada, valorDas: corpo.valorDas ?? null, atualizadoEm: '2026-12-09T00:00:00.000Z',
        anexoConferido: 'III', aliquotaCalculada: '7.2552', diferenca: '-0.3198', status: 'diverge',
      };
      atual = calculo({ conferencia, statusConferencia: 'diverge' });
      return json(200, conferencia);
    },
  });

  expect(await screen.findByText('Sem conferência')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText(/Alíquota efetiva do extrato/), '7,575');
  await userEvent.type(screen.getByLabelText(/Valor do DAS/), '454500');
  await userEvent.click(screen.getByRole('button', { name: 'Conferir' }));

  expect(await screen.findByText('Diverge')).toBeInTheDocument();
  expect(await corpoDe(chamadas, 'PUT', '/conferencias-das/2027-03')).toEqual({ aliquotaInformada: '7.575', valorDas: '4545.00' });
  expect(screen.getByText(/calculada 7,2552%, informada 7,5750%, diferença -0,3198/)).toBeInTheDocument();
});

it('mostra o selo confere e recusa alíquota inválida sem chamar a API', async () => {
  const conferencia = {
    competencia: '2027-03', aliquotaInformada: '7.2552', valorDas: null, atualizadoEm: '2026-12-09T00:00:00.000Z',
    anexoConferido: 'III', aliquotaCalculada: '7.2552', diferenca: '0.0000', status: 'confere',
  };
  const chamadas = await abrirTela({
    'GET /prestadores/p1/movimentos': () => json(200, []),
    'GET /prestadores/p1/aliquota-efetiva': () => json(200, calculo({ conferencia, statusConferencia: 'confere' })),
  });

  expect(await screen.findByText('Confere')).toBeInTheDocument();
  const campo = screen.getByLabelText(/Alíquota efetiva do extrato/);
  expect(campo).toHaveValue('7,2552');
  await userEvent.clear(campo);
  await userEvent.type(campo, '123');
  await userEvent.click(screen.getByRole('button', { name: 'Conferir' }));
  expect(await screen.findByText(/percentual de 0 a 100 com até 4 casas/)).toBeInTheDocument();
  expect(chamadas.some((c) => c.method === 'PUT')).toBe(false);
});

it('o cadastro do Prestador tem as datas de início de atividade e de opção pelo Simples', async () => {
  const chamadas = fetchFalso({
    'GET /prestadores': () => json(200, [prestador({ dataInicioAtividade: null })]),
    'PATCH /prestadores/p1': async (req) => json(200, prestador(await req.json())),
  });
  renderizar('/prestadores');

  await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));
  fireEvent.change(screen.getByLabelText(/Data de início de atividade/), { target: { value: '2027-03-02' } });
  fireEvent.change(screen.getByLabelText(/Data de opção pelo Simples/), { target: { value: '2027-03-15' } });
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  await vi.waitFor(() => expect(chamadas.some((c) => c.method === 'PATCH')).toBe(true));
  expect(await corpoDe(chamadas, 'PATCH', '/prestadores/p1')).toMatchObject({ dataInicioAtividade: '2027-03-02', dataOpcaoSimples: '2027-03-15' });
});

it('formata percentuais em texto, sem float', () => {
  expect(formatarPercentual('7.575012345')).toBe('7,5750');
  expect(formatarPercentual('7.57505')).toBe('7,5751');
  expect(formatarPercentual('0.00004')).toBe('0,0000');
  expect(formatarPercentual('-0.3198')).toBe('-0,3198');
  expect(formatarPercentual('10')).toBe('10,0000');
  expect(formatarPercentual('28', 0)).toBe('28');
  expect(razaoParaPercentual('0.28')).toBe('28');
  expect(razaoParaPercentual('0.01')).toBe('1');
  expect(razaoParaPercentual('1.5')).toBe('150');
  expect(somarMeses('2027-03', -13)).toBe('2026-02');
  expect(somarMeses('2027-01', -1)).toBe('2026-12');
});
