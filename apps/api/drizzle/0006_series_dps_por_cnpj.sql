-- Numeração da DPS passa a ser por CNPJ + série (global). Converte os dados existentes:
-- se dois Prestadores têm o mesmo CNPJ e série, o próximo número é o maior dos dois.
ALTER TABLE "series_dps" RENAME TO "series_dps_antiga";--> statement-breakpoint
CREATE TABLE "series_dps" (
	"cnpj" text NOT NULL,
	"serie" smallint NOT NULL,
	"proximo_numero" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "series_dps_cnpj_serie_pk" PRIMARY KEY("cnpj","serie"),
	CONSTRAINT "series_dps_cnpj_ck" CHECK ("series_dps"."cnpj" ~ '^[0-9A-Z]{14}$'),
	CONSTRAINT "series_dps_serie_ck" CHECK ("series_dps"."serie" between 0 and 49999),
	CONSTRAINT "series_dps_proximo_ck" CHECK ("series_dps"."proximo_numero" between 1 and 1000000000000000)
);
--> statement-breakpoint
INSERT INTO "series_dps" ("cnpj", "serie", "proximo_numero")
SELECT p."cnpj", a."serie", max(a."proximo_numero")
FROM "series_dps_antiga" a JOIN "prestadores" p ON p."id" = a."prestador_id"
GROUP BY p."cnpj", a."serie";--> statement-breakpoint
DROP TABLE "series_dps_antiga";
