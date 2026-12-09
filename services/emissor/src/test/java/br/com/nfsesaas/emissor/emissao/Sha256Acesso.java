package br.com.nfsesaas.emissor.emissao;

/** Acesso de teste ao utilitário de SHA-256 do pacote. */
public final class Sha256Acesso {
    private Sha256Acesso() {
    }

    public static String hex(byte[] b) {
        return Sha256.hex(b);
    }
}
