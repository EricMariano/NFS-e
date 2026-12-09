package br.com.nfsesaas.emissor.seguranca;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import org.junit.jupiter.api.Test;

class CifraAesGcmTest {

    private static final byte[] CHAVE = new byte[32];
    private final CifraAesGcm cifra = new CifraAesGcm(CHAVE);

    @Test
    void cifraEDecifra() {
        byte[] claro = "segredo".getBytes(StandardCharsets.UTF_8);
        var c = cifra.cifrar(claro, "a");
        assertThat(c.texto()).isNotEqualTo(claro);
        assertThat(cifra.decifrar(c.texto(), c.nonce(), "a")).isEqualTo(claro);
    }

    @Test
    void nonceNuncaRepete() {
        byte[] claro = {1, 2, 3};
        assertThat(cifra.cifrar(claro, "a").nonce()).isNotEqualTo(cifra.cifrar(claro, "a").nonce());
    }

    @Test
    void aadDiferenteOuDadoAdulteradoFalha() {
        var c = cifra.cifrar(new byte[] {1, 2, 3}, "a");
        assertThatThrownBy(() -> cifra.decifrar(c.texto(), c.nonce(), "b")).isInstanceOf(IllegalStateException.class);
        byte[] ruim = c.texto().clone();
        ruim[0] ^= 1;
        assertThatThrownBy(() -> cifra.decifrar(ruim, c.nonce(), "a")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void chaveDeTamanhoErradoERecusada() {
        assertThatThrownBy(() -> new CifraAesGcm(Arrays.copyOf(CHAVE, 16)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
