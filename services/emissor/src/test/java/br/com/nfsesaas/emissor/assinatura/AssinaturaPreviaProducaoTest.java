package br.com.nfsesaas.emissor.assinatura;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.TestPropertySource;

import br.com.nfsesaas.emissor.TesteBase;

/** Em produção a rota de depuração nem é registrada. */
@TestPropertySource(properties = {"emissor.ambiente=producao", "emissor.confirma-producao=sim",
        "emissor.sefin.url=https://sefin.nfse.gov.br/v2"})
class AssinaturaPreviaProducaoTest extends TesteBase {

    @Autowired
    ApplicationContext contexto;

    @Test
    void controllerDePreviaNaoExisteEmProducao() {
        assertThat(contexto.getBeanNamesForType(AssinaturaPreviaController.class)).isEmpty();
    }
}
