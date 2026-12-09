package br.com.nfsesaas.emissor.sefin;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.zip.GZIPInputStream;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;

import org.w3c.dom.Document;
import org.w3c.dom.Element;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Leitura tolerante das respostas JSON da Sefin: os nomes dos campos não estão confirmados
 * (docs/pesquisa/emissao-nfse-nacional.md, seção 3.1), então a busca ignora maiúsculas e
 * minúsculas, aceita sinônimos e trata todo campo como opcional.
 */
final class RespostaSefin {

    private static final int LIMITE_XML = 10 * 1024 * 1024;
    private static final int LIMITE_CORPO_BRUTO = 4000;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private RespostaSefin() {
    }

    /** Corpo para diagnóstico: truncado. O XML da NFS-e vai em Base64 no corpo e não é segredo. */
    static String corpoBruto(String corpo) {
        if (corpo == null) {
            return "";
        }
        return corpo.length() <= LIMITE_CORPO_BRUTO ? corpo : corpo.substring(0, LIMITE_CORPO_BRUTO) + "...[truncado]";
    }

    static JsonNode json(String corpo) {
        try {
            return corpo == null || corpo.isBlank() ? null : JSON.readTree(corpo);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Primeiro campo cujo nome (sem caixa) esteja entre os candidatos. */
    static Optional<JsonNode> campo(JsonNode no, String... nomes) {
        if (no == null || !no.isObject()) {
            return Optional.empty();
        }
        for (String nome : nomes) {
            for (var e : no.properties()) {
                if (e.getKey().equalsIgnoreCase(nome) && !e.getValue().isNull()) {
                    return Optional.of(e.getValue());
                }
            }
        }
        return Optional.empty();
    }

    static Optional<String> texto(JsonNode no, String... nomes) {
        return campo(no, nomes).filter(JsonNode::isValueNode).map(JsonNode::asString).filter(s -> !s.isBlank());
    }

    static List<ErroSefin> erros(JsonNode raiz) {
        List<ErroSefin> lista = new ArrayList<>();
        var arr = campo(raiz, "erros", "erro", "errors");
        if (arr.isPresent()) {
            var no = arr.get();
            if (no.isArray()) {
                no.forEach(item -> lista.add(erro(item)));
            } else {
                lista.add(erro(no));
            }
        } else if (raiz != null && raiz.isObject()
                && (texto(raiz, "codigo", "code").isPresent() || texto(raiz, "mensagem", "message").isPresent())) {
            lista.add(erro(raiz));
        }
        return lista;
    }

    private static ErroSefin erro(JsonNode item) {
        if (item.isValueNode()) {
            return new ErroSefin(null, item.asString(), null);
        }
        return new ErroSefin(texto(item, "codigo", "code").orElse(null),
                texto(item, "descricao", "mensagem", "message", "description").orElse(null),
                texto(item, "complemento", "complement", "detalhe").orElse(null));
    }

    /** Base64 → GZip → texto UTF-8. Lança IllegalArgumentException se inválido ou grande demais. */
    static String descompactar(String base64Gzip) {
        try {
            byte[] gz = Base64.getMimeDecoder().decode(base64Gzip);
            try (var in = new GZIPInputStream(new ByteArrayInputStream(gz)); var out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > LIMITE_XML) {
                        throw new IllegalArgumentException("XML descompactado grande demais.");
                    }
                }
                return out.toString(StandardCharsets.UTF_8);
            }
        } catch (java.io.IOException e) {
            throw new IllegalArgumentException("XML compactado inválido.");
        }
    }

    static String compactar(String xml) {
        try (var out = new ByteArrayOutputStream()) {
            try (var gz = new java.util.zip.GZIPOutputStream(out)) {
                gz.write(xml.getBytes(StandardCharsets.UTF_8));
            }
            return Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Falha ao compactar o XML.");
        }
    }

    /** Dados lidos do XML da NFS-e: chave (de infNFSe/@Id), nNFSe e dhProc. Ausentes ficam nulos. */
    record DadosXml(String chave, String numero, OffsetDateTime dataEmissao) {
    }

    static DadosXml lerXml(String xml) {
        try {
            var f = DocumentBuilderFactory.newInstance();
            f.setNamespaceAware(true);
            f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            Document doc = f.newDocumentBuilder().parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
            String chave = null;
            var infs = doc.getElementsByTagNameNS("*", "infNFSe");
            if (infs.getLength() > 0) {
                String id = ((Element) infs.item(0)).getAttribute("Id");
                chave = id.startsWith("NFS") ? id.substring(3) : (id.isEmpty() ? null : id);
            }
            String numero = primeiroTexto(doc, "nNFSe");
            OffsetDateTime data = null;
            String proc = primeiroTexto(doc, "dhProc");
            if (proc != null) {
                try {
                    data = OffsetDateTime.parse(proc);
                } catch (RuntimeException ignorado) {
                    // formato inesperado: segue sem data
                }
            }
            return new DadosXml(chave, numero, data);
        } catch (Exception e) {
            return new DadosXml(null, null, null);
        }
    }

    private static String primeiroTexto(Document doc, String nome) {
        var nos = doc.getElementsByTagNameNS("*", nome);
        return nos.getLength() == 0 ? null : nos.item(0).getTextContent().trim();
    }
}
