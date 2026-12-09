package br.com.nfsesaas.emissor.assinatura;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.io.StringReader;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.regex.Pattern;

import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import javax.xml.crypto.KeySelector;
import javax.xml.parsers.DocumentBuilderFactory;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.xml.sax.InputSource;

import tools.jackson.databind.ObjectMapper;

import br.com.nfsesaas.emissor.TesteBase;
import br.com.nfsesaas.emissor.certificado.CertificadoService;
import br.com.nfsesaas.emissor.certificado.CertificadoService.Aberto;
import br.com.nfsesaas.emissor.certificado.CertificadosDeTeste;
import br.com.nfsesaas.emissor.dps.DpsFixtures;
import br.com.nfsesaas.emissor.dps.DpsMontador;
import br.com.nfsesaas.emissor.dps.DpsValidadorXsd;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

class AssinadorDpsTest extends TesteBase {

    private static final String CNPJ = "12345678000195";
    private static final String SENHA = "senha-so-de-teste";
    private static final String TOKEN = "token-de-teste";
    private static final String DSIG = "http://www.w3.org/2000/09/xmldsig#";

    @Autowired
    AssinadorDps assinador;
    @Autowired
    DpsMontador montador;
    @Autowired
    DpsValidadorXsd xsd;
    @Autowired
    CertificadoService certificados;
    @Autowired
    MockMvc mvc;

    private ListAppender<ILoggingEvent> logs;
    private Logger raiz;
    private Level nivelAnterior;

    @BeforeEach
    void capturarLogs() {
        raiz = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        nivelAnterior = raiz.getLevel();
        raiz.setLevel(Level.TRACE);
        logs = new ListAppender<>();
        logs.start();
        raiz.addAppender(logs);
    }

    @AfterEach
    void soltarLogs() {
        raiz.detachAppender(logs);
        raiz.setLevel(nivelAnterior);
    }

    record Par(PrivateKey chave, X509Certificate cert) {
        PublicKey publica() {
            return cert.getPublicKey();
        }
    }

    static Par par() throws Exception {
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(new ByteArrayInputStream(CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA).pkcs12()), SENHA.toCharArray());
        return new Par((PrivateKey) ks.getKey("a1", SENHA.toCharArray()), (X509Certificate) ks.getCertificate("a1"));
    }

    String xmlMontado() {
        return montador.montar(DpsFixtures.tomadorPjNacional()).xml();
    }

    /** Valida a assinatura (core validation) com a chave pública informada. */
    static boolean verificar(String xml, PublicKey chave, boolean validacaoSegura) throws Exception {
        var f = DocumentBuilderFactory.newInstance();
        f.setNamespaceAware(true);
        var doc = f.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
        ((org.w3c.dom.Element) doc.getDocumentElement().getElementsByTagNameNS("*", "infDPS").item(0))
                .setIdAttributeNS(null, "Id", true);
        var no = doc.getElementsByTagNameNS(DSIG, "Signature").item(0);
        var ctx = new DOMValidateContext(KeySelector.singletonKeySelector(chave), no);
        ctx.setProperty("org.jcp.xml.dsig.secureValidation", validacaoSegura);
        XMLSignature s = XMLSignatureFactory.getInstance("DOM").unmarshalXMLSignature(ctx);
        return s.validate(ctx);
    }

    static String digestValue(String xml) {
        var m = Pattern.compile("<DigestValue>([^<]*)</DigestValue>").matcher(xml);
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    @Test
    void assinaEVerificaComAChavePublica() throws Exception {
        var p = par();
        String assinado = assinador.assinar(xmlMontado(), p.chave(), p.cert());
        // JDK 25 bloqueia SHA-1 só na validação segura; a assinatura em si funciona.
        assertThat(verificar(assinado, p.publica(), false)).isTrue();
    }

    @Test
    void validacaoSeguraDoJdkRecusaSha1MasAceitaSha256() throws Exception {
        var p = par();
        var sha1 = assinador.assinar(xmlMontado(), p.chave(), p.cert());
        assertThatThrownBy(() -> verificar(sha1, p.publica(), true))
                .hasMessageContaining("rsa-sha1");
        var sha256 = new AssinadorDps("rsa-sha256").assinar(xmlMontado(), p.chave(), p.cert());
        assertThat(sha256).contains("xmldsig-more#rsa-sha256").contains("xmlenc#sha256");
        assertThat(verificar(sha256, p.publica(), true)).isTrue();
    }

    @Test
    void estruturaSegueOManual() throws Exception {
        var p = par();
        String original = xmlMontado();
        String assinado = assinador.assinar(original, p.chave(), p.cert());
        String id = original.replaceAll("(?s).*<infDPS Id=\"([^\"]+)\".*", "$1");

        // O que foi montado não é reserializado: só a Signature é inserida antes de </DPS>.
        assertThat(assinado).startsWith(original.substring(0, original.length() - "</DPS>".length()) + "<Signature xmlns=\"" + DSIG + "\">");
        assertThat(assinado).endsWith("</Signature></DPS>");
        assertThat(assinado.indexOf("</infDPS>")).isLessThan(assinado.indexOf("<Signature"));
        assertThat(assinado).contains("<Reference URI=\"#" + id + "\">")
                .contains("Algorithm=\"http://www.w3.org/TR/2001/REC-xml-c14n-20010315\"")
                .contains("<Transform Algorithm=\"" + DSIG + "enveloped-signature\"/>")
                .contains("<SignatureMethod Algorithm=\"" + DSIG + "rsa-sha1\"/>")
                .contains("<DigestMethod Algorithm=\"" + DSIG + "sha1\"/>")
                .contains("<KeyInfo><X509Data><X509Certificate>");
        assertThat(assinado.split("<Transform ", -1)).hasSize(3); // exatamente 2 transforms
        assertThat(assinado).doesNotContain("KeyValue").doesNotContain("X509SubjectName")
                .doesNotContain("X509IssuerSerial").doesNotContain("X509SKI").doesNotContain("ds:");
        assertThat(assinado).containsOnlyOnce("<?xml");
    }

    @Test
    void detectaAdulteracaoDepoisDeAssinar() throws Exception {
        var p = par();
        String assinado = assinador.assinar(xmlMontado(), p.chave(), p.cert());
        assertThat(assinado).contains("<vServ>10000.00</vServ>");
        String adulterado = assinado.replace("<vServ>10000.00</vServ>", "<vServ>10000.01</vServ>");
        assertThat(verificar(adulterado, p.publica(), false)).isFalse();
    }

    @Test
    void chaveDeOutroCertificadoNaoVerifica() throws Exception {
        var p = par();
        var outro = par();
        String assinado = assinador.assinar(xmlMontado(), p.chave(), p.cert());
        assertThat(verificar(assinado, outro.publica(), false)).isFalse();
    }

    @Test
    void canonicalizacaoEstavel() throws Exception {
        var p = par();
        String xml = xmlMontado();
        String a = assinador.assinar(xml, p.chave(), p.cert());
        String b = assinador.assinar(xml, p.chave(), p.cert());
        assertThat(digestValue(a)).isEqualTo(digestValue(b));
        assertThat(a).isEqualTo(b); // RSA PKCS#1 v1.5 é determinístico
        // O digest só depende do conteúdo de infDPS: mudar a série (fora de infDPS não há campo) muda o digest.
        String outra = assinador.assinar(montador.montar(DpsFixtures.tomadorExterior()).xml(), p.chave(), p.cert());
        assertThat(digestValue(outra)).isNotEqualTo(digestValue(a));
    }

    @Test
    void xmlAssinadoContinuaValidoNoXsd() throws Exception {
        var p = par();
        xsd.validar(assinador.assinar(xmlMontado(), p.chave(), p.cert()));
        xsd.validar(new AssinadorDps("rsa-sha256").assinar(
                montador.montar(DpsFixtures.tomadorExterior()).xml(), p.chave(), p.cert()));
    }

    @Test
    void recusaXmlJaAssinadoOuForaDoFormato() throws Exception {
        var p = par();
        String assinado = assinador.assinar(xmlMontado(), p.chave(), p.cert());
        assertThatThrownBy(() -> assinador.assinar(assinado, p.chave(), p.cert())).isInstanceOf(AssinaturaException.class);
        assertThatThrownBy(() -> assinador.assinar("<DPS/>", p.chave(), p.cert())).isInstanceOf(AssinaturaException.class);
        assertThatThrownBy(() -> assinador.assinar("<x>segredo", p.chave(), p.cert()))
                .isInstanceOf(AssinaturaException.class).hasMessageNotContaining("segredo");
    }

    @Test
    void algoritmoInvalidoImpedeOStartup() {
        assertThatThrownBy(() -> new AssinadorDps("md5")).isInstanceOf(IllegalStateException.class);
        assertThat(assinador.algoritmo()).isEqualTo(AlgoritmoAssinatura.RSA_SHA1);
    }

    @Test
    void nadaDaChavePrivadaVaiParaOLog() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(new ByteArrayInputStream(cert.pkcs12()), SENHA.toCharArray());
        var chave = (PrivateKey) ks.getKey("a1", SENHA.toCharArray());
        var x509 = (X509Certificate) ks.getCertificate("a1");
        String assinado = assinador.assinar(xmlMontado(), chave, x509);
        assertThat(assinado).doesNotContain(Base64.getEncoder().encodeToString(chave.getEncoded()));

        String tudo = String.join("\n", logs.list.stream().map(ILoggingEvent::getFormattedMessage).toList());
        assertThat(tudo).doesNotContain(SENHA).doesNotContain(Base64.getEncoder().encodeToString(chave.getEncoded()));
        assertThat(new Aberto(chave, new X509Certificate[] {x509}).toString()).doesNotContain("RSA");
    }

    @Test
    void endpointAssinaPreviaComCertificadoCustodiado() throws Exception {
        var cert = CertificadosDeTeste.comCnpjNoSan(CNPJ, SENHA);
        var meta = certificados.cadastrar(cert.pkcs12(), SENHA.toCharArray(), CNPJ);
        String json = """
                {"certificadoId":"%s","dps":{"serie":1,"numero":7,"competencia":"2026-12-09","emitidaEm":"2026-12-09T10:00:00-03:00",
                 "prestador":{"cnpj":"12345678000195","municipioEmissor":"3550308"},
                 "tomador":{"cnpj":"11222333000181","nome":"Cliente Exemplo Ltda",
                   "endereco":{"nacional":{"municipio":"3304557","cep":"20040020"},"logradouro":"Rua Exemplo","numero":"100","bairro":"Centro"}},
                 "servico":{"municipioPrestacao":"3550308","codigoTributacaoNacional":"010101","nbs":"115022000","descricao":"Desenvolvimento de software"},
                 "valores":{"valorServico":"10000.00","tribIssqn":1,"percentualTotalTributosSn":6.00},
                 "ibsCbs":{"indFinal":0,"cIndOp":"100301","cst":"000","cClassTrib":"000001"}}}
                """.formatted(meta.id());

        mvc.perform(post("/dps/assinar-previa").contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isUnauthorized());

        var r = mvc.perform(post("/dps/assinar-previa").header("X-Emissor-Token", TOKEN)
                .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idDps").value("DPS355030821234567800019500001000000000000007"))
                .andExpect(jsonPath("$.algoritmo").value("RSA_SHA1"))
                .andReturn().getResponse().getContentAsString();
        String xml = new ObjectMapper().readTree(r).get("xml").asText();
        assertThat(verificar(xml, certificadoPublico(cert.pkcs12()), false)).isTrue();

        mvc.perform(post("/dps/assinar-previa").header("X-Emissor-Token", TOKEN)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.replace(meta.id().toString(), "00000000-0000-0000-0000-000000000000")))
                .andExpect(status().isNotFound());
    }

    private static PublicKey certificadoPublico(byte[] pkcs12) throws Exception {
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(new ByteArrayInputStream(pkcs12), SENHA.toCharArray());
        return ks.getCertificate("a1").getPublicKey();
    }
}
