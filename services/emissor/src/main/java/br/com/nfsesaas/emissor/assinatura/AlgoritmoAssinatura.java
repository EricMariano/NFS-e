package br.com.nfsesaas.emissor.assinatura;

import javax.xml.crypto.dsig.DigestMethod;
import javax.xml.crypto.dsig.SignatureMethod;

/** Par assinatura/digest do XMLDSig. O manual da Sefin usa RSA-SHA1 (docs/pesquisa, seção 5). */
public enum AlgoritmoAssinatura {

    RSA_SHA1("rsa-sha1", SignatureMethod.RSA_SHA1, DigestMethod.SHA1),
    RSA_SHA256("rsa-sha256", "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", DigestMethod.SHA256);

    private final String nome;
    private final String uriAssinatura;
    private final String uriDigest;

    AlgoritmoAssinatura(String nome, String uriAssinatura, String uriDigest) {
        this.nome = nome;
        this.uriAssinatura = uriAssinatura;
        this.uriDigest = uriDigest;
    }

    public String uriAssinatura() {
        return uriAssinatura;
    }

    public String uriDigest() {
        return uriDigest;
    }

    public static AlgoritmoAssinatura de(String valor) {
        for (var a : values()) {
            if (a.nome.equalsIgnoreCase(valor == null ? "" : valor.trim())) {
                return a;
            }
        }
        throw new IllegalStateException("emissor.assinatura.algoritmo deve ser rsa-sha1 ou rsa-sha256.");
    }
}
