package br.com.nfsesaas.emissor.dps;

/**
 * Identificador da DPS (infDPS/@Id): "DPS" + município emissor (7) + tipo de inscrição (1,
 * 2 = CNPJ) + CNPJ (14) + série (5) + número (15), 45 posições. Determinístico: é a base da
 * idempotência (E0014 na Sefin quando a mesma DPS é reenviada).
 */
public final class IdDps {

    private IdDps() {
    }

    public static String formar(String municipioEmissor, String cnpj, int serie, long numero) {
        return "DPS" + municipioEmissor + "2" + cnpj + String.format("%05d", serie) + String.format("%015d", numero);
    }
}
