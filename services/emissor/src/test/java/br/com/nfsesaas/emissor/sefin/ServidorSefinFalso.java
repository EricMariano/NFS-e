package br.com.nfsesaas.emissor.sefin;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.function.Function;
import java.util.zip.GZIPOutputStream;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.GeneralName;
import org.bouncycastle.asn1.x509.GeneralNames;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;

import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsExchange;
import com.sun.net.httpserver.HttpsParameters;
import com.sun.net.httpserver.HttpsServer;

/** Servidor HTTPS local que exige certificado de cliente, com certificados gerados no teste. */
public final class ServidorSefinFalso implements AutoCloseable {

    public record Requisicao(String metodo, String caminho, String corpo, String cnClienteTls) {
    }

    public record Resposta(int status, String corpo) {
    }

    public final List<Requisicao> requisicoes = new CopyOnWriteArrayList<>();
    public volatile Function<Requisicao, Resposta> roteador = r -> new Resposta(404, "");
    private final HttpsServer servidor;
    private final X509Certificate certServidor;

    public ServidorSefinFalso(X509Certificate certClienteConfiavel) throws Exception {
        var gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(2048);
        var par = gen.generateKeyPair();
        var nome = new X500Name("CN=127.0.0.1,O=Teste");
        var b = new JcaX509v3CertificateBuilder(nome, BigInteger.valueOf(System.nanoTime()),
                Date.from(Instant.now().minusSeconds(3600)), Date.from(Instant.now().plusSeconds(86400)), nome,
                par.getPublic());
        b.addExtension(Extension.subjectAlternativeName, false, new GeneralNames(new GeneralName[] {
                new GeneralName(GeneralName.iPAddress, "127.0.0.1"), new GeneralName(GeneralName.dNSName, "localhost")}));
        certServidor = new JcaX509CertificateConverter()
                .getCertificate(b.build(new JcaContentSignerBuilder("SHA256withRSA").build(par.getPrivate())));

        var ks = KeyStore.getInstance("PKCS12");
        ks.load(null, null);
        ks.setKeyEntry("srv", par.getPrivate(), "x".toCharArray(), new Certificate[] {certServidor});
        var kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        kmf.init(ks, "x".toCharArray());
        var confianca = KeyStore.getInstance("PKCS12");
        confianca.load(null, null);
        confianca.setCertificateEntry("cli", certClienteConfiavel);
        var tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tmf.init(confianca);
        var ctx = SSLContext.getInstance("TLS");
        ctx.init(kmf.getKeyManagers(), tmf.getTrustManagers(), null);

        servidor = HttpsServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        servidor.setHttpsConfigurator(new HttpsConfigurator(ctx) {
            @Override
            public void configure(HttpsParameters params) {
                var p = ctx.getDefaultSSLParameters();
                p.setNeedClientAuth(true);
                params.setSSLParameters(p);
            }
        });
        servidor.createContext("/", ex -> {
            var he = (HttpsExchange) ex;
            String cn = "";
            try {
                cn = ((X509Certificate) he.getSSLSession().getPeerCertificates()[0]).getSubjectX500Principal().getName();
            } catch (Exception ignorado) {
                // sem certificado de cliente
            }
            String corpo = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var req = new Requisicao(ex.getRequestMethod(), ex.getRequestURI().getPath(), corpo, cn);
            requisicoes.add(req);
            var resp = roteador.apply(req);
            byte[] bytes = resp.corpo().getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            boolean head = "HEAD".equals(ex.getRequestMethod());
            ex.sendResponseHeaders(resp.status(), head || bytes.length == 0 ? -1 : bytes.length);
            if (!head && bytes.length > 0) {
                ex.getResponseBody().write(bytes);
            }
            ex.close();
        });
        servidor.setExecutor(Executors.newCachedThreadPool());
        servidor.start();
    }

    public String url() {
        return "https://127.0.0.1:" + servidor.getAddress().getPort() + "/API/SefinNacional";
    }

    /** Truststore PKCS12 com o certificado do servidor, para a configuração do cliente. */
    public Path truststore(Path dir, String senha) throws Exception {
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(null, null);
        ks.setCertificateEntry("srv", certServidor);
        Path arq = dir.resolve("trust-" + System.nanoTime() + ".p12");
        try (var out = Files.newOutputStream(arq)) {
            ks.store(out, senha.toCharArray());
        }
        return arq;
    }

    public static String gzipB64(String texto) throws Exception {
        var out = new ByteArrayOutputStream();
        try (var gz = new GZIPOutputStream(out)) {
            gz.write(texto.getBytes(StandardCharsets.UTF_8));
        }
        return Base64.getEncoder().encodeToString(out.toByteArray());
    }

    @Override
    public void close() {
        servidor.stop(0);
        ((java.util.concurrent.ExecutorService) servidor.getExecutor()).shutdownNow();
    }
}
