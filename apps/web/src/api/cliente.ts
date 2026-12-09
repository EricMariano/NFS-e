import createClient from 'openapi-fetch';
import type { paths } from '@nfse/contratos';

export const CABECALHO_CORRELACAO = 'X-Correlation-Id';

// A API fica em /api (proxy do Vite em dev, nginx no container). O cookie de sessão vai junto (ADR 0008).
// O fetch é resolvido a cada chamada para que os testes possam trocá-lo.
export const api = createClient<paths>({
  baseUrl: '/api',
  credentials: 'include',
  fetch: (req) => globalThis.fetch(req),
});

// Id de correlação por requisição: a API o repassa a worker e emissor, e ele sai nos logs (F7.1).
api.use({
  onRequest({ request }) {
    request.headers.set(CABECALHO_CORRELACAO, crypto.randomUUID());
    return request;
  },
});
