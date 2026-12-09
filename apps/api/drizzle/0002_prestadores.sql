CREATE TABLE "prestadores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"cnpj" text NOT NULL,
	"razao_social" text NOT NULL,
	"nome_fantasia" text,
	"codigo_municipio" text NOT NULL,
	"inscricao_municipal" text,
	"email" text NOT NULL,
	"op_simp_nac" smallint DEFAULT 3 NOT NULL,
	"reg_ap_trib_sn" smallint DEFAULT 1 NOT NULL,
	"anexo_padrao" text NOT NULL,
	"atividade_sn_padrao" smallint,
	"certificado_id" text,
	"certificado_titular" text,
	"certificado_valido_ate" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prestadores_op_simp_nac_ck" CHECK ("prestadores"."op_simp_nac" = 3),
	CONSTRAINT "prestadores_reg_ap_trib_sn_ck" CHECK ("prestadores"."reg_ap_trib_sn" between 1 and 3),
	CONSTRAINT "prestadores_anexo_ck" CHECK ("prestadores"."anexo_padrao" in ('I','II','III','IV','V'))
);
--> statement-breakpoint
ALTER TABLE "prestadores" ADD CONSTRAINT "prestadores_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prestadores_conta_cnpj_uq" ON "prestadores" USING btree ("conta_id","cnpj");