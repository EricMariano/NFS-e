import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { App } from './App';

const resumo = { usuario: { id: 'u1', email: 'ana@exemplo.com' }, conta: { id: 'c1', nome: 'Acme' } };
const saude = { api: 'ok', dependencias: { postgres: { ok: true } } };

const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), {
    status,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
  });

/** Fetch falso com estado: só /auth/eu responde 200 depois de um login bem-sucedido. */
function fetchFalso(opcoes: { loginStatus?: number } = {}) {
  let logado = false;
  const chamadas: Request[] = [];
  const fn = vi.fn(async (req: Request) => {
    chamadas.push(req.clone());
    const { pathname } = new URL(req.url);
    if (pathname === '/api/auth/eu') return logado ? json(200, resumo) : json(401, { message: 'x' });
    if (pathname === '/api/auth/login') {
      if ((opcoes.loginStatus ?? 200) !== 200) return json(opcoes.loginStatus!, { message: 'x' });
      logado = true;
      return json(200, resumo);
    }
    if (pathname === '/api/auth/logout') {
      logado = false;
      return json(204);
    }
    if (pathname === '/api/saude') return json(200, saude);
    return json(404);
  });
  vi.stubGlobal('fetch', fn);
  return chamadas;
}

function renderizar(rota = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function preencherLogin(senha = 'senha-correta-123') {
  await userEvent.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
  await userEvent.type(screen.getByLabelText('Senha'), senha);
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

it('sem sessão, a rota protegida leva ao login; após entrar mostra o usuário e a saúde; sair volta ao login', async () => {
  const chamadas = fetchFalso();
  renderizar('/');

  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
  await preencherLogin();

  expect(await screen.findByText('ana@exemplo.com')).toBeInTheDocument();
  expect(await screen.findByText('postgres: ok')).toBeInTheDocument();

  const login = chamadas.find((c) => c.url.endsWith('/api/auth/login'))!;
  expect(login.credentials).toBe('include');
  expect(await login.json()).toEqual({ email: 'ana@exemplo.com', senha: 'senha-correta-123' });

  await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
  expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
});

it.each([
  [401, 'E-mail ou senha inválidos.'],
  [429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'],
])('login com resposta %i mostra mensagem em português', async (status, mensagem) => {
  fetchFalso({ loginStatus: status });
  renderizar('/entrar');
  await preencherLogin();
  expect(await screen.findByRole('alert')).toHaveTextContent(mensagem);
});
