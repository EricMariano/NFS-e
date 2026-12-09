import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { App } from './App';

const resumo = { usuario: { id: 'u1', email: 'ana@exemplo.com' }, conta: { id: 'c1', nome: 'Acme' } };
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: corpo === undefined ? {} : { 'content-type': 'application/json' } });

const prestador = {
  id: 'p1', cnpj: '12345678000195', razaoSocial: 'Acme TI Ltda', nomeFantasia: null, codigoMunicipio: '3550308', inscricaoMunicipal: null,
  email: 'contato@acme.com', opSimpNac: 3, regApTribSN: 1, anexoPadrao: 'III', atividadeSnPadrao: null,
  certificadoId: 'c1', certificadoTitular: 'ACME', certificadoValidoAte: new Date(Date.now() + 200 * 864e5).toISOString(),
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z',
};
const tomador = { id: 't1', tipo: 'pj', cnpj: '98765432000199', cpf: null, nif: null, motivoSemNif: null, nome: 'Cliente SA', email: null, telefone: null, endereco: null, criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z' };
const servico = (extra: Record<string, unknown> = {}) => ({
  id: 's1', prestadorId: 'p1', descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000',
  cIndOp: null, indFinal: 0, cAtivSN: null, tribISSQN: 1, confirmadoEm: '2026-02-01T00:00:00.000Z', confirmado: true,
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});
const recorrencia = (extra: Record<string, unknown> = {}) => ({
  id: 'r1', prestadorId: 'p1', tomadorId: 't1', servicoId: 's1', valorServico: '1500.00', descricao: null, diaEmissao: 5,
  inicio: '2026-01', fim: null, ativa: true, ultimaExecucao: null, ultimoErro: null,
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});
const nota = {
  id: 'n9', prestadorId: 'p1', tomadorId: 't1', servicoId: 's1', competencia: '2026-12-05', valorServico: '1500.00', descricao: 'x',
  dhEmi: '2026-12-05T12:00:00.000Z', serie: 1, numero: 9, idDps: 'DPS1', status: 'enfileirada', origem: 'recorrencia', recorrenciaId: 'r1',
  recorrenciaCompetencia: '2026-12-01', chaveAcesso: null, numeroNfse: null, chaveObjeto: null, sha256: null, errosSefin: null,
  ibsCbsOficial: null, ibsCbsPrevia: null, criadoEm: '2026-12-05T12:00:00.000Z', atualizadoEm: '2026-12-05T12:00:00.000Z', emitidaEm: null,
  fotografia: { prestador, tomador, servico: servico() },
};

type Rota = (req: Request) => Response | Promise<Response>;
function fetchFalso(rotas: Record<string, Rota>) {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const { pathname } = new URL(req.url);
      const texto = await req.clone().text();
      chamadas.push({ metodo: req.method, caminho: pathname.replace('/api', ''), corpo: texto ? JSON.parse(texto) : undefined });
      if (pathname === '/api/auth/eu') return json(200, resumo);
      const rota = rotas[`${req.method} ${pathname.replace('/api', '')}`];
      return rota ? rota(req) : json(404);
    }),
  );
  return chamadas;
}
const base = (): Record<string, Rota> => ({
  'GET /prestadores': () => json(200, [prestador]),
  'GET /tomadores': () => json(200, [tomador]),
  'GET /servicos': () => json(200, [servico(), servico({ id: 's2', descricao: 'Consultoria', confirmadoEm: null, confirmado: false })]),
});
function renderizar(rota = '/recorrencias') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('cria a recorrência com valor em string decimal e só serviços confirmados', async () => {
  let criada = false;
  const chamadas = fetchFalso({
    ...base(),
    'GET /recorrencias': () => json(200, criada ? [recorrencia()] : []),
    'POST /recorrencias': () => { criada = true; return json(201, recorrencia()); },
  });
  renderizar();
  await userEvent.click(await screen.findByRole('button', { name: 'Nova nota mensal' }));
  await userEvent.selectOptions(await screen.findByLabelText('Tomador'), 't1');
  const servicoSelect = await screen.findByLabelText('Serviço');
  await screen.findByRole('option', { name: 'Desenvolvimento de software' });
  expect(screen.queryByRole('option', { name: /Consultoria/ })).not.toBeInTheDocument();
  await userEvent.selectOptions(servicoSelect, 's1');
  await userEvent.type(screen.getByLabelText(/Valor mensal/), '150000');
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText(/todo dia 5/)).toBeInTheDocument();
  const post = chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/recorrencias')!;
  expect(post.corpo).toMatchObject({ prestadorId: 'p1', tomadorId: 't1', servicoId: 's1', valorServico: '1500.00', diaEmissao: 5, fim: null });
});

it('desativa a recorrência com PATCH ativa:false', async () => {
  const chamadas = fetchFalso({
    ...base(),
    'GET /recorrencias': () => json(200, [recorrencia()]),
    'PATCH /recorrencias/r1': () => json(200, recorrencia({ ativa: false })),
  });
  renderizar();
  await userEvent.click(await screen.findByRole('button', { name: 'Desativar' }));
  expect(chamadas.find((c) => c.metodo === 'PATCH')!.corpo).toEqual({ ativa: false });
});

it('gerar agora: nota criada leva à nota', async () => {
  fetchFalso({
    ...base(),
    'GET /recorrencias': () => json(200, [recorrencia()]),
    'POST /recorrencias/r1/gerar-agora': () => json(200, { criada: true, nota }),
  });
  renderizar();
  await userEvent.click(await screen.findByRole('button', { name: 'Gerar nota deste mês agora' }));
  expect(await screen.findByText(/Nota criada para este mês/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Ver a nota 1\/9/ })).toHaveAttribute('href', '/notas/n9');
});

it('gerar agora: informa quando o mês já tinha nota', async () => {
  fetchFalso({
    ...base(),
    'GET /recorrencias': () => json(200, [recorrencia()]),
    'POST /recorrencias/r1/gerar-agora': () => json(200, { criada: false, nota }),
  });
  renderizar();
  await userEvent.click(await screen.findByRole('button', { name: 'Gerar nota deste mês agora' }));
  expect(await screen.findByText(/já tinha nota/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Ver a nota/ })).toBeInTheDocument();
});

it('gerar agora: 422 com código vira mensagem em português', async () => {
  fetchFalso({
    ...base(),
    'GET /recorrencias': () => json(200, [recorrencia({ ativa: false })]),
    'POST /recorrencias/r1/gerar-agora': () => json(422, { statusCode: 422, message: 'x', codigo: 'RECORRENCIA_INATIVA' }),
  });
  renderizar();
  await userEvent.click(await screen.findByRole('button', { name: 'Gerar nota deste mês agora' }));
  expect(await screen.findByText('A recorrência está desativada. Ative-a para gerar a nota.')).toBeInTheDocument();
});

it('remover com 409 sugere desativar; último erro aparece em destaque', async () => {
  vi.stubGlobal('confirm', () => true);
  fetchFalso({
    ...base(),
    'GET /recorrencias': () => json(200, [recorrencia({ ultimoErro: 'Certificado vencido' })]),
    'DELETE /recorrencias/r1': () => json(409, { statusCode: 409, message: 'Já gerou notas' }),
  });
  renderizar();
  expect(await screen.findByText(/Último erro: Certificado vencido/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remover' }));
  expect(await screen.findByText(/Desative-a em vez de remover/)).toBeInTheDocument();
});

it('detalhe da nota mostra a origem recorrência com link', async () => {
  fetchFalso({ ...base(), 'GET /notas/n9': () => json(200, nota) });
  renderizar('/notas/n9');
  expect(await screen.findByRole('link', { name: 'ver recorrência' })).toHaveAttribute('href', '/recorrencias#r-r1');
});
