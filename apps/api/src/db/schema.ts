import { index, pgTable, text, timestamp, uniqueIndex, uuid, bigserial } from 'drizzle-orm/pg-core';

// Valores monetários e alíquotas: numeric com mode 'string' (nunca number).

/** Conta: o dono dos dados. Prestadores e tudo o mais pertencem a uma conta (ADR 0008). */
export const contas = pgTable('contas', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
});

export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    // E-mail sempre normalizado (minúsculas, sem espaços nas pontas).
    email: text('email').notNull(),
    senhaHash: text('senha_hash').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('usuarios_email_uq').on(t.email), index('usuarios_conta_idx').on(t.contaId)],
);

/** Sessão: o id é o SHA-256 do token do cookie; o token em si nunca é gravado. */
export const sessoes = pgTable(
  'sessoes',
  {
    idHash: text('id_hash').primaryKey(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
    ultimoUsoEm: timestamp('ultimo_uso_em', { withTimezone: true }).notNull().defaultNow(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
  },
  (t) => [index('sessoes_usuario_idx').on(t.usuarioId), index('sessoes_expira_idx').on(t.expiraEm)],
);

/** Tentativas de login que falharam, para o limite por e-mail + IP. */
export const tentativasLogin = pgTable(
  'tentativas_login',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    chave: text('chave').notNull(), // sha256(email|ip)
    em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tentativas_login_chave_idx').on(t.chave, t.em)],
);
