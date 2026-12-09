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
    cnpj: text('cnpj').notNull(), // 14 caracteres [0-9A-Z], sem máscara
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

/**
 * Tomador: quem contrata o serviço. Pertence à conta (serve a todos os Prestadores dela).
 * Três tipos: `pj` (CNPJ nacional), `pf` (CPF) e `exterior` (NIF ou motivo de não ter).
 * As colunas espelham o grupo `toma` da DPS e o DTO do emissor (docs/pesquisa, seção do `toma`).
 */
export const tomadores = pgTable(
  'tomadores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    tipo: text('tipo').notNull(), // pj | pf | exterior
    cnpj: text('cnpj'), // 14 caracteres [0-9A-Z]; só no tipo pj
    cpf: text('cpf'), // 11 dígitos; só no tipo pf
    nif: text('nif'), // 1 a 40 caracteres; exterior (exclusivo com c_nao_nif)
    // toma/cNaoNIF: 1 = dispensado do NIF, 2 = não exigência do NIF (0 é rejeitado pela Sefin, E0226).
    cNaoNif: smallint('c_nao_nif'),
    nome: text('nome').notNull(), // xNome
    email: text('email'),
    telefone: text('telefone'), // 6 a 20 dígitos
    // Endereço (toma/end): xLgr, nro, xCpl, xBairro; todos null = sem endereço (só PF).
    logradouro: text('logradouro'),
    numero: text('numero'),
    complemento: text('complemento'),
    bairro: text('bairro'),
    // endNac: município IBGE (7 dígitos) e CEP (8 dígitos).
    municipio: text('municipio'),
    cep: text('cep'),
    // endExt: país ISO 3166 alfa-2 (não BR), código postal, cidade, estado/província/região.
    pais: text('pais'),
    codigoPostal: text('codigo_postal'),
    cidade: text('cidade'),
    estadoProvincia: text('estado_provincia'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('tomadores_conta_idx').on(t.contaId, t.nome),
    // Documento único por conta (índices parciais: a coluna é null nos outros tipos).
    uniqueIndex('tomadores_conta_cnpj_uq').on(t.contaId, t.cnpj).where(sql`${t.cnpj} is not null`),
    uniqueIndex('tomadores_conta_cpf_uq').on(t.contaId, t.cpf).where(sql`${t.cpf} is not null`),
    check('tomadores_tipo_ck', sql`${t.tipo} in ('pj','pf','exterior')`),
    // Exatamente a identificação do tipo: pj = CNPJ; pf = CPF; exterior = NIF ou cNaoNIF.
    check(
      'tomadores_identificacao_ck',
      sql`(${t.tipo} = 'pj' and ${t.cnpj} ~ '^[0-9A-Z]{14}$' and ${t.cpf} is null and ${t.nif} is null and ${t.cNaoNif} is null)
        or (${t.tipo} = 'pf' and ${t.cpf} ~ '^[0-9]{11}$' and ${t.cnpj} is null and ${t.nif} is null and ${t.cNaoNif} is null)
        or (${t.tipo} = 'exterior' and ${t.cnpj} is null and ${t.cpf} is null and ((${t.nif} is not null and ${t.cNaoNif} is null) or (${t.nif} is null and ${t.cNaoNif} in (1,2))))`,
    ),
    check('tomadores_nif_ck', sql`${t.nif} is null or length(${t.nif}) between 1 and 40`),
    check('tomadores_municipio_cep_ck', sql`(${t.municipio} is null and ${t.cep} is null) or (${t.municipio} ~ '^[0-9]{7}$' and ${t.cep} ~ '^[0-9]{8}$')`),
    check('tomadores_pais_ck', sql`${t.pais} is null or (${t.pais} ~ '^[A-Z]{2}$' and ${t.pais} <> 'BR')`),
    // Nacional e exterior são exclusivos.
    check('tomadores_endereco_exclusivo_ck', sql`${t.municipio} is null or ${t.pais} is null`),
    check('tomadores_telefone_ck', sql`${t.telefone} is null or ${t.telefone} ~ '^[0-9]{6,20}$'`),
  ],
);
