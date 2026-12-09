package br.com.nfsesaas.emissor.sefin;

import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;

/**
 * Configuração validada do cliente da Sefin. As travas de ambiente ficam aqui, no construtor:
 * configuração incoerente derruba o startup com mensagem clara.
 */
public record SefinConfiguracao(String ambiente, URI baseUrl, Duration connectTimeout, Duration requestTimeout,
        Path truststoreExtra, String truststoreSenha, FormatoIdDps formatoIdDps, boolean producaoConfirmada) {

    public SefinConfiguracao {
        if ("producao".equals(ambiente) && !producaoConfirmada) {
            throw new IllegalStateException(
                    "Ambiente de produção exige EMISSOR_CONFIRMA_PRODUCAO=sim. Nada será transmitido sem essa confirmação.");
        }
    }


    /**
     * URL base da produção restrita. NÃO CONFIRMADA: a página oficial só lista a URL do Swagger
     * (.../API/SefinNacional/docs/index); terceiros usam .../SefinNacional sem "/API"
     * (docs/pesquisa/emissao-nfse-nacional.md, seção 2). O primeiro teste real decide; sobrescreva
     * com EMISSOR_SEFIN_URL.
     */
    public static final String URL_PADRAO_PRODUCAO_RESTRITA = "https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional";

    /** Como o {id} vai em /dps/{id}: o manual não define se leva o literal "DPS" (não confirmado). */
    public enum FormatoIdDps {
        SEM_PREFIXO, COM_PREFIXO, AUTO
    }

    public static SefinConfiguracao criar(String ambiente, String url, String confirmaProducao,
            boolean permiteUrlLivre, Duration connectTimeout, Duration requestTimeout, String truststoreExtra,
            String truststoreSenha, String formatoIdDps) {
        boolean producao;
        switch (ambiente == null ? "" : ambiente) {
            case "producao" -> producao = true;
            case "producao-restrita" -> producao = false;
            default -> throw new IllegalStateException("EMISSOR_AMBIENTE inválido.");
        }
        if (producao && !"sim".equals(confirmaProducao)) {
            throw new IllegalStateException(
                    "Ambiente de produção exige EMISSOR_CONFIRMA_PRODUCAO=sim. Nada será transmitido sem essa confirmação.");
        }
        String bruta = url == null ? "" : url.trim();
        if (bruta.isEmpty()) {
            if (producao) {
                throw new IllegalStateException("Em produção, defina EMISSOR_SEFIN_URL explicitamente.");
            }
            bruta = URL_PADRAO_PRODUCAO_RESTRITA;
        }
        URI uri;
        try {
            uri = URI.create(bruta.replaceAll("/+$", ""));
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("EMISSOR_SEFIN_URL inválida.");
        }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || host.isEmpty()) {
            throw new IllegalStateException("EMISSOR_SEFIN_URL deve ser uma URL https com host.");
        }
        boolean pareceRestrita = host.contains("restrita");
        if (producao && pareceRestrita) {
            throw new IllegalStateException("EMISSOR_AMBIENTE=producao com URL de produção restrita: confira EMISSOR_SEFIN_URL.");
        }
        if (!producao && !pareceRestrita && !permiteUrlLivre) {
            throw new IllegalStateException(
                    "Em produção-restrita a URL da Sefin deve ter \"restrita\" no host: EMISSOR_SEFIN_URL parece apontar para produção.");
        }
        FormatoIdDps formato;
        try {
            formato = FormatoIdDps.valueOf((formatoIdDps == null || formatoIdDps.isBlank() ? "auto" : formatoIdDps)
                    .trim().toUpperCase().replace('-', '_'));
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("EMISSOR_SEFIN_ID_DPS_FORMATO deve ser sem-prefixo, com-prefixo ou auto.");
        }
        Path trust = truststoreExtra == null || truststoreExtra.isBlank() ? null : Path.of(truststoreExtra.trim());
        return new SefinConfiguracao(ambiente, uri, connectTimeout, requestTimeout, trust, truststoreSenha, formato,
                "sim".equals(confirmaProducao));
    }

    @Override
    public String toString() {
        return "SefinConfiguracao[ambiente=" + ambiente + ", baseUrl=" + baseUrl + "]";
    }
}
