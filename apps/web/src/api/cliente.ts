import createClient from 'openapi-fetch';
import type { paths } from '@nfse/contratos';

// A API fica em /api (proxy do Vite em dev, nginx no container). O cookie de sessão vai junto (ADR 0008).
// O fetch é resolvido a cada chamada para que os testes possam trocá-lo.
export const api = createClient<paths>({
  baseUrl: '/api',
  credentials: 'include',
  fetch: (req) => globalThis.fetch(req),
});
