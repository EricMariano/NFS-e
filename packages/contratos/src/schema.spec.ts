import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { expect, it } from 'vitest';

const raiz = new URL('../', import.meta.url);

it('schema.d.ts commitado corresponde ao openapi.json (rode `pnpm --filter @nfse/contratos gerar`)', async () => {
  const gerado = astToString(await openapiTS(new URL('openapi.json', raiz)));
  const atual = readFileSync(fileURLToPath(new URL('src/schema.d.ts', raiz)), 'utf8');
  // openapi-typescript escreve o cabeçalho + o AST; compara sem diferenças de quebra final de linha.
  expect(atual.trimEnd().endsWith(gerado.trimEnd())).toBe(true);
});
