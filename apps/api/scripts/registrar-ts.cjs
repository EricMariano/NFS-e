// Pré-carregamento do script openapi:gerar: compila TS com SWC (decorators + metadata,
// como o Nest espera) e resolve imports relativos "./x.js" para "./x.ts" (convenção nodenext).
const Module = require('node:module');
const { existsSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
require('@swc-node/register');

const original = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...resto) {
  if (request.startsWith('.') && request.endsWith('.js') && parent?.filename) {
    const ts = resolve(dirname(parent.filename), request.slice(0, -3) + '.ts');
    if (existsSync(ts)) return ts;
  }
  return original.call(this, request, parent, ...resto);
};
