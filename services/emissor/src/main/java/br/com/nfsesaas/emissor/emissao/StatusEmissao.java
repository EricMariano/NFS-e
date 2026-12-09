package br.com.nfsesaas.emissor.emissao;

/**
 * Situação de uma emissão. EMITIDA, REJEITADA e CONFLITO_NUMERACAO são definitivas para o Id;
 * as demais permitem nova tentativa.
 */
public enum StatusEmissao {
    PENDENTE, ENVIANDO, EMITIDA, REJEITADA, FALHA_TRANSITORIA, CONFLITO_NUMERACAO
}
