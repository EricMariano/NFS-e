package br.com.nfsesaas.emissor.dps;

/** Dígitos verificadores de CNPJ (numérico e alfanumérico) e CPF. */
public final class Documentos {

    private static final int[] PESOS_CNPJ_1 = { 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 };
    private static final int[] PESOS_CNPJ_2 = { 6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 };

    private Documentos() {
    }

    /** CNPJ de 14 caracteres [0-9A-Z]; cada caractere vale seu código ASCII menos 48. */
    public static boolean cnpjValido(String cnpj) {
        if (cnpj == null || !cnpj.matches("[0-9A-Z]{12}[0-9]{2}")) {
            return false;
        }
        if (cnpj.matches("(.)\\1{13}")) {
            return false;
        }
        int d1 = digito(cnpj, PESOS_CNPJ_1);
        int d2 = digito(cnpj.substring(0, 12) + d1, PESOS_CNPJ_2);
        return cnpj.charAt(12) - '0' == d1 && cnpj.charAt(13) - '0' == d2;
    }

    private static int digito(String base, int[] pesos) {
        int soma = 0;
        for (int i = 0; i < pesos.length; i++) {
            soma += (base.charAt(i) - '0') * pesos[i];
        }
        int resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    }

    public static boolean cpfValido(String cpf) {
        if (cpf == null || !cpf.matches("[0-9]{11}") || cpf.matches("(.)\\1{10}")) {
            return false;
        }
        return cpf.charAt(9) - '0' == digitoCpf(cpf, 9) && cpf.charAt(10) - '0' == digitoCpf(cpf, 10);
    }

    private static int digitoCpf(String cpf, int n) {
        int soma = 0;
        for (int i = 0; i < n; i++) {
            soma += (cpf.charAt(i) - '0') * (n + 1 - i);
        }
        int resto = (soma * 10) % 11;
        return resto == 10 ? 0 : resto;
    }
}
