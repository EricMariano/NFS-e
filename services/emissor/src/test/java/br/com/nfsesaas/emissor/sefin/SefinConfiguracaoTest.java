package br.com.nfsesaas.emissor.sefin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.Test;

class SefinConfiguracaoTest {

    private static SefinConfiguracao cria(String amb, String url, String confirma, boolean livre) {
        return SefinConfiguracao.criar(amb, url, confirma, livre, Duration.ofSeconds(1), Duration.ofSeconds(1), "", "", "auto");
    }

    @Test
    void producaoRestritaUsaUrlPadraoQuandoVazia() {
        var c = cria("producao-restrita", "", "", false);
        assertThat(c.baseUrl().toString()).isEqualTo(SefinConfiguracao.URL_PADRAO_PRODUCAO_RESTRITA);
        assertThat(c.producaoConfirmada()).isFalse();
    }

    @Test
    void producaoSemConfirmacaoFalhaNoStartup() {
        assertThatThrownBy(() -> cria("producao", "https://sefin.nfse.gov.br/v2", "", false))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("EMISSOR_CONFIRMA_PRODUCAO=sim");
        assertThatThrownBy(() -> cria("producao", "https://sefin.nfse.gov.br/v2", "true", false))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void producaoConfirmadaExigeUrlExplicitaQueNaoSejaRestrita() {
        assertThat(cria("producao", "https://sefin.nfse.gov.br/v2", "sim", false).producaoConfirmada()).isTrue();
        assertThatThrownBy(() -> cria("producao", "", "sim", false)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> cria("producao", "https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional", "sim", false))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void producaoRestritaRecusaUrlComCaraDeProducao() {
        assertThatThrownBy(() -> cria("producao-restrita", "https://sefin.nfse.gov.br/v2", "", false))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("restrita");
        // override explícito de teste
        assertThat(cria("producao-restrita", "https://127.0.0.1:9999/x", "", true).baseUrl().getHost()).isEqualTo("127.0.0.1");
    }

    @Test
    void recusaHttpEAmbienteInvalido() {
        assertThatThrownBy(() -> cria("producao-restrita", "http://sefin.producaorestrita.nfse.gov.br", "", false))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> cria("homologacao", "", "", false)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void clienteNaoEnviaEmProducaoSemConfirmacaoMesmoComRecordMontadoAMao() {
        assertThatThrownBy(() -> new SefinConfiguracao("producao", java.net.URI.create("https://sefin.nfse.gov.br/v2"),
                Duration.ofSeconds(1), Duration.ofSeconds(1), null, null, SefinConfiguracao.FormatoIdDps.AUTO, false))
                .isInstanceOf(IllegalStateException.class);
    }
}
