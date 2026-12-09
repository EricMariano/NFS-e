import { writeFileSync } from 'node:fs';
import { gerarOpenApiJson } from '../src/openapi/gerar.js';
import { CAMINHO_OPENAPI } from '../src/openapi/caminho.js';

void gerarOpenApiJson().then((json) => {
  writeFileSync(CAMINHO_OPENAPI, json);
  console.log(`OpenAPI escrito em ${CAMINHO_OPENAPI}`);
});
