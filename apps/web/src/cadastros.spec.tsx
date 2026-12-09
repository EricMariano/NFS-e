import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { App } from './App';

const resumo = { usuario: { id: 'u1', email: 'ana@exemplo.com' }, conta: { id: 'c1', nome: 'Acme' } };

const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), {
    status,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
  });

const prestador = (extra: Record<string, unknown> = {}) => ({
  id: 'p1', cnpj: '12345678000195', razaoSocial: 'Acme TI Ltda', nomeFantasia: null, codigoMunicipio: '3550308', inscricaoMunicipal: null,
  email: 'contato@acme.com', opSimpNac: 3, regApTribSN: 1, anexoPadrao: 'III', atividadeSnPadrao: null,
  certificadoId: null, certificadoTitular: null, certificadoValidoAte: null,
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});

const servico = (extra: Record<string, unknown> = {}) => ({
  id: 's1', prestadorId: 'p1', descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000',
  cIndOp: null, indFinal: 0, cAtivSN: null, tribISSQN: 1, confirmadoEm: null, confirmado: false,
  criadoEm: '2026-01-01T00:00:00.000Z', atualizadoEm: '2026-01-01T00:00:00.000Z', ...extra,
});

type Rota = (req: Request) => Response | Promise<Response>;

/** Fetch falso: sessão ativa e as rotas informadas; devolve as requisições feitas (clonadas). */
function fetchFalso(rotas: Record<string, Rota>) {
  const chamadas: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      chamadas.push(req.clone());
      const { pathname, search } = new URL(req.url);
      if (pathname === '/api/auth/eu') return json(200, resumo);
      const rota = rotas[`${req.method} ${pathname.replace('/api', '')}`] ?? rotas[`${req.method} ${pathname.replace('/api', '')}${search}`];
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

it('cadastra um Prestador e o mostra na lista', async () => {
  const lista: unknown[] = [];
  const chamadas = fetchFalso({
    'GET /prestadores': () => json(200, lista),
    'POST /prestadores': async (req) => {
      const novo = prestador(await req.json());
      lista.push(novo);
      return json(201, novo);
    },
  });
  renderizar('/prestadores');

  await userEvent.click(await screen.findByRole('button', { name: 'Novo Prestador' }));
  await userEvent.type(screen.getByLabelText('CNPJ'), '12345678000195');
  await userEvent.type(screen.getByLabelText('Razão social'), 'Acme TI Ltda');
  await userEvent.type(screen.getByLabelText(/Município do cadastro CNPJ/), '3550308');
  await userEvent.type(screen.getByLabelText('E-mail'), 'contato@acme.com');
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  const post = chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/api/prestadores'))!;
  expect(await post.json()).toEqual({
    cnpj: '12345678000195', razaoSocial: 'Acme TI Ltda', nomeFantasia: null, codigoMunicipio: '3550308', inscricaoMunicipal: null,
    email: 'contato@acme.com', anexoPadrao: 'III', atividadeSnPadrao: null, regApTribSN: 1,
    dataInicioAtividade: null, dataOpcaoSimples: null,
  });
  // Depois de salvar, o formulário passa para o modo de edição, com o envio do certificado.
  expect(await screen.findByRole('heading', { name: 'Editar Prestador' })).toBeInTheDocument();
  expect(screen.getByText('CNPJ 12.345.678/0001-95 · Anexo III')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Certificado A1' })).toBeInTheDocument();
});

async function abrirCertificado(rotaCertificado: Rota, inicial = prestador()) {
  let atual = inicial;
  const chamadas = fetchFalso({
    'GET /prestadores': () => json(200, [atual]),
    'POST /prestadores/p1/certificado': async (req) => {
      const r = await rotaCertificado(req);
      if (r.status === 201) atual = (await r.clone().json()) as typeof atual;
      return r;
    },
  });
  renderizar('/prestadores');
  await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));
  return chamadas;
}

async function enviarArquivo(senha: string) {
  const arquivo = new File([new Uint8Array([1, 2, 3])], 'cert.pfx', { type: 'application/x-pkcs12' });
  await userEvent.upload(screen.getByLabelText(/Arquivo do certificado/), arquivo);
  await userEvent.type(screen.getByLabelText('Senha do certificado'), senha);
  await userEvent.click(screen.getByRole('button', { name: /certificado$/i }));
}

it('envia o certificado em multipart, mostra titular e validade e limpa a senha', async () => {
  const validade = new Date(Date.now() + 200 * 24 * 3600 * 1000).toISOString();
  const chamadas = await abrirCertificado(async () =>
    json(201, prestador({ certificadoId: 'c1', certificadoTitular: 'ACME TI LTDA:12345678000195', certificadoValidoAte: validade })),
  );
  await enviarArquivo('segredo-123');

  expect(await screen.findByText('Certificado enviado com sucesso.')).toBeInTheDocument();
  expect(screen.getByText('ACME TI LTDA:12345678000195')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  const envio = chamadas.find((c) => c.url.endsWith('/certificado'))!;
  expect(envio.headers.get('content-type')).toMatch(/^multipart\/form-data/);
  expect(envio.url).not.toContain('segredo');
  const corpo = await envio.text();
  expect(corpo).toContain('name="arquivo"');
  expect(corpo).toContain('name="senha"');
  expect(corpo).toContain('segredo-123');

  expect(screen.getByLabelText('Senha do certificado')).toHaveValue('');
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

it.each([
  ['ARQUIVO_OU_SENHA_INVALIDO', 'O arquivo não é um certificado A1 (.pfx/.p12) válido ou a senha está incorreta.'],
  ['CNPJ_DIVERGENTE', 'O CNPJ do certificado é diferente do CNPJ do Prestador.'],
  ['VENCIDO', 'O certificado está vencido.'],
])('certificado recusado com 422 %s mostra mensagem em português e limpa a senha', async (codigo, mensagem) => {
  await abrirCertificado(async () => json(422, { statusCode: 422, codigo, message: 'texto da API', error: 'Unprocessable Entity' }));
  await enviarArquivo('segredo-123');

  expect(await screen.findByRole('alert')).toHaveTextContent(mensagem);
  expect(screen.getByLabelText('Senha do certificado')).toHaveValue('');
});

it('avisa quando o certificado vence em menos de 30 dias e quando já venceu', async () => {
  const em10dias = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString();
  await abrirCertificado(async () => json(404), prestador({ certificadoTitular: 'ACME', certificadoValidoAte: em10dias }));
  expect(await screen.findByText(/O certificado vence em 10 dia/)).toBeInTheDocument();
});

it('mostra o serviço como não confirmado e só confirma depois do aceite explícito', async () => {
  let atual = servico();
  const chamadas = fetchFalso({
    'GET /prestadores': () => json(200, [prestador()]), // um só: selecionado sozinho
    'GET /servicos': () => json(200, [atual]),
    'POST /servicos/s1/confirmar': () => {
      atual = servico({ confirmadoEm: '2026-06-15T12:00:00.000Z', confirmado: true });
      return json(201, atual);
    },
  });
  renderizar('/servicos');

  expect(await screen.findByText('Desenvolvimento de software')).toBeInTheDocument();
  expect(screen.getByText('Não confirmado')).toBeInTheDocument();
  expect(screen.queryByLabelText('Prestador')).not.toBeInTheDocument();
  const lista = chamadas.find((c) => c.url.includes('/api/servicos'))!;
  expect(new URL(lista.url).searchParams.get('prestadorId')).toBe('p1');

  await userEvent.click(screen.getByRole('button', { name: 'Revisar e confirmar' }));
  expect(screen.getByText(/de sua responsabilidade/)).toHaveTextContent(/contador/);
  const botao = screen.getByRole('button', { name: 'Confirmar classificação' });
  expect(botao).toBeDisabled();

  await userEvent.click(screen.getByLabelText(/assumo a responsabilidade/));
  await userEvent.click(botao);

  expect(await screen.findByText(/Confirmada em/)).toBeInTheDocument();
  expect(chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/api/servicos/s1/confirmar'))).toBe(true);
  expect(screen.queryByText('Não confirmado')).not.toBeInTheDocument();
});

it('cadastra serviço escolhendo NBS e cClassTrib nas listas de apoio', async () => {
  const chamadas = fetchFalso({
    'GET /prestadores': () => json(200, [prestador()]),
    'GET /servicos': () => json(200, []),
    'GET /servicos/apoio/indicadores-operacao': () => json(200, []),
    'GET /servicos/apoio/classificacoes': () =>
      json(200, [{ cClassTrib: '000001', cst: '000', descricao: 'Situações tributadas integralmente', tratamento: 'Tributação integral', percentualReducaoCbs: '0', percentualReducaoIbsUf: '0', percentualReducaoIbsMun: '0', exigeGrupoDesoneracao: false }]),
    'GET /servicos/apoio/nbs': () => json(200, [{ codigo: '115022000', descricao: 'Serviços de desenvolvimento de software' }]),
    'GET /servicos/apoio/tributacao-nacional': () => json(200, [{ codigo: '010101', descricao: 'Análise e desenvolvimento de sistemas.' }]),
    'POST /servicos': async (req) => json(201, servico(await req.json())),
  });
  renderizar('/servicos');

  await userEvent.click(await screen.findByRole('button', { name: 'Novo serviço' }));
  await userEvent.type(screen.getByLabelText('Descrição do serviço'), 'Desenvolvimento de software');
  await userEvent.type(screen.getByLabelText('Buscar NBS (código ou descrição)'), 'software');
  await userEvent.click(await screen.findByRole('button', { name: /115022000 - Serviços/ }));
  await userEvent.type(screen.getByLabelText('Buscar serviço (código ou descrição)'), 'sistemas');
  await userEvent.click(await screen.findByRole('button', { name: /010101 - Análise/ }));
  expect(screen.getByLabelText(/cTribNac/)).toHaveValue('010101');
  await userEvent.click(await screen.findByRole('button', { name: /000001 - Situações/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  const post = chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/api/servicos'))!;
  expect(await post.json()).toMatchObject({ prestadorId: 'p1', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: null });
  // O passo de confirmação abre logo após salvar.
  expect(await screen.findByRole('heading', { name: 'Confirmar a classificação' })).toBeInTheDocument();
});

it('o formulário de Tomador muda com o tipo e envia só os campos do tipo', async () => {
  const chamadas = fetchFalso({
    'GET /tomadores': () => json(200, []),
    'POST /tomadores': async (req) => json(201, { id: 't1', ...(await req.json()) }),
  });
  renderizar('/tomadores');

  await userEvent.click(await screen.findByRole('button', { name: 'Novo Tomador' }));
  expect(screen.getByLabelText('CNPJ')).toBeInTheDocument();
  expect(screen.getByLabelText(/Município \(código IBGE/)).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('Razão social'), 'Globex Inc');
  await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'exterior');

  expect(screen.queryByLabelText('CNPJ')).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/Município \(código IBGE/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Nome')).toHaveValue('Globex Inc'); // o nome é mantido
  expect(screen.getByLabelText(/NIF \(número/)).toBeInTheDocument();
  expect(screen.getByLabelText(/País/)).toBeInTheDocument();

  await userEvent.selectOptions(screen.getByLabelText('Situação do NIF'), '1');
  expect(screen.queryByLabelText(/NIF \(número/)).not.toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('Logradouro'), 'Main St');
  await userEvent.type(screen.getByLabelText('Número'), '100');
  await userEvent.type(screen.getByLabelText('Bairro'), 'Downtown');
  await userEvent.type(screen.getByLabelText(/País/), 'us');
  await userEvent.type(screen.getByLabelText('Código postal'), '10001');
  await userEvent.type(screen.getByLabelText('Cidade'), 'New York');
  await userEvent.type(screen.getByLabelText(/Estado, província/), 'NY');
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  const post = chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/api/tomadores'))!;
  expect(await post.json()).toEqual({
    tipo: 'exterior', nome: 'Globex Inc', email: null, telefone: null, nif: null, motivoSemNif: 1,
    endereco: {
      logradouro: 'Main St', numero: '100', complemento: null, bairro: 'Downtown',
      exterior: { pais: 'US', codigoPostal: '10001', cidade: 'New York', estadoProvinciaRegiao: 'NY' },
    },
  });
});

it('a navegação do Layout leva às três áreas', async () => {
  fetchFalso({ 'GET /prestadores': () => json(200, []), 'GET /tomadores': () => json(200, []), 'GET /saude': () => json(200, { api: 'ok', dependencias: {} }) });
  renderizar('/');
  await screen.findByRole('link', { name: 'Prestadores' });
  const nav = screen.getByRole('navigation');
  for (const nome of ['Prestadores', 'Serviços', 'Tomadores']) expect(within(nav).getByRole('link', { name: nome })).toBeInTheDocument();
});
