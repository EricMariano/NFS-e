CREATE TABLE "tomadores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"cnpj" text,
	"cpf" text,
	"nif" text,
	"c_nao_nif" smallint,
	"nome" text NOT NULL,
	"email" text,
	"telefone" text,
	"logradouro" text,
	"numero" text,
	"complemento" text,
	"bairro" text,
	"municipio" text,
	"cep" text,
	"pais" text,
	"codigo_postal" text,
	"cidade" text,
	"estado_provincia" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tomadores_tipo_ck" CHECK ("tomadores"."tipo" in ('pj','pf','exterior')),
	CONSTRAINT "tomadores_identificacao_ck" CHECK (("tomadores"."tipo" = 'pj' and "tomadores"."cnpj" ~ '^[0-9A-Z]{14}$' and "tomadores"."cpf" is null and "tomadores"."nif" is null and "tomadores"."c_nao_nif" is null)
        or ("tomadores"."tipo" = 'pf' and "tomadores"."cpf" ~ '^[0-9]{11}$' and "tomadores"."cnpj" is null and "tomadores"."nif" is null and "tomadores"."c_nao_nif" is null)
        or ("tomadores"."tipo" = 'exterior' and "tomadores"."cnpj" is null and "tomadores"."cpf" is null and (("tomadores"."nif" is not null and "tomadores"."c_nao_nif" is null) or ("tomadores"."nif" is null and "tomadores"."c_nao_nif" in (1,2))))),
	CONSTRAINT "tomadores_nif_ck" CHECK ("tomadores"."nif" is null or length("tomadores"."nif") between 1 and 40),
	CONSTRAINT "tomadores_municipio_cep_ck" CHECK (("tomadores"."municipio" is null and "tomadores"."cep" is null) or ("tomadores"."municipio" ~ '^[0-9]{7}$' and "tomadores"."cep" ~ '^[0-9]{8}$')),
	CONSTRAINT "tomadores_pais_ck" CHECK ("tomadores"."pais" is null or ("tomadores"."pais" ~ '^[A-Z]{2}$' and "tomadores"."pais" <> 'BR')),
	CONSTRAINT "tomadores_endereco_exclusivo_ck" CHECK ("tomadores"."municipio" is null or "tomadores"."pais" is null),
	CONSTRAINT "tomadores_telefone_ck" CHECK ("tomadores"."telefone" is null or "tomadores"."telefone" ~ '^[0-9]{6,20}$')
);
--> statement-breakpoint
ALTER TABLE "tomadores" ADD CONSTRAINT "tomadores_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tomadores_conta_idx" ON "tomadores" USING btree ("conta_id","nome");--> statement-breakpoint
CREATE UNIQUE INDEX "tomadores_conta_cnpj_uq" ON "tomadores" USING btree ("conta_id","cnpj") WHERE "tomadores"."cnpj" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "tomadores_conta_cpf_uq" ON "tomadores" USING btree ("conta_id","cpf") WHERE "tomadores"."cpf" is not null;