CREATE TABLE "recorrencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"prestador_id" uuid NOT NULL,
	"tomador_id" uuid NOT NULL,
	"servico_id" uuid NOT NULL,
	"valor_servico" numeric(17, 2) NOT NULL,
	"descricao" text,
	"dia_emissao" smallint NOT NULL,
	"inicio" text NOT NULL,
	"fim" text,
	"ativa" boolean DEFAULT true NOT NULL,
	"ultima_execucao" timestamp with time zone,
	"ultimo_erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recorrencias_valor_ck" CHECK ("recorrencias"."valor_servico" > 0),
	CONSTRAINT "recorrencias_dia_ck" CHECK ("recorrencias"."dia_emissao" between 1 and 28),
	CONSTRAINT "recorrencias_inicio_ck" CHECK ("recorrencias"."inicio" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "recorrencias_fim_ck" CHECK ("recorrencias"."fim" is null or ("recorrencias"."fim" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and "recorrencias"."fim" >= "recorrencias"."inicio"))
);
--> statement-breakpoint
ALTER TABLE "recorrencias" ADD CONSTRAINT "recorrencias_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorrencias" ADD CONSTRAINT "recorrencias_prestador_id_prestadores_id_fk" FOREIGN KEY ("prestador_id") REFERENCES "prestadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorrencias" ADD CONSTRAINT "recorrencias_tomador_id_tomadores_id_fk" FOREIGN KEY ("tomador_id") REFERENCES "tomadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recorrencias" ADD CONSTRAINT "recorrencias_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "servicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recorrencias_conta_idx" ON "recorrencias" USING btree ("conta_id");--> statement-breakpoint
CREATE INDEX "recorrencias_ativas_idx" ON "recorrencias" USING btree ("ativa");--> statement-breakpoint
ALTER TABLE "notas" ADD CONSTRAINT "notas_recorrencia_id_recorrencias_id_fk" FOREIGN KEY ("recorrencia_id") REFERENCES "recorrencias"("id") ON DELETE restrict ON UPDATE no action;