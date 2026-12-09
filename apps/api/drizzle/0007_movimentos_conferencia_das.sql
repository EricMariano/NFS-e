CREATE TABLE "conferencias_das" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"prestador_id" uuid NOT NULL,
	"competencia" text NOT NULL,
	"aliquota_informada" numeric(8, 4) NOT NULL,
	"valor_das" numeric(17, 2),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conferencias_das_competencia_ck" CHECK ("conferencias_das"."competencia" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "conferencias_das_aliquota_ck" CHECK ("conferencias_das"."aliquota_informada" >= 0 and "conferencias_das"."aliquota_informada" <= 100),
	CONSTRAINT "conferencias_das_valor_ck" CHECK ("conferencias_das"."valor_das" is null or "conferencias_das"."valor_das" >= 0)
);
--> statement-breakpoint
CREATE TABLE "movimentos_mensais" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"prestador_id" uuid NOT NULL,
	"competencia" text NOT NULL,
	"receita_bruta" numeric(17, 2) DEFAULT '0' NOT NULL,
	"folha" numeric(17, 2) DEFAULT '0' NOT NULL,
	"origem_receita" text DEFAULT 'manual' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movimentos_competencia_ck" CHECK ("movimentos_mensais"."competencia" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "movimentos_valores_ck" CHECK ("movimentos_mensais"."receita_bruta" >= 0 and "movimentos_mensais"."folha" >= 0),
	CONSTRAINT "movimentos_origem_ck" CHECK ("movimentos_mensais"."origem_receita" in ('manual','notas'))
);
--> statement-breakpoint
ALTER TABLE "prestadores" ADD COLUMN "data_inicio_atividade" date;--> statement-breakpoint
ALTER TABLE "prestadores" ADD COLUMN "data_opcao_simples" date;--> statement-breakpoint
ALTER TABLE "conferencias_das" ADD CONSTRAINT "conferencias_das_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conferencias_das" ADD CONSTRAINT "conferencias_das_prestador_id_prestadores_id_fk" FOREIGN KEY ("prestador_id") REFERENCES "prestadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_mensais" ADD CONSTRAINT "movimentos_mensais_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_mensais" ADD CONSTRAINT "movimentos_mensais_prestador_id_prestadores_id_fk" FOREIGN KEY ("prestador_id") REFERENCES "prestadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conferencias_das_prestador_competencia_uq" ON "conferencias_das" USING btree ("prestador_id","competencia");--> statement-breakpoint
CREATE INDEX "conferencias_das_conta_idx" ON "conferencias_das" USING btree ("conta_id");--> statement-breakpoint
CREATE UNIQUE INDEX "movimentos_prestador_competencia_uq" ON "movimentos_mensais" USING btree ("prestador_id","competencia");--> statement-breakpoint
CREATE INDEX "movimentos_conta_idx" ON "movimentos_mensais" USING btree ("conta_id");