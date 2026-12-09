package br.com.nfsesaas.emissor.sefin;

/** O id de certificado informado não existe no emissor. */
public class CertificadoNaoEncontradoException extends RuntimeException {

    public CertificadoNaoEncontradoException() {
        super("Certificado não encontrado.");
    }
}
