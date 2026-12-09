import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';

const resumo = { usuario: { id: 'u1', email: 'ana@exemplo.com' }, conta: { id: 'c1', nome: 'Acme' } };

const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), {
    status,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
  });

const validade = () => new Date(Date.now() + 200 * 24 * 3600 * 1000).toISOString();

const prestador = (extra: Record<string, unknown> = {}) => ({
  id: 'p1', cnpj: '12345678000195', razaoSocial: 'Acme TI Ltda', nomeFantasia: null, codigoMunicipio: '3550308', inscricaoMunicipal: null,
  email: 'contato@acme.com', opSimpNac: 3, regApTribSN: 1, anexoPadrao: 'III', atividadeSnPadrao: null,
  certificadoId: 'c1', certificadoTitular: 'ACME', certificadoValidoAte: validade(),
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});

const tomador = { id: 't1', tipo: 'pj', cnpj: '98765432000199', cpf: null, nif: null, motivoSemNif: null, nome: 'Cliente SA', email: null, telefone: null, endereco: null, criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z' };

const servico = (extra: Record<string, unknown> = {}) => ({
  id: 's1', prestadorId: 'p1', descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000',
  cIndOp: null, indFinal: 0, cAtivSN: null, tribISSQN: 1, confirmadoEm: '2026-02-01T00:00:00.000Z', confirmado: true,
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});

const nota = (extra: Record<string, unknown> = {}) => ({
  id: 'n1', prestadorId: 'p1', tomadorId: 't1', servicoId: 's1', competencia: '2026-12-01', valorServico: '1500.00',
  descricao: 'Desenvolvimento de software', dhEmi: '2026-12-01T12:00:00.000Z', serie: 1, numero: 7,
  idDps: 'DPS355030821234567800019500001000000000000007', tomadorNome: 'Cliente SA', status: 'enfileirada', origem: 'manual', recorrenciaId: null, recorrenciaCompetencia: null,
  chaveAcesso: null, numeroNfse: null, chaveObjeto: null, sha256: null, errosSefin: null, ibsCbsOficial: null, ibsCbsPrevia: null,
  criadoEm: '2026-12-01T12:00:00.000Z', atualizadoEm: '2026-12-01T12:00:00.000Z', emitidaEm: null, ...extra,
});

const detalhe = (extra: Record<string, unknown> = {}) => ({ ...nota(extra), fotografia: { prestador: prestador(), tomador, servico: servico() } });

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

const cadastros = (): Record<string, Rota> => ({
  'GET /prestadores': () => json(200, [prestador()]),
  'GET /tomadores': () => json(200, [tomador]),
  'GET /servicos': () => json(200, [servico(), servico({ id: 's2', descricao: 'Consultoria', confirmadoEm: null, confirmado: false })]),
});

async function preencher() {
  await userEvent.selectOptions(await screen.findByLabelText('Tomador'), 't1');
  await userEvent.selectOptions(await screen.findByLabelText('Serviço'), 's1');
  await userEvent.type(screen.getByLabelText(/Valor do serviço/), '150000');
  await userEvent.click(screen.getByRole('button', { name: 'Revisar' }));
}

afterEach(() => vi.useRealTimers());

it('cria a nota: valor em string decimal, resumo antes do envio e vai para o detalhe', async () => {
  const chamadas = fetchFalso({
    ...cadastros(),
    'POST /notas': () => json(201, detalhe()),
    'GET /notas/n1': () => json(200, detalhe()),
  });
  renderizar('/notas/nova');

  // Prestador único vem selecionado; serviço não confirmado fica desabilitado, com link para confirmar.
  expect(await screen.findByText('Prestador: Acme TI Ltda')).toBeInTheDocument();
  expect(await screen.findByRole('option', { name: 'Consultoria (não confirmado)' })).toBeDisabled();
  expect(screen.getByRole('link', { name: 'confirmar a classificação' })).toHaveAttribute('href', '/servicos');

  await preencher();
  expect(screen.getByLabelText('Resumo da nota')).toHaveTextContent('R$ 1.500,00');
  expect(chamadas.some((c) => c.method === 'POST')).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: 'Emitir nota' }));

  const post = chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/api/notas'))!;
  const corpo = await post.json();
  expect(corpo).toMatchObject({ prestadorId: 'p1', tomadorId: 't1', servicoId: 's1', valorServico: '1500.00' });
  expect(typeof corpo.valorServico).toBe('string');
  expect(corpo.descricao).toBeUndefined();
  expect(await screen.findByRole('heading', { name: 'Nota 1/7' })).toBeInTheDocument();
  expect(screen.getByText('Na fila')).toBeInTheDocument();
});

it('avisa quando o Prestador não tem certificado', async () => {
  fetchFalso({ ...cadastros(), 'GET /prestadores': () => json(200, [prestador({ certificadoId: null, certificadoValidoAte: null })]) });
  renderizar('/notas/nova');
  const aviso = await screen.findByText(/não tem certificado A1/);
  expect(aviso).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Enviar o certificado' })).toHaveAttribute('href', '/prestadores');
});

it('traduz o erro 422 da criação', async () => {
  fetchFalso({
    ...cadastros(),
    'POST /notas': () => json(422, { statusCode: 422, message: 'x', codigo: 'CERTIFICADO_VENCIDO' }),
  });
  renderizar('/notas/nova');
  await preencher();
  await userEvent.click(screen.getByRole('button', { name: 'Emitir nota' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('O certificado A1 do Prestador está vencido');
});

it('atualiza o detalhe a cada 3 s e para quando a nota vira emitida', async () => {
  let n = 0;
  const chamadas = fetchFalso({
    'GET /notas/n1': () => {
      n++;
      return json(200, n < 3 ? detalhe({ status: 'processando' }) : detalhe({ status: 'emitida', numeroNfse: '42', chaveAcesso: 'A'.repeat(50) }));
    },
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  renderizar('/notas/n1');
  const consultas = () => chamadas.filter((c) => c.url.endsWith('/api/notas/n1')).length;

  await act(() => vi.advanceTimersByTimeAsync(10));
  expect(screen.getByText('Processando')).toBeInTheDocument();
  expect(consultas()).toBe(1);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(consultas()).toBe(2);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(consultas()).toBe(3);
  expect(screen.getByText('Emitida')).toBeInTheDocument();
  expect(screen.getByText('42')).toBeInTheDocument();

  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(consultas()).toBe(3);
});

const previaOk = { disponivel: true, motivo: null, competencia: '2027-03-15', baseCalculo: '1500.00', cbs: { aliquota: '2.22', valor: '33.30' }, ibs: { aliquota: '0.03', valor: '0.45' }, total: '33.75' };
const previaDe = (chamadas: Request[]) => chamadas.filter((c) => c.method === 'POST' && c.url.endsWith('/api/notas/previa'));

it('mostra a prévia de IBS e CBS depois da pausa na digitação, uma só chamada', async () => {
  const chamadas = fetchFalso({ ...cadastros(), 'POST /notas/previa': () => json(200, previaOk) });
  renderizar('/notas/nova');
  expect(await screen.findByText(/Escolha o Tomador, o Serviço e informe o valor/)).toBeInTheDocument();
  await userEvent.selectOptions(await screen.findByLabelText('Tomador'), 't1');
  await userEvent.selectOptions(await screen.findByLabelText('Serviço'), 's1');
  await userEvent.type(screen.getByLabelText(/Valor do serviço/), '150000');
  expect(previaDe(chamadas)).toHaveLength(0); // ainda dentro do atraso

  const previa = await screen.findByLabelText('Prévia de IBS e CBS');
  await vi.waitFor(() => expect(previa).toHaveTextContent('Total: R$ 33,75'), { timeout: 3000 });
  expect(previa).toHaveTextContent('CBS: R$ 33,30 (2,22%)');
  expect(previa).toHaveTextContent('IBS: R$ 0,45 (0,03%)');
  expect(previaDe(chamadas)).toHaveLength(1);
  const corpo = await previaDe(chamadas)[0]!.json();
  expect(corpo).toMatchObject({ prestadorId: 'p1', tomadorId: 't1', servicoId: 's1', valorServico: '1500.00' });
  expect(typeof corpo.valorServico).toBe('string');
  expect(chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/api/notas'))).toBe(false); // prévia não cria nota
});

it('prévia indisponível mostra o motivo (2026) e não bloqueia o Revisar', async () => {
  fetchFalso({
    ...cadastros(),
    'POST /notas/previa': () => json(200, { ...previaOk, disponivel: false, motivo: 'Em 2026 o Simples não recolhe IBS/CBS na NFS-e.', cbs: null, ibs: null, total: null, baseCalculo: null }),
  });
  renderizar('/notas/nova');
  await userEvent.selectOptions(await screen.findByLabelText('Tomador'), 't1');
  await userEvent.selectOptions(await screen.findByLabelText('Serviço'), 's1');
  await userEvent.type(screen.getByLabelText(/Valor do serviço/), '150000');
  await vi.waitFor(() => expect(screen.getByLabelText('Prévia de IBS e CBS')).toHaveTextContent('Em 2026 o Simples não recolhe IBS/CBS na NFS-e.'), { timeout: 3000 });
  expect(screen.getByRole('button', { name: 'Revisar' })).toBeEnabled();
});

it('erro ao calcular a prévia não impede de emitir', async () => {
  fetchFalso({ ...cadastros(), 'POST /notas/previa': () => json(502, { statusCode: 502, message: 'x' }) });
  renderizar('/notas/nova');
  await userEvent.selectOptions(await screen.findByLabelText('Tomador'), 't1');
  await userEvent.selectOptions(await screen.findByLabelText('Serviço'), 's1');
  await userEvent.type(screen.getByLabelText(/Valor do serviço/), '150000');
  await vi.waitFor(() => expect(screen.getByLabelText('Prévia de IBS e CBS')).toHaveTextContent('Não foi possível calcular a prévia agora'), { timeout: 3000 });
  expect(screen.getByRole('button', { name: 'Revisar' })).toBeEnabled();
});

it('lista notas com o nome do Tomador, status em português e filtra por status', async () => {
  const chamadas = fetchFalso({
    'GET /notas': () => json(200, { itens: [nota({ status: 'rejeitada' })], total: 1, pagina: 1, limite: 20 }),
  });
  renderizar('/notas');
  expect(await screen.findByText('Rejeitada', { selector: '.selo' })).toBeInTheDocument();
  expect(screen.getByText('Tomador: Cliente SA')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'emitida');
  await vi.waitFor(() => expect(chamadas.some((c) => c.url.includes('status=emitida'))).toBe(true));
  expect(chamadas.some((c) => c.url.includes('status=emitida'))).toBe(true);
});

it('mostra os erros da Sefin na nota rejeitada', async () => {
  fetchFalso({
    'GET /notas/n1': () => json(200, detalhe({ status: 'rejeitada', errosSefin: [{ codigo: 'E0202', descricao: 'Tomador igual ao prestador' }] })),
  });
  renderizar('/notas/n1');
  expect(await screen.findByText('E0202')).toBeInTheDocument();
  expect(screen.getByText(/Tomador igual ao prestador/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Baixar/ })).not.toBeInTheDocument();
});

it('baixa o DANFSe com credenciais e link temporário', async () => {
  const chamadas = fetchFalso({
    'GET /notas/n1': () => json(200, detalhe({ status: 'emitida', numeroNfse: '42', chaveAcesso: 'A'.repeat(50) })),
    'GET /notas/n1/danfse': () =>
      new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="chave.pdf"' } }),
  });
  const criar = vi.fn(() => 'blob:falso');
  const revogar = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: criar, revokeObjectURL: revogar }));
  const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe('chave.pdf');
    expect(this.href).toBe('blob:falso');
  });
  renderizar('/notas/n1');

  await userEvent.click(await screen.findByRole('button', { name: 'Baixar DANFSe (PDF)' }));
  await vi.waitFor(() => expect(clique).toHaveBeenCalledTimes(1));
  expect(criar).toHaveBeenCalledTimes(1);
  expect(chamadas.some((c) => c.url.endsWith('/api/notas/n1/danfse') && c.credentials === 'include')).toBe(true);
});

it('mostra mensagem amigável quando o download falha', async () => {
  fetchFalso({
    'GET /notas/n1': () => json(200, detalhe({ status: 'emitida', numeroNfse: '42', chaveAcesso: 'A'.repeat(50) })),
    'GET /notas/n1/xml': () => json(500, { statusCode: 500, message: 'x', codigo: 'XML_INTEGRIDADE' }),
  });
  renderizar('/notas/n1');
  await userEvent.click(await screen.findByRole('button', { name: 'Baixar XML' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('integridade');
});
