import { resolve } from 'node:path';

/** Contrato commitado em packages/contratos (relativo ao cwd = apps/api, via __dirname do fonte). */
export const CAMINHO_OPENAPI = resolve(__dirname, '../../../../packages/contratos/openapi.json');
