package br.com.nfsesaas.emissor.assinatura;

/** Falha ao assinar. Mensagem fixa: nada do XML, da chave ou do JDK vai para a mensagem. */
public class AssinaturaException extends RuntimeException {

    public AssinaturaException(String mensagem) {
        super(mensagem, null, false, false);
    }
}
