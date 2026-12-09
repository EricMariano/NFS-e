import createClient from 'openapi-fetch';
import type { paths } from '@nfse/contratos';

// A API fica em /api (proxy do Vite em dev, nginx no container). O cookie de sessão vai junto (ADR 0008).
// O fetch é resolvido a cada chamada para que os testes possam trocá-lo.
export const api = createClient<paths>({
  baseUrl: '/api',
  credentials: 'include',
  fetch: (req) => globalThis.fetch(req),
});

/**
 * O contrato gerado não declara o parâmetro `{id}` das rotas (o Swagger não lê @Param de DTO; ver relatório).
 * O openapi-fetch monta a URL com `params.path` em tempo de execução; o tipo é ajustado aqui.
 */
export const paramId = (id: string) => ({ path: { id } }) as unknown as { path?: never };
