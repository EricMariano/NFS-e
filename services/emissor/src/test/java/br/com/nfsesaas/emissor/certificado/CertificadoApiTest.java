package br.com.nfsesaas.emissor.certificado;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

import tools.jackson.databind.ObjectMapper;

import br.com.nfsesaas.emissor.TesteBase;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.read.ListAppender;

class CertificadoApiTest extends TesteBase {

    private static final String CNPJ = "12345678000199";
    private static final String SENHA = "S3nha-Ultra-Secreta-9f3a";
    private static final String TOKEN = "token-de-teste";

    @Autowired
    MockMvc mvc;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    CertificadoService servico;

    private ListAppender<ILoggingEvent> logs;
    private Logger raiz;
    private Level nivelAnterior;

    @BeforeEach
    void capturarLogs() {
        raiz = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        nivelAnterior = raiz.getLevel();
        raiz.setLevel(Level.TRACE); // o mais verboso possível
        logs = new ListAppender<>();
        logs.start();
        raiz.addAppender(logs);
    }

    @AfterEach
    void soltarLogs() {
        raiz.detachAppender(logs);
        raiz.setLevel(nivelAnterior);
    }

    private MockMultipartHttpServletRequestBuilder envio(byte[] p12, String senha, String cnpj) {
        return multipart("/certificados")
                .file(new MockMultipartFile("arquivo", "cert.pfx", "application/x-pkcs12", p12))
                .param("senha", senha).param("cnpj", cnpj);
    }

    private MvcResult cadastrar(byte[] p12, String senha, String cnpj) throws Exception {
        return mvc.perform(envio(p12, senha, cnpj).header("X-Emissor-Token", TOKEN)).andReturn();
    }

    @Test
    void cadastraComCnpjNoSanEDevolveSoMetadados() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        MvcResult r = mvc.perform(envio(cert.pkcs12(), SENHA, "12.345.678/0001-99").header("X-Emissor-Token", TOKEN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.cnpj").value(CNPJ))
                .andExpect(jsonPath("$.titular").value("EMPRESA TESTE LTDA:" + CNPJ))
                .andExpect(jsonPath("$.validadeFim").exists())
                .andReturn();
        String corpo = r.getResponse().getContentAsString();
        assertThat(corpo).doesNotContain(SENHA).doesNotContainIgnoringCase("pkcs12").doesNotContainIgnoringCase("senha");

        String id = new ObjectMapper().readTree(corpo).get("id").asText();
        mvc.perform(get("/certificados/" + id).header("X-Emissor-Token", TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cnpj").value(CNPJ))
                .andExpect(jsonPath("$.senha").doesNotExist());
    }

    private UUID cadastrarValido() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        var r = cadastrar(cert.pkcs12(), SENHA, CNPJ);
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        return UUID.fromString(new ObjectMapper().readTree(r.getResponse().getContentAsString()).get("id").asText());
    }

    @Test
    void removerSemEmissoesApagaALinha() throws Exception {
        UUID id = cadastrarValido();
        mvc.perform(delete("/certificados/" + id)).andExpect(status().isUnauthorized());
        mvc.perform(delete("/certificados/" + id).header("X-Emissor-Token", TOKEN)).andExpect(status().isNoContent());
        assertThat(jdbc.sql("SELECT count(*) FROM certificados WHERE id = :id").param("id", id)
                .query(Integer.class).single()).isZero();
        assertThat(servico.abrir(id)).isEmpty();
        mvc.perform(get("/certificados/" + id).header("X-Emissor-Token", TOKEN)).andExpect(status().isNotFound());
        mvc.perform(delete("/certificados/" + id).header("X-Emissor-Token", TOKEN)).andExpect(status().isNotFound());
    }

    @Test
    void removerComEmissoesZeraOMaterialEMantemOsMetadados() throws Exception {
        UUID id = cadastrarValido();
        assertThat(servico.abrir(id)).isPresent();
        jdbc.sql("""
                INSERT INTO emissoes (id_dps, certificado_id, cnpj_prestador, hash_requisicao, dh_emi, status)
                VALUES (:dps, :cert, :cnpj, :hash, now(), 'PENDENTE')
                """).param("dps", "DPS-REVOGACAO-" + id.toString().substring(0, 8)).param("cert", id)
                .param("cnpj", CNPJ).param("hash", "a".repeat(64)).update();

        mvc.perform(delete("/certificados/" + id).header("X-Emissor-Token", TOKEN)).andExpect(status().isNoContent());

        var linha = jdbc.sql("""
                SELECT cnpj, titular, revogado_em IS NOT NULL AS revogado, pkcs12_cifrado IS NULL AS sem_p12,
                       pkcs12_nonce IS NULL AS sem_p12n, senha_cifrada IS NULL AS sem_senha, senha_nonce IS NULL AS sem_senhan
                FROM certificados WHERE id = :id
                """).param("id", id).query((rs, n) -> new boolean[] { rs.getBoolean("revogado"), rs.getBoolean("sem_p12"),
                        rs.getBoolean("sem_p12n"), rs.getBoolean("sem_senha"), rs.getBoolean("sem_senhan") }).single();
        assertThat(linha).containsExactly(true, true, true, true, true);
        assertThat(servico.abrir(id)).isEmpty();
        assertThat(servico.metadados(id)).isEmpty();
        // Idempotente: repetir não é erro.
        mvc.perform(delete("/certificados/" + id).header("X-Emissor-Token", TOKEN)).andExpect(status().isNoContent());
    }

    @Test
    void usaOCnDeFallbackQuandoNaoHaSan() throws Exception {
        var cert = CertificadosDeTeste.semSan("EMPRESA SEM SAN LTDA:" + CNPJ, SENHA);
        assertThat(cadastrar(cert.pkcs12(), SENHA, CNPJ).getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    void recusaCnpjDivergente() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        MvcResult r = cadastrar(cert.pkcs12(), SENHA, "11222333000181");
        assertThat(r.getResponse().getStatus()).isEqualTo(422);
        assertThat(r.getResponse().getContentAsString()).contains("CNPJ_DIVERGENTE");
    }

    @Test
    void recusaCertificadoVencido() throws Exception {
        var cert = CertificadosDeTeste.vencido(CNPJ, SENHA);
        MvcResult r = cadastrar(cert.pkcs12(), SENHA, CNPJ);
        assertThat(r.getResponse().getStatus()).isEqualTo(422);
        assertThat(r.getResponse().getContentAsString()).contains("VENCIDO");
    }

    @Test
    void recusaSenhaErrada() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        MvcResult r = cadastrar(cert.pkcs12(), "senha-errada-xyz", CNPJ);
        assertThat(r.getResponse().getStatus()).isEqualTo(422);
        assertThat(r.getResponse().getContentAsString()).contains("ARQUIVO_OU_SENHA_INVALIDO")
                .doesNotContain("senha-errada-xyz");
    }

    @Test
    void recusaArquivoQueNaoEPkcs12() throws Exception {
        MvcResult r = cadastrar("isto não é um certificado".getBytes(StandardCharsets.UTF_8), SENHA, CNPJ);
        assertThat(r.getResponse().getStatus()).isEqualTo(422);
    }

    @Test
    void recusaCnpjEsperadoMalFormado() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        assertThat(cadastrar(cert.pkcs12(), SENHA, "123").getResponse().getStatus()).isEqualTo(422);
    }

    @Test
    void exigeToken() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        mvc.perform(envio(cert.pkcs12(), SENHA, CNPJ)).andExpect(status().isUnauthorized());
        mvc.perform(envio(cert.pkcs12(), SENHA, CNPJ).header("X-Emissor-Token", "errado"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/certificados/" + UUID.randomUUID())).andExpect(status().isUnauthorized());
    }

    @Test
    void certificadoInexistenteDa404() throws Exception {
        mvc.perform(get("/certificados/" + UUID.randomUUID()).header("X-Emissor-Token", TOKEN))
                .andExpect(status().isNotFound());
    }

    @Test
    void certificadoEmRepousoEstaCifradoEAbreDeVolta() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        String id = new ObjectMapper().readTree(cadastrar(cert.pkcs12(), SENHA, CNPJ).getResponse()
                .getContentAsString()).get("id").asText();

        var linha = jdbc.sql("SELECT pkcs12_cifrado, senha_cifrada, chave_versao FROM certificados WHERE id = :id")
                .param("id", UUID.fromString(id))
                .query((rs, n) -> new Object[] {rs.getBytes(1), rs.getBytes(2), rs.getInt(3)}).single();
        assertThat(new String((byte[]) linha[0], StandardCharsets.ISO_8859_1))
                .doesNotContain(new String(cert.pkcs12(), StandardCharsets.ISO_8859_1).substring(0, 32));
        assertThat((byte[]) linha[0]).isNotEqualTo(cert.pkcs12());
        assertThat(new String((byte[]) linha[1], StandardCharsets.ISO_8859_1)).doesNotContain(SENHA);
        assertThat((int) linha[2]).isEqualTo(1);

        var aberto = servico.abrir(UUID.fromString(id)).orElseThrow();
        assertThat(aberto.cadeia()[0].getPublicKey()).isEqualTo(cert.chavePublica());
        assertThat(aberto.chave().getAlgorithm()).isEqualTo("RSA");
    }

    @Test
    void blobCopiadoParaOutraLinhaNaoDecifra() throws Exception {
        var a = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        var b = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        var mapper = new ObjectMapper();
        UUID idA = UUID.fromString(mapper.readTree(cadastrar(a.pkcs12(), SENHA, CNPJ).getResponse()
                .getContentAsString()).get("id").asText());
        UUID idB = UUID.fromString(mapper.readTree(cadastrar(b.pkcs12(), SENHA, CNPJ).getResponse()
                .getContentAsString()).get("id").asText());
        jdbc.sql("""
                UPDATE certificados t SET pkcs12_cifrado = s.pkcs12_cifrado, pkcs12_nonce = s.pkcs12_nonce
                FROM certificados s WHERE t.id = :b AND s.id = :a
                """).param("a", idA).param("b", idB).update();
        assertThatThrownBy(() -> servico.abrir(idB)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void senhaEConteudoNuncaAparecemNosLogs() throws Exception {
        var ok = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        var vencido = CertificadosDeTeste.vencido(CNPJ, SENHA);
        String senhaErrada = "OutraSenhaErrada-77aa";

        MvcResult sucesso = cadastrar(ok.pkcs12(), SENHA, CNPJ);
        String id = new ObjectMapper().readTree(sucesso.getResponse().getContentAsString()).get("id").asText();
        List<MvcResult> respostas = new ArrayList<>(List.of(sucesso,
                cadastrar(ok.pkcs12(), senhaErrada, CNPJ),
                cadastrar(ok.pkcs12(), SENHA, "11222333000181"),
                cadastrar(vencido.pkcs12(), SENHA, CNPJ),
                cadastrar("lixo".getBytes(StandardCharsets.UTF_8), SENHA, CNPJ),
                mvc.perform(get("/certificados/" + id).header("X-Emissor-Token", TOKEN)).andReturn()));
        // Provoca erro interno: parte obrigatória ausente.
        respostas.add(mvc.perform(multipart("/certificados").param("senha", SENHA).param("cnpj", CNPJ)
                .header("X-Emissor-Token", TOKEN)).andReturn());
        servico.abrir(UUID.fromString(id)).orElseThrow();

        List<String> saidas = new ArrayList<>();
        for (ILoggingEvent e : List.copyOf(logs.list)) {
            saidas.add(e.getFormattedMessage());
            saidas.add(e.getLoggerName());
            saidas.add(e.getMDCPropertyMap().toString());
            if (e.getThrowableProxy() != null) {
                saidas.add(ThrowableProxyUtil.asString(e.getThrowableProxy()));
            }
        }
        respostas.forEach(r -> {
            try {
                saidas.add(r.getResponse().getContentAsString());
            } catch (Exception ex) {
                throw new IllegalStateException(ex);
            }
        });
        String tudo = String.join("\n", saidas);
        assertThat(logs.list).isNotEmpty(); // a captura funciona
        assertThat(tudo).doesNotContain(SENHA).doesNotContain(senhaErrada);
        // Nem o PKCS#12 em Base64 nem a chave mestra de teste.
        assertThat(tudo).doesNotContain(java.util.Base64.getEncoder().encodeToString(ok.pkcs12()).substring(0, 40))
                .doesNotContain("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=");
    }
}
