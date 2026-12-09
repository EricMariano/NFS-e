package br.com.nfsesaas.emissor.emissao;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import br.com.nfsesaas.emissor.sefin.ErroSefin;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Status e metadados da emissão. Nunca traz o XML (use /emissoes/{idDps}/xml). */
public record EmissaoResposta(String idDps, StatusEmissao status, UUID certificadoId, String chaveAcesso,
        String numero, String chaveObjeto, String sha256, List<ErroSefin> errosSefin, String ultimoErro,
        int tentativas, OffsetDateTime dhEmi, OffsetDateTime criadoEm, OffsetDateTime atualizadoEm,
        OffsetDateTime emitidaEm, String codigo, List<String> camposDivergentes) {

    /** Código fixo do 409 quando o número da DPS já foi usado por outra operação. */
    public static final String CODIGO_CONFLITO = "DPS_NUMERO_JA_USADO";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    static EmissaoResposta de(Emissao e) {
        List<ErroSefin> erros = e.errosSefin() == null ? List.of()
                : JSON.readValue(e.errosSefin(), new TypeReference<List<ErroSefin>>() {
                });
        return new EmissaoResposta(e.idDps(), e.status(), e.certificadoId(), e.chaveAcesso(), e.numero(),
                e.chaveObjeto(), e.sha256(), erros, e.ultimoErro(), e.tentativas(), e.dhEmi(), e.criadoEm(),
                e.atualizadoEm(), e.emitidaEm(),
                e.status() == StatusEmissao.CONFLITO_NUMERACAO ? CODIGO_CONFLITO : null,
                e.camposDivergentes() == null ? List.of() : List.of(e.camposDivergentes().split(",")));
    }
}
