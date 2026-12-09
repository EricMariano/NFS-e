-- Emissões idempotentes pelo Id da DPS (F1.6, ADR 0006). Uma linha por DPS.
CREATE TABLE emissoes (
    id_dps          varchar(45) PRIMARY KEY,
    certificado_id  uuid        NOT NULL REFERENCES certificados (id),
    cnpj_prestador  varchar(14) NOT NULL,
    -- SHA-256 do DTO recebido (sem emitidaEm): mesmo Id com conteúdo diferente vira 409.
    hash_requisicao char(64)    NOT NULL,
    -- dhEmi gravado na primeira tentativa: o reprocessamento monta o mesmo XML.
    dh_emi          timestamptz NOT NULL,
    status          varchar(24) NOT NULL,
    chave_acesso    varchar(50),
    numero          varchar(15),
    chave_objeto    text,
    sha256          char(64),
    -- Erros devolvidos pela Sefin (lista de {codigo, descricao, complemento}).
    erros_sefin     jsonb,
    -- Código/motivo local da última falha (sem dados sensíveis).
    ultimo_erro     text,
    tentativas      integer     NOT NULL DEFAULT 0,
    enviando_desde  timestamptz,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz NOT NULL DEFAULT now(),
    emitida_em      timestamptz,
    CONSTRAINT emissoes_status CHECK (status IN ('PENDENTE', 'ENVIANDO', 'EMITIDA', 'REJEITADA', 'FALHA_TRANSITORIA')),
    -- Linha EMITIDA sem objeto no bucket não pode existir (ADR 0006).
    CONSTRAINT emissoes_emitida_completa CHECK (status <> 'EMITIDA'
        OR (chave_acesso IS NOT NULL AND chave_objeto IS NOT NULL AND sha256 IS NOT NULL AND emitida_em IS NOT NULL))
);

CREATE INDEX emissoes_certificado_idx ON emissoes (certificado_id);
