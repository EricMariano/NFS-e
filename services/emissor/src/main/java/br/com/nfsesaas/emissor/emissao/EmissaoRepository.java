package br.com.nfsesaas.emissor.emissao;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class EmissaoRepository {

    private static final String COLUNAS = """
            id_dps, certificado_id, cnpj_prestador, hash_requisicao, dh_emi, status, chave_acesso, numero,
            chave_objeto, sha256, erros_sefin::text AS erros_sefin, ultimo_erro, tentativas,
            (status = 'ENVIANDO' AND enviando_desde IS NOT NULL
                AND enviando_desde > now() - (:lease * interval '1 second')) AS em_andamento,
            criado_em, atualizado_em, emitida_em, campos_divergentes
            """;

    private final JdbcClient jdbc;

    public EmissaoRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Insere a linha PENDENTE se o Id da DPS ainda não existe (insert-on-conflict). */
    public void criarSeAusente(String idDps, UUID certificadoId, String cnpj, String hash, OffsetDateTime dhEmi) {
        jdbc.sql("""
                INSERT INTO emissoes (id_dps, certificado_id, cnpj_prestador, hash_requisicao, dh_emi, status)
                VALUES (:id, :cert, :cnpj, :hash, :dh, 'PENDENTE')
                ON CONFLICT (id_dps) DO NOTHING
                """).param("id", idDps).param("cert", certificadoId).param("cnpj", cnpj).param("hash", hash)
                .param("dh", dhEmi).update();
    }

    /** SELECT ... FOR UPDATE: serializa as chamadas concorrentes com o mesmo Id da DPS. */
    public Optional<Emissao> buscarComTrava(String idDps, Duration lease) {
        return jdbc.sql("SELECT " + COLUNAS + " FROM emissoes WHERE id_dps = :id FOR UPDATE")
                .param("id", idDps).param("lease", lease.toSeconds()).query(EmissaoRepository::mapear).optional();
    }

    public Optional<Emissao> buscar(String idDps) {
        return jdbc.sql("SELECT " + COLUNAS + " FROM emissoes WHERE id_dps = :id")
                .param("id", idDps).param("lease", 0L).query(EmissaoRepository::mapear).optional();
    }

    public void marcarEnviando(String idDps) {
        jdbc.sql("""
                UPDATE emissoes SET status = 'ENVIANDO', tentativas = tentativas + 1, enviando_desde = now(),
                    atualizado_em = now() WHERE id_dps = :id
                """).param("id", idDps).update();
    }

    public void marcarEmitida(String idDps, String chaveAcesso, String numero, String chaveObjeto, String sha256) {
        jdbc.sql("""
                UPDATE emissoes SET status = 'EMITIDA', chave_acesso = :chave, numero = :numero,
                    chave_objeto = :objeto, sha256 = :sha, erros_sefin = NULL, ultimo_erro = NULL,
                    enviando_desde = NULL, emitida_em = now(), atualizado_em = now() WHERE id_dps = :id
                """).param("id", idDps).param("chave", chaveAcesso).param("numero", numero)
                .param("objeto", chaveObjeto).param("sha", sha256).update();
    }

    /** Nota achada pelo Id não confere com a DPS: definitivo, sem objeto no bucket. */
    public void marcarConflitoNumeracao(String idDps, String camposDivergentes) {
        jdbc.sql("""
                UPDATE emissoes SET status = 'CONFLITO_NUMERACAO', campos_divergentes = :campos,
                    erros_sefin = NULL, ultimo_erro = 'DPS_NUMERO_JA_USADO', enviando_desde = NULL,
                    atualizado_em = now() WHERE id_dps = :id
                """).param("id", idDps).param("campos", camposDivergentes).update();
    }

    public void marcarRejeitada(String idDps, String errosJson, String ultimoErro) {
        marcarSemResultado(idDps, StatusEmissao.REJEITADA, errosJson, ultimoErro);
    }

    public void marcarFalhaTransitoria(String idDps, String errosJson, String ultimoErro) {
        marcarSemResultado(idDps, StatusEmissao.FALHA_TRANSITORIA, errosJson, ultimoErro);
    }

    private void marcarSemResultado(String idDps, StatusEmissao status, String errosJson, String ultimoErro) {
        jdbc.sql("""
                UPDATE emissoes SET status = :status, erros_sefin = CAST(:erros AS jsonb), ultimo_erro = :erro,
                    enviando_desde = NULL, atualizado_em = now() WHERE id_dps = :id
                """).param("id", idDps).param("status", status.name()).param("erros", errosJson)
                .param("erro", ultimoErro).update();
    }

    private static Emissao mapear(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Emissao(rs.getString("id_dps"), rs.getObject("certificado_id", UUID.class),
                rs.getString("cnpj_prestador"), rs.getString("hash_requisicao"),
                rs.getObject("dh_emi", OffsetDateTime.class), StatusEmissao.valueOf(rs.getString("status")),
                rs.getString("chave_acesso"), rs.getString("numero"), rs.getString("chave_objeto"),
                rs.getString("sha256"), rs.getString("erros_sefin"), rs.getString("ultimo_erro"),
                rs.getInt("tentativas"), rs.getBoolean("em_andamento"), rs.getObject("criado_em", OffsetDateTime.class),
                rs.getObject("atualizado_em", OffsetDateTime.class), rs.getObject("emitida_em", OffsetDateTime.class),
                rs.getString("campos_divergentes"));
    }
}
