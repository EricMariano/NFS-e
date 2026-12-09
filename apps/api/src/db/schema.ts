import { sql } from 'drizzle-orm';
import { bigint, bigserial, boolean, check, date, index, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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
    // Série da DPS usada nas notas novas (1 a 49999: emissão com aplicativo próprio; a 0 fica reservada).
    serieDps: smallint('serie_dps').notNull().default(1),
    // Data de abertura do CNPJ (início de atividade, para o RBT12 proporcional) e data da opção pelo Simples (F3.3).
    dataInicioAtividade: date('data_inicio_atividade', { mode: 'string' }),
    dataOpcaoSimples: date('data_opcao_simples', { mode: 'string' }),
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
    check('prestadores_serie_dps_ck', sql`${t.serieDps} between 1 and 49999`),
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

/**
 * Próximo número da DPS por CNPJ do Prestador e série (global, não por conta nem por
 * Prestador): a Sefin identifica a DPS por município, CNPJ, série e número, então dois
 * Prestadores com o mesmo CNPJ em contas diferentes dividem a mesma sequência.
 * O incremento é um único `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` dentro da
 * transação que grava a nota: o lock da linha serializa quem concorre e o rollback
 * desfaz o incremento (sem buracos).
 */
export const seriesDps = pgTable(
  'series_dps',
  {
    cnpj: text('cnpj').notNull(),
    serie: smallint('serie').notNull(),
    proximoNumero: bigint('proximo_numero', { mode: 'number' }).notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.cnpj, t.serie] }),
    check('series_dps_cnpj_ck', sql`${t.cnpj} ~ '^[0-9A-Z]{14}$'`),
    check('series_dps_serie_ck', sql`${t.serie} between 0 and 49999`),
    check('series_dps_proximo_ck', sql`${t.proximoNumero} between 1 and 1000000000000000`),
  ],
);

/**
 * Recorrência (F5): contrato fixo que gera uma nota por mês. `inicio` e `fim` são competências AAAA-MM
 * (texto, compara-se como string). Não é apagada se já gerou notas (as notas a referenciam com restrict);
 * nesse caso o usuário a desativa. `ultimo_erro` guarda por que a última geração falhou (null se deu certo).
 */
export const recorrencias = pgTable(
  'recorrencias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    prestadorId: uuid('prestador_id')
      .notNull()
      .references(() => prestadores.id, { onDelete: 'restrict' }),
    tomadorId: uuid('tomador_id')
      .notNull()
      .references(() => tomadores.id, { onDelete: 'restrict' }),
    servicoId: uuid('servico_id')
      .notNull()
      .references(() => servicos.id, { onDelete: 'restrict' }),
    valorServico: numeric('valor_servico', { precision: 17, scale: 2, mode: 'string' }).notNull(),
    descricao: text('descricao'),
    // 1 a 28: existe em todo mês (ver o DTO).
    diaEmissao: smallint('dia_emissao').notNull(),
    inicio: text('inicio').notNull(),
    fim: text('fim'),
    ativa: boolean('ativa').notNull().default(true),
    ultimaExecucao: timestamp('ultima_execucao', { withTimezone: true }),
    ultimoErro: text('ultimo_erro'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('recorrencias_conta_idx').on(t.contaId),
    index('recorrencias_ativas_idx').on(t.ativa),
    check('recorrencias_valor_ck', sql`${t.valorServico} > 0`),
    check('recorrencias_dia_ck', sql`${t.diaEmissao} between 1 and 28`),
    check('recorrencias_inicio_ck', sql`${t.inicio} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check('recorrencias_fim_ck', sql`${t.fim} is null or (${t.fim} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and ${t.fim} >= ${t.inicio})`),
  ],
);

export const STATUS_NOTA = ['rascunho', 'enfileirada', 'processando', 'emitida', 'rejeitada', 'erro'] as const;
export const ORIGENS_NOTA = ['manual', 'recorrencia'] as const;

/**
 * Nota: a DPS de um Prestador para um Tomador e a NFS-e que a Sefin devolve. Não é apagada
 * junto com os cadastros (restrict): o histórico fiscal fica. `fotografia` guarda os dados
 * de Prestador, Tomador e Serviço do momento da emissão, para editar o cadastro depois não
 * mudar a nota. Os campos de resultado são preenchidos pelo job de emissão (F4.3).
 */
export const notas = pgTable(
  'notas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    prestadorId: uuid('prestador_id')
      .notNull()
      .references(() => prestadores.id, { onDelete: 'restrict' }),
    tomadorId: uuid('tomador_id')
      .notNull()
      .references(() => tomadores.id, { onDelete: 'restrict' }),
    servicoId: uuid('servico_id')
      .notNull()
      .references(() => servicos.id, { onDelete: 'restrict' }),
    // dCompet (AAAA-MM-DD): data da prestação do serviço.
    competencia: date('competencia', { mode: 'string' }).notNull(),
    // vServ: numeric, string no JSON.
    valorServico: numeric('valor_servico', { precision: 17, scale: 2, mode: 'string' }).notNull(),
    descricao: text('descricao').notNull(),
    // dhEmi, fixado na criação: o reenvio da mesma DPS repete o valor original.
    dhEmi: timestamp('dh_emi', { withTimezone: true }).notNull().defaultNow(),
    serie: smallint('serie').notNull(),
    numero: bigint('numero', { mode: 'number' }).notNull(),
    // infDPS/@Id: 45 posições; identifica a nota no emissor e na fila.
    idDps: text('id_dps').notNull(),
    status: text('status').notNull().default('enfileirada'),
    origem: text('origem').notNull().default('manual'),
    // Só na origem `recorrencia` (F5).
    recorrenciaId: uuid('recorrencia_id').references(() => recorrencias.id, { onDelete: 'restrict' }),
    recorrenciaCompetencia: date('recorrencia_competencia', { mode: 'string' }),
    fotografia: jsonb('fotografia').notNull(),
    // Resultado (null até a emissão).
    chaveAcesso: text('chave_acesso'),
    numeroNfse: text('numero_nfse'),
    chaveObjeto: text('chave_objeto'),
    sha256: text('sha256'),
    errosSefin: jsonb('erros_sefin'),
    // IBS/CBS lidos do XML oficial da NFS-e e da prévia da calculadora.
    ibsCbsOficial: jsonb('ibs_cbs_oficial'),
    ibsCbsPrevia: jsonb('ibs_cbs_previa'),
    // pTotTribSN da DPS (alíquota efetiva aproximada, 2 casas): fixado na 1ª tentativa do job, para o reenvio
    // levar o mesmo conteúdo (o emissor recusa conteúdo diferente para o mesmo Id).
    pTotTribSn: numeric('p_tot_trib_sn', { precision: 5, scale: 2, mode: 'string' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
    emitidaEm: timestamp('emitida_em', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('notas_id_dps_uq').on(t.idDps),
    uniqueIndex('notas_prestador_serie_numero_uq').on(t.prestadorId, t.serie, t.numero),
    uniqueIndex('notas_recorrencia_competencia_uq')
      .on(t.recorrenciaId, t.recorrenciaCompetencia)
      .where(sql`${t.recorrenciaId} is not null`),
    index('notas_conta_criada_idx').on(t.contaId, t.criadoEm),
    index('notas_conta_status_idx').on(t.contaId, t.status),
    index('notas_conta_prestador_competencia_idx').on(t.contaId, t.prestadorId, t.competencia),
    check('notas_status_ck', sql`${t.status} in ('rascunho','enfileirada','processando','emitida','rejeitada','erro')`),
    check('notas_origem_ck', sql`${t.origem} in ('manual','recorrencia')`),
    check(
      'notas_recorrencia_ck',
      sql`(${t.origem} = 'manual' and ${t.recorrenciaId} is null and ${t.recorrenciaCompetencia} is null) or (${t.origem} = 'recorrencia' and ${t.recorrenciaId} is not null and ${t.recorrenciaCompetencia} is not null)`,
    ),
    check('notas_valor_ck', sql`${t.valorServico} > 0`),
    check('notas_serie_ck', sql`${t.serie} between 0 and 49999`),
    check('notas_numero_ck', sql`${t.numero} between 1 and 999999999999999`),
    check('notas_id_dps_ck', sql`${t.idDps} ~ '^DPS[0-9]{7}2[0-9A-Z]{14}[0-9]{20}$'`),
  ],
);

/**
 * Outbox transacional (ADR 0004): gravada na mesma transação da nota; o publicador (F4.2)
 * lê as linhas sem `publicado_em` e enfileira o job com a chave de agregação (Id da DPS) como jobId.
 */
export const outbox = pgTable(
  'outbox',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tipo: text('tipo').notNull(), // ex.: emitir_nfse
    chaveAgregacao: text('chave_agregacao').notNull(), // Id da DPS
    payload: jsonb('payload').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    publicadoEm: timestamp('publicado_em', { withTimezone: true }),
    tentativas: integer('tentativas').notNull().default(0),
    ultimoErro: text('ultimo_erro'),
  },
  (t) => [
    uniqueIndex('outbox_tipo_chave_uq').on(t.tipo, t.chaveAgregacao),
    index('outbox_pendentes_idx').on(t.id).where(sql`${t.publicadoEm} is null`),
  ],
);

export const ORIGENS_RECEITA = ['manual', 'notas'] as const;

/**
 * Receita bruta e folha de um mês, lançadas pelo usuário (F3.3). Alimentam o RBT12 e o Fator R.
 * `folha` = salários + pró-labore + encargos (definição do Fator R em docs/pesquisa/aliquota-efetiva-simples.md, seção 4).
 * `origem_receita` diz de onde veio a receita: digitada (`manual`) ou a soma das NFS-e emitidas (`notas`).
 */
export const movimentosMensais = pgTable(
  'movimentos_mensais',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    prestadorId: uuid('prestador_id')
      .notNull()
      .references(() => prestadores.id, { onDelete: 'cascade' }),
    // AAAA-MM
    competencia: text('competencia').notNull(),
    receitaBruta: numeric('receita_bruta', { precision: 17, scale: 2, mode: 'string' }).notNull().default('0'),
    folha: numeric('folha', { precision: 17, scale: 2, mode: 'string' }).notNull().default('0'),
    origemReceita: text('origem_receita').notNull().default('manual'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('movimentos_prestador_competencia_uq').on(t.prestadorId, t.competencia),
    index('movimentos_conta_idx').on(t.contaId),
    check('movimentos_competencia_ck', sql`${t.competencia} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check('movimentos_valores_ck', sql`${t.receitaBruta} >= 0 and ${t.folha} >= 0`),
    check('movimentos_origem_ck', sql`${t.origemReceita} in ('manual','notas')`),
  ],
);

/**
 * Alíquota efetiva que o usuário leu no extrato do DAS de uma competência (F3.3, ADR 0001), com o valor do DAS
 * se ele quiser guardá-lo. Serve só para conferir o cálculo do produto; nunca entra no cálculo.
 */
export const conferenciasDas = pgTable(
  'conferencias_das',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    prestadorId: uuid('prestador_id')
      .notNull()
      .references(() => prestadores.id, { onDelete: 'cascade' }),
    competencia: text('competencia').notNull(),
    // Em pontos percentuais, até 4 casas (como o extrato mostra).
    aliquotaInformada: numeric('aliquota_informada', { precision: 8, scale: 4, mode: 'string' }).notNull(),
    valorDas: numeric('valor_das', { precision: 17, scale: 2, mode: 'string' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('conferencias_das_prestador_competencia_uq').on(t.prestadorId, t.competencia),
    index('conferencias_das_conta_idx').on(t.contaId),
    check('conferencias_das_competencia_ck', sql`${t.competencia} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check('conferencias_das_aliquota_ck', sql`${t.aliquotaInformada} >= 0 and ${t.aliquotaInformada} <= 100`),
    check('conferencias_das_valor_ck', sql`${t.valorDas} is null or ${t.valorDas} >= 0`),
  ],
);
