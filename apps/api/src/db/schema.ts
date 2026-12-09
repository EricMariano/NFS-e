import { sql } from 'drizzle-orm';
import { bigserial, check, index, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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

/**
 * Prestador: a empresa que emite a nota. Pertence a uma conta (ADR 0008); o CNPJ é
 * único dentro da conta. Dados fixos que a DPS do Prestador do Simples exige ficam aqui.
 */
export const prestadores = pgTable(
  'prestadores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    cnpj: text('cnpj').notNull(), // 14 dígitos, sem máscara
    razaoSocial: text('razao_social').notNull(),
    nomeFantasia: text('nome_fantasia'),
    // Município do endereço no cadastro CNPJ: vira cLocEmi da DPS (IBGE, 7 dígitos).
    codigoMunicipio: text('codigo_municipio').notNull(),
    inscricaoMunicipal: text('inscricao_municipal'),
    email: text('email').notNull(),
    // prest/regTrib/opSimpNac: 3 = ME/EPP. MEI (2) está fora do MVP.
    opSimpNac: smallint('op_simp_nac').notNull().default(3),
    // prest/regTrib/regApTribSN: 1 = tributos federais e ISSQN apurados pelo Simples.
    regApTribSN: smallint('reg_ap_trib_sn').notNull().default(1),
    // Anexo da LC 123/2006 padrão: I a V.
    anexoPadrao: text('anexo_padrao').notNull(),
    // serv/cServ/cAtvSN padrão (7, 8, 9, 10 a 14, 90); cada serviço pode sobrescrever (F2.3).
    atividadeSnPadrao: smallint('atividade_sn_padrao'),
    // Certificado A1: só metadados; o arquivo e a senha ficam cifrados no emissor (ADR 0009). Preenchidos na F2.2.
    certificadoId: text('certificado_id'),
    certificadoTitular: text('certificado_titular'),
    certificadoValidoAte: timestamp('certificado_valido_ate', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('prestadores_conta_cnpj_uq').on(t.contaId, t.cnpj),
    check('prestadores_op_simp_nac_ck', sql`${t.opSimpNac} = 3`),
    check('prestadores_reg_ap_trib_sn_ck', sql`${t.regApTribSN} between 1 and 3`),
    check('prestadores_anexo_ck', sql`${t.anexoPadrao} in ('I','II','III','IV','V')`),
  ],
);

/**
 * Serviço: o que o Prestador vende, já com a classificação fiscal que a DPS pede
 * (cServ, tribISSQN e o grupo IBSCBS). A classificação só vale para emitir depois de
 * confirmada pelo usuário (`confirmado_em`); qualquer mudança nela zera a confirmação.
 */
export const servicos = pgTable(
  'servicos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    prestadorId: uuid('prestador_id')
      .notNull()
      .references(() => prestadores.id, { onDelete: 'cascade' }),
    // serv/cServ/xDescServ
    descricao: text('descricao').notNull(),
    // serv/cServ/cNBS: 9 dígitos.
    nbs: text('nbs').notNull(),
    // serv/cServ/cTribNac: 6 dígitos (LC 116).
    cTribNac: text('c_trib_nac').notNull(),
    // IBSCBS/valores/trib/CST (3 dígitos) e cClassTrib (6 dígitos, começa pelo CST).
    cst: text('cst').notNull(),
    cClassTrib: text('c_class_trib').notNull(),
    // IBSCBS/cIndOp (6 dígitos): só com tributação; null quando o CST não tributa.
    cIndOp: text('c_ind_op'),
    // IBSCBS/indFinal: 1 = uso/consumo pessoal.
    indFinal: smallint('ind_final').notNull().default(0),
    // serv/cServ/cAtvSN: null = usa o padrão do Prestador.
    cAtivSN: smallint('c_ativ_sn'),
    // valores/trib/tribMun/tribISSQN: 1 tributável, 2 imunidade, 3 exportação, 4 não incidência.
    tribISSQN: smallint('trib_issqn').notNull().default(1),
    confirmadoEm: timestamp('confirmado_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('servicos_conta_prestador_idx').on(t.contaId, t.prestadorId),
    check('servicos_nbs_ck', sql`${t.nbs} ~ '^[0-9]{9}$'`),
    check('servicos_c_trib_nac_ck', sql`${t.cTribNac} ~ '^[0-9]{6}$'`),
    check('servicos_cst_ck', sql`${t.cst} ~ '^[0-9]{3}$'`),
    check('servicos_c_class_trib_ck', sql`${t.cClassTrib} ~ '^[0-9]{6}$' and left(${t.cClassTrib}, 3) = ${t.cst}`),
    check('servicos_c_ind_op_ck', sql`${t.cIndOp} is null or ${t.cIndOp} ~ '^[0-9]{6}$'`),
    check('servicos_ind_final_ck', sql`${t.indFinal} in (0,1)`),
    check('servicos_trib_issqn_ck', sql`${t.tribISSQN} between 1 and 4`),
  ],
);
