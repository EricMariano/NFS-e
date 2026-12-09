package br.com.nfsesaas.emissor.sefin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.zip.GZIPInputStream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import br.com.nfsesaas.emissor.certificado.CertificadoService.Aberto;
import br.com.nfsesaas.emissor.certificado.CertificadosDeTeste;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin.*;
import br.com.nfsesaas.emissor.sefin.ServidorSefinFalso.Resposta;

class SefinClienteTest {

    private static final String CHAVE = "35503082" + "1" + "12345678000195" + "0000000000001" + "2612" + "00001" + "AB12" + "7";
    private static final String ID_DPS = "355030821234567800019500001000000000000001";
    private static final String NFSE_XML = "<NFSe xmlns=\"http://www.sped.fazenda.gov.br/nfse\" versao=\"1.02\"><infNFSe Id=\"NFS"
            + CHAVE + "\"><nNFSe>77</nNFSe><dhProc>2026-12-09T10:00:05-03:00</dhProc></infNFSe></NFSe>";
    private static final UUID CERT_ID = UUID.randomUUID();

    @TempDir
    Path dir;

    private ServidorSefinFalso servidor;
    private Aberto cert;
    private X509Certificate certX509;

    @BeforeEach
    void preparar() throws Exception {
        var gerado = CertificadosDeTeste.comCnpjNoSan("12345678000195", "senha-de-teste");
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(new ByteArrayInputStream(gerado.pkcs12()), "senha-de-teste".toCharArray());
        var alias = ks.aliases().nextElement();
        var cadeia = new X509Certificate[] {(X509Certificate) ks.getCertificate(alias)};
        certX509 = cadeia[0];
        cert = new Aberto((java.security.PrivateKey) ks.getKey(alias, "senha-de-teste".toCharArray()), cadeia);
        servidor = new ServidorSefinFalso(certX509);
    }

    @AfterEach
    void encerrar() {
        servidor.close();
    }

    private SefinCliente cliente(Duration requestTimeout) throws Exception {
        var cfg = SefinConfiguracao.criar("producao-restrita", servidor.url(), "", true, Duration.ofSeconds(5),
                requestTimeout, servidor.truststore(dir, "ts").toString(), "ts", "auto");
        return new SefinCliente(cfg, id -> id.equals(CERT_ID) ? Optional.of(cert) : Optional.empty());
    }

    private static String sucessoJson() throws Exception {
        return "{\"tipoAmbiente\":2,\"idDps\":\"DPS" + ID_DPS + "\",\"chaveAcesso\":\"" + CHAVE
                + "\",\"nfseXmlGZipB64\":\"" + ServidorSefinFalso.gzipB64(NFSE_XML) + "\",\"alertas\":[]}";
    }

    @Test
    void envioComSucessoUsaMtlsEDevolveNfse() throws Exception {
        servidor.roteador = r -> {
            try {
                return new Resposta(201, sucessoJson());
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
        var r = cliente(Duration.ofSeconds(5)).enviarDps(CERT_ID, "<DPS>acentuação ç</DPS>");

        assertThat(r).isInstanceOf(NfseObtida.class);
        var n = (NfseObtida) r;
        assertThat(n.chaveAcesso()).isEqualTo(CHAVE);
        assertThat(n.numero()).isEqualTo("77");
        assertThat(n.dataEmissao()).isNotNull();
        assertThat(n.nfseXml()).isEqualTo(NFSE_XML);
        var req = servidor.requisicoes.get(0);
        assertThat(req.metodo()).isEqualTo("POST");
        assertThat(req.caminho()).isEqualTo("/API/SefinNacional/nfse");
        // o servidor viu o certificado do Prestador (mTLS de verdade)
        assertThat(req.cnClienteTls()).contains("12345678000195");
        // o corpo leva a DPS em GZip+Base64
        var b64 = req.corpo().replaceAll(".*\"dpsXmlGZipB64\":\"([^\"]+)\".*", "$1");
        try (var in = new GZIPInputStream(new ByteArrayInputStream(java.util.Base64.getDecoder().decode(b64)))) {
            assertThat(new String(in.readAllBytes(), StandardCharsets.UTF_8)).isEqualTo("<DPS>acentuação ç</DPS>");
        }
    }

    @Test
    void respostaComCamposEmOutraCaixaETolerada() throws Exception {
        String corpo = "{\"ChaveAcesso\":\"" + CHAVE + "\",\"NfseXmlGZipB64\":\"" + ServidorSefinFalso.gzipB64(NFSE_XML)
                + "\",\"Extra\":1}";
        servidor.roteador = r -> new Resposta(200, corpo);
        var r = cliente(Duration.ofSeconds(5)).enviarDps(CERT_ID, "<DPS/>");
        assertThat(r).isInstanceOf(NfseObtida.class);
    }

    @Test
    void rejeicaoTrazCodigosEDescricoes() throws Exception {
        servidor.roteador = r -> new Resposta(400,
                "{\"erros\":[{\"codigo\":\"E0014\",\"descricao\":\"DPS duplicada\",\"complemento\":\"x\"},"
                        + "{\"Codigo\":\"E0160\",\"Descricao\":\"Simples diverge\"}]}");
        var r = cliente(Duration.ofSeconds(5)).enviarDps(CERT_ID, "<DPS/>");

        assertThat(r).isInstanceOf(Rejeicao.class);
        var rej = (Rejeicao) r;
        assertThat(rej.status()).isEqualTo(400);
        assertThat(rej.erros()).extracting(ErroSefin::codigo).containsExactly("E0014", "E0160");
        assertThat(rej.erros().get(0).descricao()).isEqualTo("DPS duplicada");
        assertThat(rej.duplicada()).isTrue();
        assertThat(rej.corpoBruto()).contains("E0160");
    }

    @Test
    void rejeicaoSemCorpoJsonNaoQuebra() throws Exception {
        servidor.roteador = r -> new Resposta(403, "<html>proibido</html>");
        var r = cliente(Duration.ofSeconds(5)).enviarDps(CERT_ID, "<DPS/>");
        assertThat(r).isInstanceOfSatisfying(Rejeicao.class, rej -> {
            assertThat(rej.status()).isEqualTo(403);
            assertThat(rej.erros()).isEmpty();
        });
    }

    @Test
    void erro5xxEFalhaTransitoria() throws Exception {
        servidor.roteador = r -> new Resposta(503, "indisponível");
        var r = cliente(Duration.ofSeconds(5)).enviarDps(CERT_ID, "<DPS/>");
        assertThat(r).isInstanceOfSatisfying(FalhaTransitoria.class, f -> assertThat(f.status()).isEqualTo(503));
    }

    @Test
    void timeoutEFalhaTransitoria() throws Exception {
        servidor.roteador = r -> {
            try {
                Thread.sleep(2000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return new Resposta(200, "{}");
        };
        var r = cliente(Duration.ofMillis(300)).enviarDps(CERT_ID, "<DPS/>");
        assertThat(r).isInstanceOfSatisfying(FalhaTransitoria.class,
                f -> assertThat(f.motivo()).contains("Tempo esgotado"));
    }

    @Test
    void sucessoComXmlIlegivelEFalhaTransitoria() throws Exception {
        servidor.roteador = r -> new Resposta(201, "{\"chaveAcesso\":\"" + CHAVE + "\",\"nfseXmlGZipB64\":\"%%%\"}");
        assertThat(cliente(Duration.ofSeconds(5)).enviarDps(CERT_ID, "<DPS/>")).isInstanceOf(FalhaTransitoria.class);
    }

    @Test
    void certificadoNaoConfiavelPeloServidorFalhaNoTls() throws Exception {
        var outro = CertificadosDeTeste.comCnpjNoSan("98765432000199", "s");
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(new ByteArrayInputStream(outro.pkcs12()), "s".toCharArray());
        String alias = ks.aliases().nextElement();
        var intruso = new Aberto((java.security.PrivateKey) ks.getKey(alias, "s".toCharArray()),
                new X509Certificate[] {(X509Certificate) ks.getCertificate(alias)});
        var cfg = SefinConfiguracao.criar("producao-restrita", servidor.url(), "", true, Duration.ofSeconds(5),
                Duration.ofSeconds(5), servidor.truststore(dir, "ts").toString(), "ts", "auto");
        var cli = new SefinCliente(cfg, id -> Optional.of(intruso));
        var r = cli.enviarDps(CERT_ID, "<DPS/>");
        assertThat(r).isInstanceOf(FalhaTransitoria.class);
        assertThat(servidor.requisicoes).isEmpty();
    }

    @Test
    void servidorForaDoTruststoreFalhaNoTls() throws Exception {
        // sem truststore extra, o certificado autoassinado do servidor não é aceito
        var cfg = SefinConfiguracao.criar("producao-restrita", servidor.url(), "", true, Duration.ofSeconds(5),
                Duration.ofSeconds(5), "", "", "auto");
        var r = new SefinCliente(cfg, id -> Optional.of(cert)).enviarDps(CERT_ID, "<DPS/>");
        assertThat(r).isInstanceOf(FalhaTransitoria.class);
    }

    @Test
    void certificadoInexistenteLancaExcecao() throws Exception {
        assertThatThrownBy(() -> cliente(Duration.ofSeconds(5)).enviarDps(UUID.randomUUID(), "<DPS/>"))
                .isInstanceOf(CertificadoNaoEncontradoException.class);
    }

    @Test
    void consultaNfsePorChave() throws Exception {
        servidor.roteador = r -> {
            try {
                return r.caminho().endsWith("/nfse/" + CHAVE) ? new Resposta(200, sucessoJson()) : new Resposta(404, "");
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
        var cli = cliente(Duration.ofSeconds(5));
        assertThat(cli.consultarNfse(CERT_ID, CHAVE)).isInstanceOf(NfseObtida.class);
        assertThat(servidor.requisicoes.get(0).metodo()).isEqualTo("GET");
        assertThat(cli.consultarNfse(CERT_ID, CHAVE.replace('A', 'C').replace("0", "1")))
                .isInstanceOf(NaoEncontrado.class);
        assertThatThrownBy(() -> cli.consultarNfse(CERT_ID, "../x")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void consultaPorIdDpsTentaSemEComPrefixo() throws Exception {
        servidor.roteador = r -> {
            if (r.caminho().endsWith("/dps/DPS" + ID_DPS)) {
                return "HEAD".equals(r.metodo()) ? new Resposta(200, "") : new Resposta(200, "{\"chaveAcesso\":\"" + CHAVE + "\"}");
            }
            return new Resposta(404, "");
        };
        var cli = cliente(Duration.ofSeconds(5));

        var get = cli.consultarPorIdDps(CERT_ID, "DPS" + ID_DPS);
        assertThat(get).isInstanceOfSatisfying(ChaveEncontrada.class, c -> assertThat(c.chaveAcesso()).isEqualTo(CHAVE));
        assertThat(cli.existeDps(CERT_ID, ID_DPS)).isInstanceOf(DpsExiste.class);
        assertThat(servidor.requisicoes).extracting(r -> r.metodo() + " " + r.caminho()).contains(
                "GET /API/SefinNacional/dps/" + ID_DPS, "GET /API/SefinNacional/dps/DPS" + ID_DPS,
                "HEAD /API/SefinNacional/dps/DPS" + ID_DPS);
    }

    @Test
    void dpsInexistenteDevolveNaoEncontrado() throws Exception {
        servidor.roteador = r -> new Resposta(404, "");
        var cli = cliente(Duration.ofSeconds(5));
        assertThat(cli.existeDps(CERT_ID, ID_DPS)).isInstanceOf(NaoEncontrado.class);
        assertThat(cli.consultarPorIdDps(CERT_ID, ID_DPS)).isInstanceOf(NaoEncontrado.class);
        assertThatThrownBy(() -> cli.existeDps(CERT_ID, "abc")).isInstanceOf(IllegalArgumentException.class);
    }
}
