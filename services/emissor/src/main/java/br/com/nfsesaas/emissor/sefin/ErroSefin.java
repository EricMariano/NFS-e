package br.com.nfsesaas.emissor.sefin;

/** Um erro de rejeição devolvido pela Sefin. Campos ausentes na resposta ficam nulos. */
public record ErroSefin(String codigo, String descricao, String complemento) {
}
