import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from './banco-teste.js';

describe('banco de teste isolado', () => {
  let noAr = false;
  let a: BancoTeste;
  let b: BancoTeste;

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    a = await criarBancoTeste();
    b = await criarBancoTeste();
  });
  afterAll(async () => {
    await a?.encerrar();
    await b?.encerrar();
  });

  it('aplica as migrações no schema da execução', async (ctx) => {
    if (!noAr) ctx.skip();
    const r = await a.db.execute(sql`select count(*)::int as n from ${sql.identifier(a.schema)}."__drizzle_migrations"`);
    expect(r.rows[0]?.n).toBeGreaterThanOrEqual(1);
  });

  it('cada execução tem schema próprio e apagá-lo não afeta o outro', async (ctx) => {
    if (!noAr) ctx.skip();
    expect(a.schema).not.toBe(b.schema);
    await a.db.execute(sql`create table so_no_a (id int)`);
    const r = await b.db.execute(sql`select to_regclass('so_no_a') as t`);
    expect(r.rows[0]?.t).toBeNull();
  });

  it('encerrar remove o schema', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await criarBancoTeste();
    await c.encerrar();
    const r = await b.db.execute(sql`select count(*)::int as n from pg_namespace where nspname = ${c.schema}`);
    expect(r.rows[0]?.n).toBe(0);
  });
});
