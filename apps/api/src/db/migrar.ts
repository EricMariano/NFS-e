import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Db } from './db.module.js';

/** `DB_MIGRAR_NO_INICIO`: padrão true fora de produção, false em produção. */
export function deveMigrarNoInicio(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.DB_MIGRAR_NO_INICIO;
  if (v !== undefined) return v === 'true';
  return env.NODE_ENV !== 'production';
}

/** Aplica as migrações pendentes (pasta `drizzle/` no cwd, ou `MIGRACOES_DIR`). */
export async function aplicarMigracoes(db: Db, env: NodeJS.ProcessEnv = process.env) {
  await migrate(db, { migrationsFolder: env.MIGRACOES_DIR ?? join(process.cwd(), 'drizzle') });
}
