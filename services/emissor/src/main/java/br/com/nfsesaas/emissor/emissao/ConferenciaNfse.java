package br.com.nfsesaas.emissor.emissao;

import java.io.StringReader;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;

import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;

import br.com.nfsesaas.emissor.dps.DpsRequisicao;

/**
 * F1.7: confere a NFS-e achada pelo Id da DPS (E0014, retomada) com a DPS que o emissor montou,
 * comparando a DPS embutida na nota e o emitente. Devolve só os NOMES dos campos que divergem.
 * Comparação normalizada: decimais por compareTo, documentos só [0-9A-Z], datas por LocalDate.
 */
final class ConferenciaNfse {

    static final String ID = "idDps";
    static final String PRESTADOR = "prestador.cnpj";
    static final String TOMADOR = "tomador.documento";
    static final String VALOR = "valores.valorServico";
    static final String COMPETENCIA = "competencia";
    static final String CTRIBNAC = "servico.codigoTributacaoNacional";
    static final String XML = "nfse.xml";

    private ConferenciaNfse() {
    }

    static List<String> divergencias(String nfseXml, String idDps, DpsRequisicao dps) {
        Element inf;
        try {
            inf = infDps(nfseXml);
        } catch (Exception e) {
            return List.of(XML); // ilegível ou sem a DPS embutida: não dá para afirmar que é nossa
        }
        Element emit = filho((Element) inf.getParentNode().getParentNode(), "emit");
        List<String> campos = new ArrayList<>();
        if (!idDps.equals(inf.getAttribute("Id"))) {
            campos.add(ID);
        }
        String esperadoPrest = doc(dps.prestador().cnpj());
        if (!Objects.equals(esperadoPrest, doc(texto(filho(inf, "prest"), "CNPJ")))
                || !Objects.equals(esperadoPrest, doc(texto(emit, "CNPJ")))) {
            campos.add(PRESTADOR);
        }
        if (!Objects.equals(documentoTomador(dps.tomador()), documentoTomador(filho(inf, "toma")))) {
            campos.add(TOMADOR);
        }
        if (!decimalIgual(dps.valores().valorServico(), texto(filho(filho(inf, "valores"), "vServPrest"), "vServ"))) {
            campos.add(VALOR);
        }
        if (!dataIgual(dps.competencia(), texto(inf, "dCompet"))) {
            campos.add(COMPETENCIA);
        }
        String ctn = apenasDigitos(texto(filho(filho(inf, "serv"), "cServ"), "cTribNac"));
        if (!apenasDigitos(dps.servico().codigoTributacaoNacional()).equals(ctn)) {
            campos.add(CTRIBNAC);
        }
        return campos;
    }

    // ---- extração ----

    private static Element infDps(String xml) throws Exception {
        var f = DocumentBuilderFactory.newInstance();
        f.setNamespaceAware(true);
        f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        f.setXIncludeAware(false);
        f.setExpandEntityReferences(false);
        var doc = f.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
        Element inf = filho(filho(filho(doc.getDocumentElement(), "infNFSe"), "DPS"), "infDPS");
        if (inf == null) {
            throw new IllegalArgumentException("sem DPS");
        }
        return inf;
    }

    private static Element filho(Element pai, String nome) {
        if (pai == null) {
            return null;
        }
        for (Node n = pai.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element e && nome.equals(e.getLocalName())) {
                return e;
            }
        }
        return null;
    }

    private static String texto(Element pai, String nome) {
        Element e = filho(pai, nome);
        return e == null ? null : e.getTextContent().trim();
    }

    /** "CNPJ:...", "CPF:...", "NIF:..." ou "SEMNIF:n"; null se não houver identificação. */
    private static String documentoTomador(Element toma) {
        if (toma == null) {
            return null;
        }
        for (String tipo : List.of("CNPJ", "CPF", "NIF", "cNaoNIF")) {
            String v = texto(toma, tipo);
            if (v != null) {
                return tipo.toUpperCase(Locale.ROOT) + ":" + doc(v);
            }
        }
        return null;
    }

    private static String documentoTomador(DpsRequisicao.Tomador t) {
        if (t.cnpj() != null) {
            return "CNPJ:" + doc(t.cnpj());
        }
        if (t.cpf() != null) {
            return "CPF:" + doc(t.cpf());
        }
        if (t.nif() != null) {
            return "NIF:" + doc(t.nif());
        }
        return t.motivoSemNif() == null ? null : "CNAONIF:" + t.motivoSemNif();
    }

    // ---- normalização ----

    /** Só dígitos e letras maiúsculas (CNPJ alfanumérico). */
    static String doc(String s) {
        return s == null ? null : s.replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.ROOT);
    }

    private static String apenasDigitos(String s) {
        return s == null ? "" : s.replaceAll("[^0-9]", "");
    }

    private static boolean decimalIgual(BigDecimal esperado, String achado) {
        try {
            return achado != null && esperado.compareTo(new BigDecimal(achado.trim())) == 0;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static boolean dataIgual(LocalDate esperada, String achada) {
        try {
            return achada != null && esperada.equals(LocalDate.parse(achada.trim()));
        } catch (RuntimeException e) {
            return false;
        }
    }
}
