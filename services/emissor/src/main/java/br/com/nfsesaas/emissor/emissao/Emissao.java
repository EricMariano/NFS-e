package br.com.nfsesaas.emissor.emissao;

import java.time.OffsetDateTime;
import java.util.UUID;

/** Linha da tabela emissoes. {@code emAndamento}: há tentativa ENVIANDO dentro do prazo (lease). */
public record Emissao(String idDps, UUID certificadoId, String cnpjPrestador, String hashRequisicao,
        OffsetDateTime dhEmi, StatusEmissao status, String chaveAcesso, String numero, String chaveObjeto,
        String sha256, String errosSefin, String ultimoErro, int tentativas, boolean emAndamento,
        OffsetDateTime criadoEm, OffsetDateTime atualizadoEm, OffsetDateTime emitidaEm,
        String camposDivergentes) {
}
