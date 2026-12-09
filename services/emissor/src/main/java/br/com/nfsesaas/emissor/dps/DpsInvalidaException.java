package br.com.nfsesaas.emissor.dps;

import java.util.List;

/** Entrada da DPS recusada. Os erros trazem campo e mensagem, nunca o valor recebido. */
public class DpsInvalidaException extends RuntimeException {

    public record Erro(String campo, String mensagem) {
    }

    private final List<Erro> erros;

    public DpsInvalidaException(List<Erro> erros) {
        super("DPS inválida.", null, false, false);
        this.erros = List.copyOf(erros);
    }

    public List<Erro> erros() {
        return erros;
    }
}
