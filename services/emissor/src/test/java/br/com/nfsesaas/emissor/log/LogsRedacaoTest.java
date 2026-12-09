package br.com.nfsesaas.emissor.log;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.read.ListAppender;

import br.com.nfsesaas.emissor.TesteBase;
import br.com.nfsesaas.emissor.certificado.CertificadoService;
import br.com.nfsesaas.emissor.certificado.CertificadosDeTeste;
import br.com.nfsesaas.emissor.dps.DpsFixtures;
import br.com.nfsesaas.emissor.dps.DpsRequisicao;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Tomador;
import br.com.nfsesaas.emissor.sefin.SefinCliente;
import br.com.nfsesaas.emissor.sefin.SefinConfiguracao;
import br.com.nfsesaas.emissor.sefin.ServidorSefinFalso;
import br.com.nfsesaas.emissor.sefin.ServidorSefinFalso.Resposta;
import tools.jackson.databind.json.JsonMapper;

/**
 * F7.1: com logging em TRACE (e o log de detalhes do Spring MVC ligado), cadastro de certificado, prévia,
 * assinatura e emissão completa não deixam senha, PKCS#12, token, assinatura nem documento do Tomador nos logs.
 */
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(properties = {
        "logging.level.root=TRACE",
        "logging.level.org.springframework.web=TRACE",
        "logging.level.org.springframework.jdbc=TRACE",
        "logging.level.software.amazon.awssdk=TRACE",
        "spring.mvc.log-request-details=true"})
class LogsRedacaoTest extends TesteBase {

    private static final String CNPJ = "12345678000195";
    private static final String SENHA = "S3nha-Ultra-Secreta-71c9";
    private static final String TOKEN = "token-de-teste";
    private static final String TOMADOR_CNPJ = "11222333000181";
    private static final String TOMADOR_CPF = "52998224725";
    private static final String CORRELACAO = "corr-f71-9a8b7c";
    private static final long NUMERO = 7_100_000_000L + (System.currentTimeMillis() % 1_000_000L);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final ServidorSefinFalso SEFIN;
    private static final Path TRUST;
    private static final CertificadosDeTeste.Gerado CERT;

    static {
        try {
            CERT = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
            var ks = java.security.KeyStore.getInstance("PKCS12");
            ks.load(new ByteArrayInputStream(CERT.pkcs12()), SENHA.toCharArray());
            SEFIN = new ServidorSefinFalso((java.security.cert.X509Certificate) ks.getCertificate(ks.aliases().nextElement()));
            TRUST = SEFIN.truststore(Files.createTempDirectory("trust"), "ts");
        } catch (Exception e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        SefinCliente sefinDeTeste(CertificadoService certificados) {
            var cfg = SefinConfiguracao.criar("producao-restrita", SEFIN.url(), "", true, java.time.Duration.ofSeconds(5),
                    java.time.Duration.ofSeconds(10), TRUST.toString(), "ts", "auto");
            return new SefinCliente(cfg, certificados::abrir);
        }
    }

    @Autowired
    MockMvc mvc;

    private static Level nivelAnterior;

    @BeforeAll
    static void guardarNivel() {
        nivelAnterior = ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).getLevel();
    }

    @AfterAll
    static void restaurarNivel() {
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).setLevel(nivelAnterior);
        ((Logger) LoggerFactory.getLogger("org.springframework.web")).setLevel(null);
        ((Logger) LoggerFactory.getLogger("org.springframework.jdbc")).setLevel(null);
        ((Logger) LoggerFactory.getLogger("software.amazon.awssdk")).setLevel(null);
    }

    private static String chave() {
        return "3550308" + "2" + "2" + CNPJ + String.format("%013d", NUMERO) + "2612" + "000000001" + "0";
    }

    private static String idDps() {
        return "DPS3550308" + "2" + CNPJ + "00001" + String.format("%015d", NUMERO);
    }

    private static String nfseXml() {
        return "<NFSe xmlns=\"http://www.sped.fazenda.gov.br/nfse\" versao=\"1.02\"><infNFSe Id=\"NFS" + chave()
                + "\"><nNFSe>" + NUMERO + "</nNFSe><dhProc>2026-12-09T10:00:05-03:00</dhProc>"
                + "<emit><CNPJ>" + CNPJ + "</CNPJ><xNome>Prestador</xNome></emit>"
                + "<DPS versao=\"1.02\"><infDPS Id=\"" + idDps() + "\"><serie>1</serie><nDPS>" + NUMERO + "</nDPS>"
                + "<dCompet>2026-12-09</dCompet><prest><CNPJ>" + CNPJ + "</CNPJ></prest>"
                + "<toma><CNPJ>" + TOMADOR_CNPJ + "</CNPJ><xNome>Cliente</xNome></toma>"
                + "<serv><cServ><cTribNac>010101</cTribNac></cServ></serv>"
                + "<valores><vServPrest><vServ>10000.00</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>";
    }

    private static DpsRequisicao dps(Tomador tomador) {
        var b = DpsFixtures.tomadorPjNacional();
        return new DpsRequisicao(b.serie(), NUMERO, b.competencia(), null, b.prestador(), tomador, b.servico(),
                b.valores(), b.ibsCbs());
    }

    private MvcResult json(String url, Object corpo, String correlacao) throws Exception {
        var req = post(url).header("X-Emissor-Token", TOKEN).contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(corpo));
        if (correlacao != null) {
            req.header("X-Correlation-Id", correlacao);
        }
        return mvc.perform(req).andReturn();
    }

    private static String valorDe(String xml, String tag) {
        var m = Pattern.compile("<" + tag + "[^>]*>([^<]+)</" + tag + ">").matcher(xml);
        assertThat(m.find()).as(tag).isTrue();
        return m.group(1).trim();
    }

    @Test
    void nadaSensivelNosLogsEmTraceECorrelacaoAparece(CapturedOutput saida) throws Exception {
        var raiz = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        raiz.setLevel(Level.TRACE);
        var logs = new ListAppender<ILoggingEvent>();
        logs.start();
        raiz.addAppender(logs);
        List<MvcResult> respostas = new ArrayList<>();
        String assinaturaPrevia;
        String certCorpo;
        try {
            // Cadastro do certificado.
            var cadastro = mvc.perform(multipart("/certificados")
                    .file(new MockMultipartFile("arquivo", "cert.pfx", "application/x-pkcs12", CERT.pkcs12()))
                    .param("senha", SENHA).param("cnpj", CNPJ).header("X-Emissor-Token", TOKEN)
                    .header("X-Correlation-Id", CORRELACAO)).andReturn();
            assertThat(cadastro.getResponse().getStatus()).isEqualTo(201);
            respostas.add(cadastro);
            UUID certId = UUID.fromString(JSON.readTree(cadastro.getResponse().getContentAsString()).get("id").asString());

            var tomadorPj = DpsFixtures.tomadorPjNacional().tomador();
            var tomadorCpf = new Tomador(null, TOMADOR_CPF, null, null, "Pessoa Fisica", tomadorPj.endereco(), null, null);

            // Prévia (com CNPJ e com CPF), assinatura e emissão.
            var previa = json("/dps/previa", dps(tomadorPj), CORRELACAO);
            var previaCpf = json("/dps/previa", dps(tomadorCpf), CORRELACAO);
            var assinada = json("/dps/assinar-previa", new Object() {
                public final UUID certificadoId = certId;
                public final DpsRequisicao dps = dps(tomadorPj);
            }, CORRELACAO);
            // Uma requisição com token errado e outra com correlação inválida.
            var semToken = mvc.perform(post("/emissoes").header("X-Emissor-Token", "errado-xyz")
                    .contentType(MediaType.APPLICATION_JSON).content("{}")).andReturn();
            SEFIN.requisicoes.clear();
            SEFIN.roteador = r -> new Resposta(201, "{\"chaveAcesso\":\"" + chave() + "\",\"nfseXmlGZipB64\":\""
                    + gzip(nfseXml()) + "\"}");
            var emissao = json("/emissoes", new Object() {
                public final UUID certificadoId = certId;
                public final DpsRequisicao dps = dps(tomadorPj);
            }, CORRELACAO);
            respostas.addAll(List.of(previa, previaCpf, assinada, semToken, emissao));

            assertThat(previa.getResponse().getStatus()).isEqualTo(200);
            assertThat(assinada.getResponse().getStatus()).isEqualTo(200);
            assertThat(emissao.getResponse().getStatus()).isEqualTo(200);
            assinaturaPrevia = valorDe(assinada.getResponse().getContentAsString(), "SignatureValue");
            certCorpo = valorDe(assinada.getResponse().getContentAsString(), "X509Certificate");

            // Header de resposta com o id enviado; id inválido é trocado por UUID; MDC limpo.
            assertThat(emissao.getResponse().getHeader("X-Correlation-Id")).isEqualTo(CORRELACAO);
            assertThat(semToken.getResponse().getStatus()).isEqualTo(401);
            assertThat(semToken.getResponse().getHeader("X-Correlation-Id")).isNotBlank();
            var invalido = json("/dps/previa", dps(tomadorPj), "../etc/passwd;x");
            respostas.add(invalido);
            assertThat(invalido.getResponse().getHeader("X-Correlation-Id")).matches("[0-9a-f-]{36}");
            assertThat(MDC.get("correlationId")).isNull();
            assertThat(MDC.get("idDps")).isNull();
        } finally {
            raiz.detachAppender(logs);
        }

        // Assinatura que foi de fato transmitida à Sefin (a mesma DPS, assinada na emissão).
        var envio = SEFIN.requisicoes.stream().filter(r -> r.metodo().equals("POST")).findFirst().orElseThrow();
        String b64 = JSON.readTree(envio.corpo()).get("dpsXmlGZipB64").asString();
        String xmlTransmitido;
        try (var gz = new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(b64)))) {
            xmlTransmitido = new String(gz.readAllBytes(), StandardCharsets.UTF_8);
        }
        String assinaturaEmissao = valorDe(xmlTransmitido, "SignatureValue");

        List<String> partes = new ArrayList<>();
        partes.add(saida.getAll());
        for (ILoggingEvent e : List.copyOf(logs.list)) {
            partes.add(e.getFormattedMessage());
            partes.add(e.getLoggerName());
            partes.add(e.getMDCPropertyMap().toString());
            partes.add(e.getArgumentArray() == null ? "" : java.util.Arrays.deepToString(e.getArgumentArray()));
            if (e.getThrowableProxy() != null) {
                partes.add(ThrowableProxyUtil.asString(e.getThrowableProxy()));
            }
        }
        String tudo = String.join("\n", partes);

        assertThat(logs.list).isNotEmpty();
        assertThat(tudo).contains("\"correlationId\":\"" + CORRELACAO + "\""); // JSON no console
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getMDCPropertyMap()).containsEntry("correlationId", CORRELACAO));
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getMDCPropertyMap()).containsEntry("idDps", idDps()));
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).startsWith("Sefin POST"));

        assertThat(tudo).doesNotContain(SENHA)
                .doesNotContain(TOKEN).doesNotContain("errado-xyz")
                .doesNotContain(Base64.getEncoder().encodeToString(CERT.pkcs12()).substring(0, 40))
                .doesNotContain("MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=") // chave mestra de teste
                .doesNotContain(assinaturaPrevia.substring(0, 40)).doesNotContain(assinaturaEmissao.substring(0, 40))
                .doesNotContain(certCorpo.substring(0, 40))
                .doesNotContain("<Signature").doesNotContain("SignatureValue").doesNotContain("<infDPS")
                .doesNotContain(TOMADOR_CNPJ).doesNotContain(TOMADOR_CPF)
                .doesNotContain("11.222.333/0001-81").doesNotContain("529.982.247-25");
        // O que o próprio teste devolveu ao cliente não conta como log; só garante que a captura é útil.
        assertThat(respostas).isNotEmpty();
    }

    private static String gzip(String texto) {
        try {
            return ServidorSefinFalso.gzipB64(texto);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

}
