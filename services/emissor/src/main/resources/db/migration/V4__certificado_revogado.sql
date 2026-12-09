-- F7.2: certificado substituído ou removido pelo Prestador. Sem emissões, a linha é apagada;
-- com emissões (FK em emissoes), o material cifrado é zerado e a linha fica como metadado de auditoria.
ALTER TABLE certificados
    ALTER COLUMN pkcs12_cifrado DROP NOT NULL,
    ALTER COLUMN pkcs12_nonce   DROP NOT NULL,
    ALTER COLUMN senha_cifrada  DROP NOT NULL,
    ALTER COLUMN senha_nonce    DROP NOT NULL;
ALTER TABLE certificados ADD COLUMN revogado_em timestamptz;
-- Revogado = sem material; ativo = material completo.
ALTER TABLE certificados ADD CONSTRAINT certificados_material_revogacao CHECK (
    (revogado_em IS NULL AND pkcs12_cifrado IS NOT NULL AND pkcs12_nonce IS NOT NULL
        AND senha_cifrada IS NOT NULL AND senha_nonce IS NOT NULL)
    OR (revogado_em IS NOT NULL AND pkcs12_cifrado IS NULL AND pkcs12_nonce IS NULL
        AND senha_cifrada IS NULL AND senha_nonce IS NULL));
