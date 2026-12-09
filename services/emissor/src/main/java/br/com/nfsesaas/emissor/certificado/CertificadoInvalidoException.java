package br.com.nfsesaas.emissor.certificado;

/** Certificado recusado. A mensagem é fixa por código: nunca carrega dado do certificado ou da senha. */
public class CertificadoInvalidoException extends RuntimeException {

    public enum Motivo {
        ARQUIVO_OU_SENHA_INVALIDO("O arquivo não é um PKCS#12 válido ou a senha está incorreta."),
        SEM_CHAVE_PRIVADA("O arquivo não contém chave privada com certificado."),
        CNPJ_NAO_ENCONTRADO("Não foi possível extrair o CNPJ do certificado."),
        CNPJ_DIVERGENTE("O CNPJ do certificado é diferente do esperado."),
        CNPJ_ESPERADO_INVALIDO("O CNPJ esperado deve ter 14 dígitos."),
        VENCIDO("O certificado está vencido."),
        AINDA_NAO_VALIDO("O certificado ainda não está válido.");

        final String mensagem;

        Motivo(String mensagem) {
            this.mensagem = mensagem;
        }
    }

    private final Motivo motivo;

    public CertificadoInvalidoException(Motivo motivo) {
        super(motivo.mensagem, null, false, false);
        this.motivo = motivo;
    }

    public Motivo motivo() {
        return motivo;
    }
}
