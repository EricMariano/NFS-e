-- Custódia do certificado A1 (ADR 0009). O schema é criado pelo Flyway e as
-- tabelas ficam sem prefixo: o schema vem da configuração (emissor em produção).
CREATE TABLE certificados (
    id               uuid        PRIMARY KEY,
    cnpj             char(14)    NOT NULL,
    titular          text        NOT NULL,
    serie            text        NOT NULL,
    validade_inicio  timestamptz NOT NULL,
    validade_fim     timestamptz NOT NULL,
    -- PKCS#12 e senha cifrados com AES-256-GCM; cada campo tem o próprio nonce.
    pkcs12_cifrado   bytea       NOT NULL,
    pkcs12_nonce     bytea       NOT NULL,
    senha_cifrada    bytea       NOT NULL,
    senha_nonce      bytea       NOT NULL,
    chave_versao     integer     NOT NULL,
    criado_em        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT certificados_cnpj_formato CHECK (cnpj ~ '^[0-9]{14}$')
);

CREATE INDEX certificados_cnpj_idx ON certificados (cnpj);
