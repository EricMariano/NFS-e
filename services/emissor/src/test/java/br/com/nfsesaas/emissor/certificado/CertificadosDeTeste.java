package br.com.nfsesaas.emissor.certificado;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.time.Instant;
import java.util.Date;

import org.bouncycastle.asn1.ASN1EncodableVector;
import org.bouncycastle.asn1.ASN1ObjectIdentifier;
import org.bouncycastle.asn1.DERSequence;
import org.bouncycastle.asn1.DERTaggedObject;
import org.bouncycastle.asn1.DERUTF8String;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.GeneralName;
import org.bouncycastle.asn1.x509.GeneralNames;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;

/** Gera PKCS#12 autoassinados em tempo de execução, no padrão ICP-Brasil (CNPJ no SAN). */
public final class CertificadosDeTeste {

    private CertificadosDeTeste() {
    }

    public record Gerado(byte[] pkcs12, java.security.PublicKey chavePublica) {
    }

    public static Gerado comCnpjNoSan(String cnpj, String senha) throws Exception {
        return gerar("EMPRESA TESTE LTDA:" + cnpj, cnpj, senha, dias(-1), dias(365));
    }

    static Gerado semSan(String cn, String senha) throws Exception {
        return gerar(cn, null, senha, dias(-1), dias(365));
    }

    static Gerado vencido(String cnpj, String senha) throws Exception {
        return gerar("EMPRESA TESTE LTDA:" + cnpj, cnpj, senha, dias(-400), dias(-1));
    }

    static Gerado gerar(String cn, String cnpjSan, String senha, Instant inicio, Instant fim) throws Exception {
        var gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(2048);
        var par = gen.generateKeyPair();
        var nome = new X500Name("CN=" + cn + ",OU=Teste,O=ICP-Brasil,C=BR");
        var builder = new JcaX509v3CertificateBuilder(nome, BigInteger.valueOf(System.nanoTime()),
                Date.from(inicio), Date.from(fim), nome, par.getPublic());
        if (cnpjSan != null) {
            var v = new ASN1EncodableVector();
            v.add(new ASN1ObjectIdentifier("2.16.76.1.3.3"));
            v.add(new DERTaggedObject(true, 0, new DERUTF8String(cnpjSan)));
            var otherName = new GeneralName(GeneralName.otherName, new DERSequence(v));
            builder.addExtension(Extension.subjectAlternativeName, false, new GeneralNames(otherName));
        }
        var cert = new JcaX509CertificateConverter()
                .getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(par.getPrivate())));
        var ks = KeyStore.getInstance("PKCS12");
        ks.load(null, null);
        ks.setKeyEntry("a1", par.getPrivate(), senha.toCharArray(), new Certificate[] {cert});
        var out = new ByteArrayOutputStream();
        ks.store(out, senha.toCharArray());
        return new Gerado(out.toByteArray(), par.getPublic());
    }

    private static Instant dias(int d) {
        return Instant.now().plusSeconds(d * 86400L);
    }
}
