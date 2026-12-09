import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { postgresDisponivel, urlBancoTeste } from './banco-teste.js';

const PASTA = join(process.cwd(), 'drizzle');
const comandos = (arq: string) =>
  readFileSync(join(PASTA, arq), 'utf8').split('--> statement-breakpoint').map((c) => c.trim()).filter(Boolean);

describe('migração 0006: series_dps por CNPJ', () => {
  it('converte os dados; CNPJ e série repetidos ficam com o maior próximo número', async (ctx) => {
    if (!(await postgresDisponivel())) ctx.skip();
    const nome = `teste_${randomBytes(6).toString('hex')}`;
    const admin = new Pool({ connectionString: urlBancoTeste(), max: 1 });
    await admin.query(`create schema "${nome}"`);
    const pool = new Pool({ connectionString: urlBancoTeste(), options: `-c search_path=${nome}`, max: 1 });
    try {
      const journal = JSON.parse(readFileSync(join(PASTA, 'meta/_journal.json'), 'utf8')) as { entries: { tag: string }[] };
      const tags = journal.entries.map((e) => e.tag);
      const i6 = tags.indexOf('0006_series_dps_por_cnpj');
      expect(i6).toBeGreaterThan(0);
      for (const tag of tags.slice(0, i6)) for (const c of comandos(`${tag}.sql`)) await pool.query(c);

      const conta = (await pool.query<{ id: string }>(`insert into contas (nome) values ('c') returning id`)).rows[0]!.id;
      const prest = async (cnpj: string) =>
        (await pool.query<{ id: string }>(
          `insert into prestadores (conta_id, cnpj, razao_social, codigo_municipio, email, anexo_padrao) values ($1,$2,'R','3550308','a@a.com','III') returning id`,
          [conta, cnpj],
        )).rows[0]!.id;
      const outraConta = (await pool.query<{ id: string }>(`insert into contas (nome) values ('d') returning id`)).rows[0]!.id;
      const p1 = await prest('11222333000181');
      const p2 = (await pool.query<{ id: string }>(
        `insert into prestadores (conta_id, cnpj, razao_social, codigo_municipio, email, anexo_padrao) values ($1,'11222333000181','R','3550308','a@a.com','III') returning id`,
        [outraConta],
      )).rows[0]!.id;
      const p3 = await prest('99888777000161');
      for (const [p, serie, prox] of [[p1, 1, 5], [p2, 1, 9], [p2, 2, 3], [p3, 1, 2]] as const) {
        await pool.query(`insert into series_dps (prestador_id, serie, proximo_numero) values ($1,$2,$3)`, [p, serie, prox]);
      }

      for (const c of comandos(`${tags[i6]}.sql`)) await pool.query(c);
      const r = await pool.query<{ cnpj: string; serie: number; proximo_numero: string }>(
        `select cnpj, serie, proximo_numero from series_dps order by cnpj, serie`,
      );
      expect(r.rows.map((x) => [x.cnpj, x.serie, Number(x.proximo_numero)])).toEqual([
        ['11222333000181', 1, 9],
        ['11222333000181', 2, 3],
        ['99888777000161', 1, 2],
      ]);
    } finally {
      await pool.end();
      await admin.query(`drop schema "${nome}" cascade`);
      await admin.end();
    }
  });
});
