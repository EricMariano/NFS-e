package br.com.nfsesaas.emissor.certificado;

import java.io.ByteArrayInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.CertificateParsingException;
import java.security.cert.X509Certificate;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.Enumeration;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.bouncycastle.asn1.ASN1ObjectIdentifier;
import org.bouncycastle.asn1.ASN1Primitive;
import org.bouncycastle.asn1.ASN1Sequence;
import org.bouncycastle.asn1.ASN1String;
import org.bouncycastle.asn1.ASN1TaggedObject;
import org.bouncycastle.asn1.x500.RDN;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x500.style.BCStyle;
import org.bouncycastle.asn1.x500.style.IETFUtils;
import org.bouncycastle.asn1.x509.GeneralName;
import org.springframework.stereotype.Component;

import br.com.nfsesaas.emissor.certificado.CertificadoInvalidoException.Motivo;

/** Abre o PKCS#12 e extrai os metadados. Não guarda nada e nunca expõe senha nem chave. */
@Component
public class CertificadoLeitor {

    /** OID ICP-Brasil do CNPJ da pessoa jurídica titular (otherName do SAN). */
    static final String OID_CNPJ_ICP_BRASIL = "2.16.76.1.3.3";
    private static final Pattern CNPJ_NO_CN = Pattern.compile("(\\d{14})\\s*$");

    public record Lido(PrivateKey chave, X509Certificate[] cadeia, String cnpj, String titular, String serie,
            Instant validadeInicio, Instant validadeFim) {
    }

    private final Clock relogio;

    public CertificadoLeitor(Clock relogio) {
        this.relogio = relogio;
    }

    public Lido ler(byte[] pkcs12, char[] senha) {
        KeyStore ks;
        try {
            ks = KeyStore.getInstance("PKCS12");
            ks.load(new ByteArrayInputStream(pkcs12), senha);
        } catch (Exception e) {
            // Sem a causa: a mensagem do JDK não pode vazar para log nem resposta.
            throw new CertificadoInvalidoException(Motivo.ARQUIVO_OU_SENHA_INVALIDO);
        }
        try {
            Enumeration<String> aliases = ks.aliases();
            while (aliases.hasMoreElements()) {
                String alias = aliases.nextElement();
                if (!ks.isKeyEntry(alias)) {
                    continue;
                }
                if (!(ks.getKey(alias, senha) instanceof PrivateKey chave)) {
                    continue;
                }
                var cadeia = ks.getCertificateChain(alias);
                if (cadeia == null || cadeia.length == 0 || !(cadeia[0] instanceof X509Certificate folha)) {
                    continue;
                }
                X509Certificate[] x509 = new X509Certificate[cadeia.length];
                for (int i = 0; i < cadeia.length; i++) {
                    x509[i] = (X509Certificate) cadeia[i];
                }
                return montar(chave, x509, folha);
            }
        } catch (CertificadoInvalidoException e) {
            throw e;
        } catch (Exception e) {
            throw new CertificadoInvalidoException(Motivo.ARQUIVO_OU_SENHA_INVALIDO);
        }
        throw new CertificadoInvalidoException(Motivo.SEM_CHAVE_PRIVADA);
    }

    private Lido montar(PrivateKey chave, X509Certificate[] cadeia, X509Certificate folha) {
        Instant agora = relogio.instant();
        if (agora.isAfter(folha.getNotAfter().toInstant())) {
            throw new CertificadoInvalidoException(Motivo.VENCIDO);
        }
        if (agora.isBefore(folha.getNotBefore().toInstant())) {
            throw new CertificadoInvalidoException(Motivo.AINDA_NAO_VALIDO);
        }
        String cn = nomeComum(folha);
        String cnpj = cnpjDoSan(folha);
        if (cnpj == null && cn != null) {
            Matcher m = CNPJ_NO_CN.matcher(cn);
            if (m.find()) {
                cnpj = m.group(1);
            }
        }
        if (cnpj == null) {
            throw new CertificadoInvalidoException(Motivo.CNPJ_NAO_ENCONTRADO);
        }
        String titular = cn != null ? cn : folha.getSubjectX500Principal().getName();
        return new Lido(chave, cadeia, cnpj, titular, folha.getSerialNumber().toString(16),
                folha.getNotBefore().toInstant(), folha.getNotAfter().toInstant());
    }

    private static String nomeComum(X509Certificate cert) {
        X500Name nome = X500Name.getInstance(cert.getSubjectX500Principal().getEncoded());
        RDN[] rdns = nome.getRDNs(BCStyle.CN);
        return rdns.length == 0 ? null : IETFUtils.valueToString(rdns[0].getFirst().getValue());
    }

    /** Lê o otherName 2.16.76.1.3.3 do SAN; devolve só se for 14 dígitos. */
    private static String cnpjDoSan(X509Certificate cert) {
        Collection<List<?>> sans;
        try {
            sans = cert.getSubjectAlternativeNames();
        } catch (CertificateParsingException e) {
            return null;
        }
        if (sans == null) {
            return null;
        }
        for (List<?> san : sans) {
            if (!(san.get(0) instanceof Integer tipo) || tipo != GeneralName.otherName
                    || !(san.get(1) instanceof byte[] der)) {
                continue;
            }
            try {
                var gn = GeneralName.getInstance(ASN1Primitive.fromByteArray(der));
                ASN1Sequence seq = ASN1Sequence.getInstance(gn.getName());
                if (!new ASN1ObjectIdentifier(OID_CNPJ_ICP_BRASIL).equals(seq.getObjectAt(0))) {
                    continue;
                }
                var valor = ASN1TaggedObject.getInstance(seq.getObjectAt(1)).getExplicitBaseObject();
                String texto = valor instanceof ASN1String s ? s.getString() : null;
                if (texto != null && texto.matches("\\d{14}")) {
                    return texto;
                }
            } catch (Exception e) {
                // SAN malformado: tenta o CN.
            }
        }
        return null;
    }
}
