package br.com.nfsesaas.emissor.sefin;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * Resultado de uma chamada à Sefin Nacional. Cada operação do {@link SefinCliente} devolve um
 * subconjunto destes tipos (documentado no método); nenhuma lança exceção por resposta da Sefin
 * ou falha de rede.
 */
public sealed interface ResultadoSefin {

    /** NFS-e gerada (POST /nfse) ou obtida (GET /nfse/{chave}). */
    record NfseObtida(String chaveAcesso, String nfseXml, String numero, OffsetDateTime dataEmissao,
            String corpoBruto) implements ResultadoSefin {
    }

    /** GET /dps/{id}: a NFS-e gerada a partir da DPS existe e esta é a chave de acesso dela. */
    record ChaveEncontrada(String chaveAcesso, String corpoBruto) implements ResultadoSefin {
    }

    /** HEAD /dps/{id}: existe NFS-e gerada a partir da DPS (a resposta não traz a chave). */
    record DpsExiste() implements ResultadoSefin {
    }

    /** A Sefin recusou (HTTP 4xx com ou sem lista de erros). Reenviar igual não adianta. */
    record Rejeicao(int status, List<ErroSefin> erros, String corpoBruto) implements ResultadoSefin {

        /** E0014: série, número, município e CNPJ já existem. Não é falha: consultar por Id da DPS. */
        public boolean duplicada() {
            return erros.stream().anyMatch(e -> "E0014".equalsIgnoreCase(e.codigo()));
        }

        /** E1000 e E999/E0999 podem ser transitórios (pesquisa F1.1, seção 9): retentar com limite. */
        public boolean possivelmenteTransitoria() {
            return erros.stream().anyMatch(e -> e.codigo() != null
                    && List.of("E1000", "E999", "E0999").contains(e.codigo().toUpperCase()));
        }
    }

    /** HTTP 404: DPS ou NFS-e inexistente na Sefin. */
    record NaoEncontrado() implements ResultadoSefin {
    }

    /** Timeout, erro de rede/TLS, 5xx, 408/429 ou resposta 2xx ilegível. Pode retentar; no POST, antes consulte por Id. */
    record FalhaTransitoria(String motivo, Integer status) implements ResultadoSefin {
    }
}
