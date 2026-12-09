package br.com.nfsesaas.emissor.emissao;

/**
 * Bucket dos XMLs das NFS-e (ADR 0006). O emissor só grava e lê: não há operação de apagar,
 * nem aqui nem na permissão da credencial.
 */
public interface ArmazenamentoXml {

    /** Falha de armazenamento. Códigos fixos: OBJETO_DIVERGENTE, OBJETO_AUSENTE, S3_FALHOU. */
    class ArmazenamentoException extends RuntimeException {
        private final String codigo;

        public ArmazenamentoException(String codigo) {
            super(codigo, null, false, false);
            this.codigo = codigo;
        }

        public String codigo() {
            return codigo;
        }
    }

    /**
     * Grava o objeto com Object Lock e checksum SHA-256. Se a chave já existe (reprocessamento),
     * só confere o SHA-256 do que está lá; divergência lança OBJETO_DIVERGENTE e nada é regravado.
     */
    void gravar(String chave, byte[] conteudo, String sha256Hex);

    /** Lê o objeto. Ausente lança OBJETO_AUSENTE. */
    byte[] ler(String chave);
}
