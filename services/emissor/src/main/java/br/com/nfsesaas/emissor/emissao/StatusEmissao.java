package br.com.nfsesaas.emissor.emissao;

/** Situação de uma emissão. EMITIDA e REJEITADA são definitivas; as demais permitem nova tentativa. */
public enum StatusEmissao {
    PENDENTE, ENVIANDO, EMITIDA, REJEITADA, FALHA_TRANSITORIA
}
