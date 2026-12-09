package br.com.nfsesaas.emissor.dps;

/** DPS montada e validada pelo XSD, ainda sem assinatura (F1.4 assina). */
public record DpsMontada(String idDps, String xml) {
}
