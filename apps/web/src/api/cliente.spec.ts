import { afterEach, expect, it, vi } from 'vitest';
import { api, CABECALHO_CORRELACAO } from './cliente';

afterEach(() => vi.unstubAllGlobals());

it('envia um X-Correlation-Id novo (UUID) em cada requisição', async () => {
  const ids: (string | null)[] = [];
  vi.stubGlobal('fetch', vi.fn(async (req: Request) => {
    ids.push(req.headers.get(CABECALHO_CORRELACAO));
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
  await api.GET('/auth/eu');
  await api.GET('/auth/eu');
  expect(ids).toHaveLength(2);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(ids[0]).not.toBe(ids[1]);
});
