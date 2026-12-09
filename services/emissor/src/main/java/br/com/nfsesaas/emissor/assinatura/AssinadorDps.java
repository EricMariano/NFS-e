package br.com.nfsesaas.emissor.assinatura;

import java.io.StringReader;
import java.io.StringWriter;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;

import javax.xml.XMLConstants;
import javax.xml.crypto.dsig.CanonicalizationMethod;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMSignContext;
import javax.xml.crypto.dsig.spec.C14NMethodParameterSpec;
import javax.xml.crypto.dsig.spec.TransformParameterSpec;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.xml.sax.InputSource;

import br.com.nfsesaas.emissor.certificado.CertificadoService.Aberto;

/**
 * Assina a DPS no perfil do manual da Sefin: Signature filha de DPS, depois de infDPS;
 * Reference "#Id" da infDPS com enveloped-signature + C14N 20010315; KeyInfo só com X509Certificate.
 *
 * O XML original não é reserializado: só o elemento Signature é serializado e inserido antes de
 * {@code </DPS>}, de modo que o restante fica byte a byte igual ao que foi montado.
 */
@Component
public class AssinadorDps {

    private static final String NS_DPS = "http://www.sped.fazenda.gov.br/nfse";
    private static final String C14N = CanonicalizationMethod.INCLUSIVE; // 20010315, sem comentários
    private static final String FECHA_DPS = "</DPS>";

    private final AlgoritmoAssinatura algoritmo;

    public AssinadorDps(@Value("${emissor.assinatura.algoritmo:rsa-sha1}") String algoritmo) {
        this.algoritmo = AlgoritmoAssinatura.de(algoritmo);
    }

    public AlgoritmoAssinatura algoritmo() {
        return algoritmo;
    }

    public String assinar(String xml, Aberto certificado) {
        return assinar(xml, certificado.chave(), certificado.cadeia()[0]);
    }

    public String assinar(String xml, PrivateKey chave, X509Certificate cert) {
        if (xml == null || !xml.endsWith(FECHA_DPS)) {
            throw new AssinaturaException("XML da DPS fora do formato esperado.");
        }
        try {
            Document doc = ler(xml);
            Element raiz = doc.getDocumentElement();
            Element inf = (Element) raiz.getElementsByTagNameNS(NS_DPS, "infDPS").item(0);
            if (inf == null || !inf.hasAttribute("Id") || raiz.getElementsByTagNameNS("*", "Signature").getLength() > 0) {
                throw new AssinaturaException("XML da DPS fora do formato esperado.");
            }
            inf.setIdAttributeNS(null, "Id", true);

            var fabrica = XMLSignatureFactory.getInstance("DOM");
            Reference ref = fabrica.newReference("#" + inf.getAttribute("Id"),
                    fabrica.newDigestMethod(algoritmo.uriDigest(), null),
                    List.of(fabrica.newTransform(Transform.ENVELOPED, (TransformParameterSpec) null),
                            fabrica.newTransform(C14N, (TransformParameterSpec) null)),
                    null, null);
            SignedInfo si = fabrica.newSignedInfo(
                    fabrica.newCanonicalizationMethod(C14N, (C14NMethodParameterSpec) null),
                    fabrica.newSignatureMethod(algoritmo.uriAssinatura(), null), List.of(ref));
            var kif = fabrica.getKeyInfoFactory();
            var keyInfo = kif.newKeyInfo(List.of(kif.newX509Data(List.of(cert))));

            var contexto = new DOMSignContext(chave, raiz); // anexa ao fim de DPS, depois de infDPS
            contexto.setDefaultNamespacePrefix(""); // <Signature xmlns="...xmldsig#">, sem prefixo
            fabrica.newXMLSignature(si, keyInfo).sign(contexto);

            Element assinatura = (Element) raiz.getLastChild();
            String assinado = xml.substring(0, xml.length() - FECHA_DPS.length()) + serializar(assinatura) + FECHA_DPS;
            return assinado;
        } catch (AssinaturaException e) {
            throw e;
        } catch (Exception e) {
            // Só a classe: a mensagem do JDK pode citar trechos do XML.
            throw new AssinaturaException("Falha ao assinar a DPS (" + e.getClass().getSimpleName() + ").");
        }
    }

    private static Document ler(String xml) throws Exception {
        var f = DocumentBuilderFactory.newInstance();
        f.setNamespaceAware(true);
        f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        return f.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
    }

    private static String serializar(Element e) throws Exception {
        var t = TransformerFactory.newInstance().newTransformer();
        t.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes");
        t.setOutputProperty(OutputKeys.INDENT, "no");
        var w = new StringWriter();
        t.transform(new DOMSource(e), new StreamResult(w));
        return w.toString();
    }
}
