package br.com.nfsesaas.emissor.certificado;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class CertificadoRepository {

    public record Metadados(UUID id, String cnpj, String titular, String serie, Instant validadeInicio,
            Instant validadeFim, Instant criadoEm) {
    }

    /** Linha completa, só para uso interno do emissor (nunca serializada). */
    public record Linha(UUID id, byte[] pkcs12Cifrado, byte[] pkcs12Nonce, byte[] senhaCifrada, byte[] senhaNonce,
            int chaveVersao) {
        @Override
        public String toString() {
            return "Linha[id=" + id + "]";
        }
    }

    private final JdbcClient jdbc;

    public CertificadoRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Metadados inserir(UUID id, CertificadoLeitor.Lido l, byte[] pkcs12, byte[] pkcs12Nonce, byte[] senha,
            byte[] senhaNonce, int chaveVersao) {
        return jdbc.sql("""
                INSERT INTO certificados (id, cnpj, titular, serie, validade_inicio, validade_fim,
                    pkcs12_cifrado, pkcs12_nonce, senha_cifrada, senha_nonce, chave_versao)
                VALUES (:id, :cnpj, :titular, :serie, :ini, :fim, :p12, :p12n, :sen, :senn, :ver)
                RETURNING id, cnpj, titular, serie, validade_inicio, validade_fim, criado_em
                """)
                .param("id", id).param("cnpj", l.cnpj()).param("titular", l.titular()).param("serie", l.serie())
                .param("ini", java.sql.Timestamp.from(l.validadeInicio()))
                .param("fim", java.sql.Timestamp.from(l.validadeFim()))
                .param("p12", pkcs12).param("p12n", pkcs12Nonce).param("sen", senha).param("senn", senhaNonce)
                .param("ver", chaveVersao)
                .query(CertificadoRepository::metadados).single();
    }

    public Optional<Metadados> buscarMetadados(UUID id) {
        return jdbc.sql("""
                SELECT id, cnpj, titular, serie, validade_inicio, validade_fim, criado_em
                FROM certificados WHERE id = :id AND revogado_em IS NULL
                """).param("id", id).query(CertificadoRepository::metadados).optional();
    }

    public Optional<Linha> buscarLinha(UUID id) {
        return jdbc.sql("""
                SELECT id, pkcs12_cifrado, pkcs12_nonce, senha_cifrada, senha_nonce, chave_versao
                FROM certificados WHERE id = :id AND revogado_em IS NULL
                """).param("id", id)
                .query((rs, n) -> new Linha(rs.getObject("id", UUID.class), rs.getBytes("pkcs12_cifrado"),
                        rs.getBytes("pkcs12_nonce"), rs.getBytes("senha_cifrada"), rs.getBytes("senha_nonce"),
                        rs.getInt("chave_versao")))
                .optional();
    }

    public enum Remocao { APAGADO, REVOGADO, NAO_ENCONTRADO }

    /**
     * Apaga o certificado; se já houver emissões que o referenciam (FK), zera o material cifrado e
     * mantém os metadados para auditoria. Idempotente: revogar de novo não faz nada.
     */
    public Remocao remover(UUID id) {
        int apagadas = jdbc.sql("""
                DELETE FROM certificados WHERE id = :id
                AND NOT EXISTS (SELECT 1 FROM emissoes WHERE certificado_id = :id)
                """).param("id", id).update();
        if (apagadas > 0) {
            return Remocao.APAGADO;
        }
        int revogadas = jdbc.sql("""
                UPDATE certificados SET pkcs12_cifrado = NULL, pkcs12_nonce = NULL,
                    senha_cifrada = NULL, senha_nonce = NULL, revogado_em = now()
                WHERE id = :id AND revogado_em IS NULL
                """).param("id", id).update();
        if (revogadas > 0) {
            return Remocao.REVOGADO;
        }
        boolean existe = jdbc.sql("SELECT count(*) FROM certificados WHERE id = :id").param("id", id)
                .query(Integer.class).single() > 0;
        return existe ? Remocao.REVOGADO : Remocao.NAO_ENCONTRADO;
    }

    private static Metadados metadados(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Metadados(rs.getObject("id", UUID.class), rs.getString("cnpj").trim(), rs.getString("titular"),
                rs.getString("serie"), rs.getTimestamp("validade_inicio").toInstant(),
                rs.getTimestamp("validade_fim").toInstant(), rs.getTimestamp("criado_em").toInstant());
    }
}
