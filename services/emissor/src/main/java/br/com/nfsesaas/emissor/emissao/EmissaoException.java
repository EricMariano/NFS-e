package br.com.nfsesaas.emissor.emissao;

import org.springframework.http.HttpStatus;

/** Erro de emissão com status HTTP e código fixo; a mensagem nunca carrega dados do conteúdo. */
public class EmissaoException extends RuntimeException {

    private final HttpStatus status;
    private final String codigo;

    public EmissaoException(HttpStatus status, String codigo) {
        super(codigo, null, false, false);
        this.status = status;
        this.codigo = codigo;
    }

    public HttpStatus status() {
        return status;
    }

    public String codigo() {
        return codigo;
    }
}
