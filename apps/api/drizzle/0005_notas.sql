CREATE TABLE "notas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"prestador_id" uuid NOT NULL,
	"tomador_id" uuid NOT NULL,
	"servico_id" uuid NOT NULL,
	"competencia" date NOT NULL,
	"valor_servico" numeric(17, 2) NOT NULL,
	"descricao" text NOT NULL,
	"dh_emi" timestamp with time zone DEFAULT now() NOT NULL,
	"serie" smallint NOT NULL,
	"numero" bigint NOT NULL,
	"id_dps" text NOT NULL,
	"status" text DEFAULT 'enfileirada' NOT NULL,
	"origem" text DEFAULT 'manual' NOT NULL,
	"recorrencia_id" uuid,
	"recorrencia_competencia" date,
	"fotografia" jsonb NOT NULL,
	"chave_acesso" text,
	"numero_nfse" text,
	"chave_objeto" text,
	"sha256" text,
	"erros_sefin" jsonb,
	"ibs_cbs_oficial" jsonb,
	"ibs_cbs_previa" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"emitida_em" timestamp with time zone,
	CONSTRAINT "notas_status_ck" CHECK ("notas"."status" in ('rascunho','enfileirada','processando','emitida','rejeitada','erro')),
	CONSTRAINT "notas_origem_ck" CHECK ("notas"."origem" in ('manual','recorrencia')),
	CONSTRAINT "notas_recorrencia_ck" CHECK (("notas"."origem" = 'manual' and "notas"."recorrencia_id" is null and "notas"."recorrencia_competencia" is null) or ("notas"."origem" = 'recorrencia' and "notas"."recorrencia_id" is not null and "notas"."recorrencia_competencia" is not null)),
	CONSTRAINT "notas_valor_ck" CHECK ("notas"."valor_servico" > 0),
	CONSTRAINT "notas_serie_ck" CHECK ("notas"."serie" between 0 and 49999),
	CONSTRAINT "notas_numero_ck" CHECK ("notas"."numero" between 1 and 999999999999999),
	CONSTRAINT "notas_id_dps_ck" CHECK ("notas"."id_dps" ~ '^DPS[0-9]{7}2[0-9A-Z]{14}[0-9]{20}$')
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tipo" text NOT NULL,
	"chave_agregacao" text NOT NULL,
	"payload" jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"publicado_em" timestamp with time zone,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"ultimo_erro" text
);
--> statement-breakpoint
CREATE TABLE "series_dps" (
	"prestador_id" uuid NOT NULL,
	"serie" smallint NOT NULL,
	"proximo_numero" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "series_dps_prestador_id_serie_pk" PRIMARY KEY("prestador_id","serie"),
	CONSTRAINT "series_dps_serie_ck" CHECK ("series_dps"."serie" between 0 and 49999),
	CONSTRAINT "series_dps_proximo_ck" CHECK ("series_dps"."proximo_numero" between 1 and 1000000000000000)
);
--> statement-breakpoint
ALTER TABLE "prestadores" ADD COLUMN "serie_dps" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_prestador_id_prestadores_id_fk" FOREIGN KEY ("prestador_id") REFERENCES "prestadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_tomador_id_tomadores_id_fk" FOREIGN KEY ("tomador_id") REFERENCES "tomadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "servicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_dps" ADD CONSTRAINT "series_dps_prestador_id_prestadores_id_fk" FOREIGN KEY ("prestador_id") REFERENCES "prestadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notas_id_dps_uq" ON "notas" USING btree ("id_dps");--> statement-breakpoint
CREATE UNIQUE INDEX "notas_prestador_serie_numero_uq" ON "notas" USING btree ("prestador_id","serie","numero");--> statement-breakpoint
CREATE UNIQUE INDEX "notas_recorrencia_competencia_uq" ON "notas" USING btree ("recorrencia_id","recorrencia_competencia") WHERE "notas"."recorrencia_id" is not null;--> statement-breakpoint
CREATE INDEX "notas_conta_criada_idx" ON "notas" USING btree ("conta_id","criado_em");--> statement-breakpoint
CREATE INDEX "notas_conta_status_idx" ON "notas" USING btree ("conta_id","status");--> statement-breakpoint
CREATE INDEX "notas_conta_prestador_competencia_idx" ON "notas" USING btree ("conta_id","prestador_id","competencia");--> statement-breakpoint
CREATE UNIQUE INDEX "outbox_tipo_chave_uq" ON "outbox" USING btree ("tipo","chave_agregacao");--> statement-breakpoint
CREATE INDEX "outbox_pendentes_idx" ON "outbox" USING btree ("id") WHERE "outbox"."publicado_em" is null;--> statement-breakpoint
ALTER TABLE "prestadores" ADD CONSTRAINT "prestadores_serie_dps_ck" CHECK ("prestadores"."serie_dps" between 1 and 49999);