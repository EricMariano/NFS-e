package br.com.nfsesaas.emissor.sefin;

import java.security.KeyStore;
import java.security.cert.X509Certificate;
import java.util.UUID;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

import br.com.nfsesaas.emissor.certificado.CertificadoService.Aberto;

/** Monta o SSLContext do mTLS em memória, a partir do certificado aberto do Prestador. */
final class MtlsContexto {

    private MtlsContexto() {
    }

    /** Âncoras de confiança: cacerts do JDK mais, se configurado, o truststore extra. */
    static KeyStore truststore(SefinConfiguracao cfg) {
        try {
            var padrao = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            padrao.init((KeyStore) null);
            var merged = KeyStore.getInstance("PKCS12");
            merged.load(null, null);
            int i = 0;
            for (var tm : padrao.getTrustManagers()) {
                if (tm instanceof X509TrustManager x) {
                    for (X509Certificate c : x.getAcceptedIssuers()) {
                        merged.setCertificateEntry("jdk-" + i++, c);
                    }
                }
            }
            if (cfg.truststoreExtra() != null) {
                char[] senha = cfg.truststoreSenha() == null ? new char[0] : cfg.truststoreSenha().toCharArray();
                var extra = KeyStore.getInstance(cfg.truststoreExtra().toFile(), senha);
                for (var aliases = extra.aliases(); aliases.hasMoreElements();) {
                    String a = aliases.nextElement();
                    var c = extra.getCertificate(a);
                    if (c != null) {
                        merged.setCertificateEntry("extra-" + a, c);
                    }
                }
            }
            return merged;
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível montar o truststore da Sefin.");
        }
    }

    static SSLContext criar(Aberto cert, KeyStore truststore) {
        char[] senhaTemporaria = UUID.randomUUID().toString().toCharArray();
        try {
            var ks = KeyStore.getInstance("PKCS12");
            ks.load(null, null);
            ks.setKeyEntry("cliente", cert.chave(), senhaTemporaria, cert.cadeia());
            var kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            kmf.init(ks, senhaTemporaria);
            var tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tmf.init(truststore);
            var ctx = SSLContext.getInstance("TLS");
            ctx.init(kmf.getKeyManagers(), tmf.getTrustManagers(), null);
            return ctx;
        } catch (Exception e) {
            // Sem a causa: mensagens do JDK podem citar o certificado.
            throw new IllegalStateException("Não foi possível montar o contexto mTLS.");
        } finally {
            java.util.Arrays.fill(senhaTemporaria, '\0');
        }
    }
}
