import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { DATABASE_URL_PADRAO, type Db } from './db.module.js';
import * as schema from './schema.js';

// Testes rodam com cwd em apps/api.
const PASTA_MIGRACOES = join(process.cwd(), 'drizzle');

export type BancoTeste = { db: Db; pool: Pool; schema: string; encerrar: () => Promise<void> };

export function urlBancoTeste() {
  return process.env.DATABASE_URL ?? DATABASE_URL_PADRAO;
}

/** True se o Postgres responde; testes de integração usam para se pular. */
export async function postgresDisponivel(): Promise<boolean> {
  const pool = new Pool({ connectionString: urlBancoTeste(), connectionTimeoutMillis: 1500 });
  try {
    await pool.query('select 1');
    return true;
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

/**
 * Cria um schema exclusivo da execução, aplica as migrações nele e devolve um
 * cliente com search_path apontando para ele. `encerrar` apaga o schema.
 */
export async function criarBancoTeste(): Promise<BancoTeste> {
  const nome = `teste_${randomBytes(6).toString('hex')}`;
  const admin = new Pool({ connectionString: urlBancoTeste(), max: 1 });
  await admin.query(`create schema "${nome}"`);
  const pool = new Pool({ connectionString: urlBancoTeste(), options: `-c search_path=${nome}` });
  const db = drizzle(pool, { schema });
  try {
    await migrate(db, { migrationsFolder: PASTA_MIGRACOES, migrationsSchema: nome });
  } catch (e) {
    await pool.end();
    await admin.query(`drop schema "${nome}" cascade`);
    await admin.end();
    throw e;
  }
  return {
    db,
    pool,
    schema: nome,
    encerrar: async () => {
      await pool.end();
      await admin.query(`drop schema "${nome}" cascade`);
      await admin.end();
    },
  };
}
