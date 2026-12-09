-- F1.7: nota achada pelo Id da DPS que não confere com a DPS montada (número usado por outra operação).
ALTER TABLE emissoes DROP CONSTRAINT emissoes_status;
ALTER TABLE emissoes ADD CONSTRAINT emissoes_status CHECK (status IN
    ('PENDENTE', 'ENVIANDO', 'EMITIDA', 'REJEITADA', 'FALHA_TRANSITORIA', 'CONFLITO_NUMERACAO'));
-- Nomes dos campos que divergem, separados por vírgula (nunca valores de documento).
ALTER TABLE emissoes ADD COLUMN campos_divergentes text;
-- Conflito sem lista de campos não faz sentido, e conflito nunca tem objeto no bucket.
ALTER TABLE emissoes ADD CONSTRAINT emissoes_conflito_completo CHECK (status <> 'CONFLITO_NUMERACAO'
    OR (campos_divergentes IS NOT NULL AND chave_objeto IS NULL));
