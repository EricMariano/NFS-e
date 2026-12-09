package br.com.nfsesaas.emissor.emissao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.zip.GZIPInputStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import br.com.nfsesaas.emissor.S3Teste;
import br.com.nfsesaas.emissor.TesteBase;
import br.com.nfsesaas.emissor.certificado.CertificadoService;
import br.com.nfsesaas.emissor.certificado.CertificadosDeTeste;
import br.com.nfsesaas.emissor.dps.DpsFixtures;
import br.com.nfsesaas.emissor.dps.DpsRequisicao;
import br.com.nfsesaas.emissor.sefin.SefinCliente;
import br.com.nfsesaas.emissor.sefin.SefinConfiguracao;
import br.com.nfsesaas.emissor.sefin.ServidorSefinFalso;
import br.com.nfsesaas.emissor.sefin.ServidorSefinFalso.Resposta;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Emissão ponta a ponta: Sefin falsa (HTTPS com mTLS), Postgres do compose e S3 real (Versity) com Object Lock. */
class EmissaoApiTest extends TesteBase {

    private static final String CNPJ = "12345678000195";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final AtomicLong SEQ = new AtomicLong(System.currentTimeMillis() % 100_000_000L * 1000);
    private static final ServidorSefinFalso SEFIN;
    private static final Path TRUST;
    private static final byte[] P12;

    static {
        try {
            var gerado = CertificadosDeTeste.comCnpjNoSan(CNPJ, "senha-de-teste");
            P12 = gerado.pkcs12();
            var ks = java.security.KeyStore.getInstance("PKCS12");
            ks.load(new ByteArrayInputStream(P12), "senha-de-teste".toCharArray());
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
    @Autowired
    CertificadoService certificados;
    @Autowired
    EmissaoRepository repo;
    @MockitoSpyBean
    ArmazenamentoXml armazenamento;
    @MockitoSpyBean
    EmissaoRepository repoSpy;

    private static volatile UUID certId;

    @BeforeEach
    void preparar() {
        reset(armazenamento, repoSpy);
        SEFIN.requisicoes.clear();
        SEFIN.roteador = r -> new Resposta(404, "");
        synchronized (EmissaoApiTest.class) {
            if (certId == null) {
                certId = certificados.cadastrar(P12, "senha-de-teste".toCharArray(), CNPJ).id();
            }
        }
    }

    // ---- utilitários ----

    private static DpsRequisicao dps(long numero) {
        var b = DpsFixtures.tomadorPjNacional();
        return new DpsRequisicao(b.serie(), numero, b.competencia(), null, b.prestador(), b.tomador(), b.servico(),
                b.valores(), b.ibsCbs());
    }

    private static String idDps(long numero) {
        return "DPS3550308" + "2" + CNPJ + "00001" + String.format("%015d", numero);
    }

    private static String chave(long numero) {
        return "3550308" + "2" + "2" + CNPJ + String.format("%013d", numero) + "2612" + "000000001" + "0";
    }

    private static String nfseXml(long numero) {
        return "<NFSe xmlns=\"http://www.sped.fazenda.gov.br/nfse\" versao=\"1.02\"><infNFSe Id=\"NFS" + chave(numero)
                + "\"><nNFSe>" + numero + "</nNFSe><dhProc>2026-12-09T10:00:05-03:00</dhProc></infNFSe></NFSe>";
    }

    private static String sucesso(long numero) {
        try {
            return "{\"chaveAcesso\":\"" + chave(numero) + "\",\"nfseXmlGZipB64\":\""
                    + ServidorSefinFalso.gzipB64(nfseXml(numero)) + "\"}";
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static long novoNumero() {
        return SEQ.incrementAndGet();
    }

    private long envios() {
        return SEFIN.requisicoes.stream().filter(r -> r.metodo().equals("POST") && r.caminho().endsWith("/nfse")).count();
    }

    private MvcResult emitir(DpsRequisicao d) throws Exception {
        return emitir(certId, d);
    }

    private MvcResult emitir(UUID cert, DpsRequisicao d) throws Exception {
        String corpo = JSON.writeValueAsString(new EmissaoRequisicao(cert, d));
        return mvc.perform(post("/emissoes").header("X-Emissor-Token", "token-de-teste")
                .contentType(MediaType.APPLICATION_JSON).content(corpo)).andReturn();
    }

    private static JsonNode corpo(MvcResult r) throws Exception {
        return JSON.readTree(r.getResponse().getContentAsString());
    }

    private MvcResult consultaGet(String url) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get(url).header("X-Emissor-Token", "token-de-teste")).andReturn();
    }

    // ---- testes ----

    @Test
    void emiteGravaObjetoELinhaEDevolveMetadadosEXml() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));

        var res = emitir(dps(n));

        assertThat(res.getResponse().getStatus()).isEqualTo(200);
        var j = corpo(res);
        assertThat(j.get("status").asString()).isEqualTo("EMITIDA");
        assertThat(j.get("idDps").asString()).isEqualTo(idDps(n));
        assertThat(j.get("chaveAcesso").asString()).isEqualTo(chave(n));
        assertThat(j.get("numero").asString()).isEqualTo(String.valueOf(n));
        assertThat(j.get("chaveObjeto").asString()).isEqualTo("nfse/" + CNPJ + "/2026/12/" + chave(n) + ".xml");
        assertThat(j.get("sha256").asString()).hasSize(64);
        // o servidor viu mTLS e a DPS assinada
        var env = SEFIN.requisicoes.get(0);
        assertThat(env.cnClienteTls()).contains(CNPJ);
        var b64 = env.corpo().replaceAll(".*\"dpsXmlGZipB64\":\"([^\"]+)\".*", "$1");
        try (var in = new GZIPInputStream(new ByteArrayInputStream(java.util.Base64.getDecoder().decode(b64)))) {
            assertThat(new String(in.readAllBytes(), StandardCharsets.UTF_8)).contains("<Signature");
        }

        assertThat(corpo(consultaGet("/emissoes/" + idDps(n))).get("status").asString()).isEqualTo("EMITIDA");
        var xml = consultaGet("/emissoes/" + idDps(n) + "/xml").getResponse();
        assertThat(xml.getStatus()).isEqualTo(200);
        assertThat(xml.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(nfseXml(n));
    }

    @Test
    void exigeToken() throws Exception {
        mvc.perform(post("/emissoes").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnauthorized());
    }

    @Test
    void duasChamadasSequenciaisFazemUmEnvio() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));

        var a = emitir(dps(n));
        var b = emitir(dps(n));

        assertThat(envios()).isEqualTo(1);
        assertThat(b.getResponse().getStatus()).isEqualTo(200);
        assertThat(corpo(b).get("sha256").asString()).isEqualTo(corpo(a).get("sha256").asString());
        assertThat(corpo(b).get("tentativas").asInt()).isEqualTo(1);
    }

    @Test
    void duasChamadasConcorrentesFazemUmEnvio() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> {
            try {
                Thread.sleep(500);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return new Resposta(201, sucesso(n));
        };
        var pool = Executors.newFixedThreadPool(2);
        try {
            var largada = new java.util.concurrent.CountDownLatch(1);
            Callable<MvcResult> chamada = () -> {
                largada.await();
                return emitir(dps(n));
            };
            var f1 = pool.submit(chamada);
            var f2 = pool.submit(chamada);
            largada.countDown();
            var r1 = f1.get();
            var r2 = f2.get();

            assertThat(envios()).isEqualTo(1);
            assertThat(r1.getResponse().getStatus()).isEqualTo(200);
            assertThat(r2.getResponse().getStatus()).isEqualTo(200);
            assertThat(corpo(r1).get("chaveAcesso").asString()).isEqualTo(corpo(r2).get("chaveAcesso").asString());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void e0014NoEnvioConsultaPorIdETrataComoEmitida() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> {
            if (r.metodo().equals("POST")) {
                return new Resposta(400, "{\"erros\":[{\"codigo\":\"E0014\",\"descricao\":\"DPS duplicada\"}]}");
            }
            if (r.caminho().contains("/dps/")) {
                return new Resposta(200, "{\"chaveAcesso\":\"" + chave(n) + "\"}");
            }
            if (r.caminho().endsWith("/nfse/" + chave(n))) {
                return new Resposta(200, sucesso(n));
            }
            return new Resposta(404, "");
        };

        var res = emitir(dps(n));

        assertThat(res.getResponse().getStatus()).isEqualTo(200);
        assertThat(corpo(res).get("status").asString()).isEqualTo("EMITIDA");
        assertThat(corpo(res).get("chaveAcesso").asString()).isEqualTo(chave(n));
        assertThat(envios()).isEqualTo(1);
    }

    @Test
    void falhaTransitoriaDepoisReprocessaConsultandoAntesDeReenviar() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(503, "indisponível");
        var f = emitir(dps(n));
        assertThat(f.getResponse().getStatus()).isEqualTo(502);
        assertThat(corpo(f).get("status").asString()).isEqualTo("FALHA_TRANSITORIA");
        assertThat(repo.buscar(idDps(n)).orElseThrow().chaveObjeto()).isNull();
        var dhPrimeira = repo.buscar(idDps(n)).orElseThrow().dhEmi().toInstant();
        assertThat(dhPrimeira).isNotNull();

        // Reprocessa: a Sefin não conhece a DPS (404 na consulta) e aceita o reenvio.
        SEFIN.requisicoes.clear();
        SEFIN.roteador = r -> r.metodo().equals("POST") ? new Resposta(201, sucesso(n)) : new Resposta(404, "");
        var ok = emitir(dps(n));

        assertThat(ok.getResponse().getStatus()).isEqualTo(200);
        assertThat(corpo(ok).get("tentativas").asInt()).isEqualTo(2);
        var metodos = SEFIN.requisicoes.stream().map(r -> r.metodo() + " " + r.caminho().replaceAll(".*/API/SefinNacional", "")).toList();
        // consulta por Id antes do POST
        assertThat(metodos.get(0)).startsWith("GET /dps/");
        assertThat(metodos).contains("POST /nfse");
        assertThat(repo.buscar(idDps(n)).orElseThrow().dhEmi().toInstant()).isEqualTo(dhPrimeira);
    }

    @Test
    void reprocessamentoQueAchaANotaNaSefinNaoReenvia() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(503, "x");
        emitir(dps(n));

        SEFIN.requisicoes.clear();
        SEFIN.roteador = r -> {
            if (r.caminho().contains("/dps/")) {
                return new Resposta(200, "{\"chaveAcesso\":\"" + chave(n) + "\"}");
            }
            return r.caminho().endsWith("/nfse/" + chave(n)) ? new Resposta(200, sucesso(n)) : new Resposta(404, "");
        };
        var ok = emitir(dps(n));

        assertThat(corpo(ok).get("status").asString()).isEqualTo("EMITIDA");
        assertThat(envios()).isZero();
    }

    @Test
    void rejeicaoDefinitivaGravaErrosEPermiteReenviar() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(400, "{\"erros\":[{\"codigo\":\"E0160\",\"descricao\":\"Simples diverge\"}]}");

        var rej = emitir(dps(n));

        assertThat(rej.getResponse().getStatus()).isEqualTo(422);
        var j = corpo(rej);
        assertThat(j.get("status").asString()).isEqualTo("REJEITADA");
        assertThat(j.get("errosSefin").get(0).get("codigo").asString()).isEqualTo("E0160");
        assertThat(corpo(consultaGet("/emissoes/" + idDps(n))).get("errosSefin").size()).isEqualTo(1);
        assertThat(consultaGet("/emissoes/" + idDps(n) + "/xml").getResponse().getStatus()).isEqualTo(404);

        // Mesma DPS de novo: não bloqueia, reenvia.
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));
        assertThat(corpo(emitir(dps(n))).get("status").asString()).isEqualTo("EMITIDA");
        assertThat(envios()).isEqualTo(2);
    }

    @Test
    void mesmoIdComConteudoDivergenteDa409SemEnviar() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));
        emitir(dps(n));
        SEFIN.requisicoes.clear();

        var b = dps(n);
        var outroValor = new DpsRequisicao(b.serie(), b.numero(), b.competencia(), null, b.prestador(), b.tomador(),
                b.servico(), new DpsRequisicao.Valores(new java.math.BigDecimal("999.00"), 1, null, new java.math.BigDecimal("6")),
                b.ibsCbs());
        var res = emitir(outroValor);

        assertThat(res.getResponse().getStatus()).isEqualTo(409);
        assertThat(corpo(res).get("codigo").asString()).isEqualTo("DPS_CONTEUDO_DIVERGENTE");
        assertThat(SEFIN.requisicoes).isEmpty();
    }

    @Test
    void certificadoInexistenteDa404() throws Exception {
        assertThat(emitir(UUID.randomUUID(), dps(novoNumero())).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    void falhaNoS3NaoGravaLinhaEmitidaEReprocessaDepois() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));
        doThrow(new ArmazenamentoXml.ArmazenamentoException("S3_FALHOU")).when(armazenamento).gravar(any(), any(), any());

        var res = emitir(dps(n));

        assertThat(res.getResponse().getStatus()).isEqualTo(502);
        var e = repo.buscar(idDps(n)).orElseThrow();
        assertThat(e.status()).isEqualTo(StatusEmissao.FALHA_TRANSITORIA);
        assertThat(e.chaveObjeto()).isNull();
        assertThat(e.sha256()).isNull();

        // S3 volta: a Sefin já tem a nota; o reprocessamento a encontra por Id e grava objeto e linha.
        reset(armazenamento);
        SEFIN.requisicoes.clear();
        SEFIN.roteador = r -> {
            if (r.caminho().contains("/dps/")) {
                return new Resposta(200, "{\"chaveAcesso\":\"" + chave(n) + "\"}");
            }
            return r.caminho().endsWith("/nfse/" + chave(n)) ? new Resposta(200, sucesso(n)) : new Resposta(404, "");
        };
        assertThat(corpo(emitir(dps(n))).get("status").asString()).isEqualTo("EMITIDA");
        assertThat(envios()).isZero();
    }

    @Test
    void falhaAoGravarALinhaDeixaObjetoOrfaoEUmaNovaTentativaConfereOHash() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));
        doThrow(new RuntimeException("banco caiu")).when(repoSpy).marcarEmitida(any(), any(), any(), any(), any());

        var res = emitir(dps(n));

        assertThat(res.getResponse().getStatus()).isEqualTo(502);
        assertThat(repo.buscar(idDps(n)).orElseThrow().status()).isEqualTo(StatusEmissao.FALHA_TRANSITORIA);
        // O objeto já existe (órfão, inofensivo): conferido, não regravado.
        String chaveObj = "nfse/" + CNPJ + "/2026/12/" + chave(n) + ".xml";
        assertThat(armazenamento.ler(chaveObj)).isEqualTo(nfseXml(n).getBytes(StandardCharsets.UTF_8));

        reset(repoSpy);
        SEFIN.roteador = r -> r.caminho().contains("/dps/") ? new Resposta(404, "")
                : new Resposta(201, sucesso(n));
        assertThat(corpo(emitir(dps(n))).get("status").asString()).isEqualTo("EMITIDA");
    }

    @Test
    void hashDivergenteNaLeituraDa500ComCodigoFixo() throws Exception {
        long n = novoNumero();
        SEFIN.roteador = r -> new Resposta(201, sucesso(n));
        emitir(dps(n));
        doThrow(new IllegalStateException("não deve ser chamado")).when(armazenamento).gravar(any(), any(), any());
        org.mockito.Mockito.doReturn("<adulterado/>".getBytes(StandardCharsets.UTF_8)).when(armazenamento).ler(any());

        var res = consultaGet("/emissoes/" + idDps(n) + "/xml").getResponse();

        assertThat(res.getStatus()).isEqualTo(500);
        assertThat(res.getContentAsString()).contains("XML_HASH_DIVERGENTE").doesNotContain("adulterado");
    }

    @Test
    void objetoExistenteComConteudoDiferenteNaoESobrescrito() {
        String chave = "nfse/teste/" + UUID.randomUUID() + ".xml";
        byte[] a = "<a/>".getBytes(StandardCharsets.UTF_8);
        byte[] b = "<b/>".getBytes(StandardCharsets.UTF_8);
        armazenamento.gravar(chave, a, br.com.nfsesaas.emissor.emissao.Sha256Acesso.hex(a));
        armazenamento.gravar(chave, a, br.com.nfsesaas.emissor.emissao.Sha256Acesso.hex(a)); // idempotente
        org.assertj.core.api.Assertions.assertThatThrownBy(
                () -> armazenamento.gravar(chave, b, br.com.nfsesaas.emissor.emissao.Sha256Acesso.hex(b)))
                .isInstanceOf(ArmazenamentoXml.ArmazenamentoException.class);
        assertThat(armazenamento.ler(chave)).isEqualTo(a);
    }

    @Test
    void objetoGravadoTemObjectLock() {
        String chave = "nfse/teste/" + UUID.randomUUID() + ".xml";
        byte[] a = "<a/>".getBytes(StandardCharsets.UTF_8);
        armazenamento.gravar(chave, a, br.com.nfsesaas.emissor.emissao.Sha256Acesso.hex(a));
        try (var s3 = S3Teste.cliente()) {
            var h = s3.headObject(b -> b.bucket(S3Teste.bucket()).key(chave));
            assertThat(h.objectLockMode().toString()).isEqualTo("GOVERNANCE");
            assertThat(h.objectLockRetainUntilDate()).isAfter(java.time.Instant.now());
        }
    }
}
