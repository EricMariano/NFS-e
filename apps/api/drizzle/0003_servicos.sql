CREATE TABLE "servicos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"prestador_id" uuid NOT NULL,
	"descricao" text NOT NULL,
	"nbs" text NOT NULL,
	"c_trib_nac" text NOT NULL,
	"cst" text NOT NULL,
	"c_class_trib" text NOT NULL,
	"c_ind_op" text,
	"ind_final" smallint DEFAULT 0 NOT NULL,
	"c_ativ_sn" smallint,
	"trib_issqn" smallint DEFAULT 1 NOT NULL,
	"confirmado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "servicos_nbs_ck" CHECK ("servicos"."nbs" ~ '^[0-9]{9}$'),
	CONSTRAINT "servicos_c_trib_nac_ck" CHECK ("servicos"."c_trib_nac" ~ '^[0-9]{6}$'),
	CONSTRAINT "servicos_cst_ck" CHECK ("servicos"."cst" ~ '^[0-9]{3}$'),
	CONSTRAINT "servicos_c_class_trib_ck" CHECK ("servicos"."c_class_trib" ~ '^[0-9]{6}$' and left("servicos"."c_class_trib", 3) = "servicos"."cst"),
	CONSTRAINT "servicos_c_ind_op_ck" CHECK ("servicos"."c_ind_op" is null or "servicos"."c_ind_op" ~ '^[0-9]{6}$'),
	CONSTRAINT "servicos_ind_final_ck" CHECK ("servicos"."ind_final" in (0,1)),
	CONSTRAINT "servicos_trib_issqn_ck" CHECK ("servicos"."trib_issqn" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "servicos" ADD CONSTRAINT "servicos_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servicos" ADD CONSTRAINT "servicos_prestador_id_prestadores_id_fk" FOREIGN KEY ("prestador_id") REFERENCES "prestadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "servicos_conta_prestador_idx" ON "servicos" USING btree ("conta_id","prestador_id");