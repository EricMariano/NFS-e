package br.com.nfsesaas.emissor.dps;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import br.com.nfsesaas.emissor.TesteBase;

class DpsPreviaApiTest extends TesteBase {

    private static final String PJ = """
            {"serie":1,"numero":7,"competencia":"2026-12-09","emitidaEm":"2026-12-09T10:00:00-03:00",
             "prestador":{"cnpj":"12345678000195","municipioEmissor":"3550308"},
             "tomador":{"cnpj":"11222333000181","nome":"Cliente Exemplo Ltda",
               "endereco":{"nacional":{"municipio":"3304557","cep":"20040020"},"logradouro":"Rua Exemplo","numero":"100","bairro":"Centro"}},
             "servico":{"municipioPrestacao":"3550308","codigoTributacaoNacional":"010101","nbs":"115022000","descricao":"Desenvolvimento de software"},
             "valores":{"valorServico":"10000.00","tribIssqn":1,"percentualTotalTributosSn":6.00},
             "ibsCbs":{"indFinal":0,"cIndOp":"100301","cst":"000","cClassTrib":"000001"}}
            """;

    @Autowired
    MockMvc mvc;

    @Test
    void exigeToken() throws Exception {
        mvc.perform(post("/dps/previa").contentType(MediaType.APPLICATION_JSON).content(PJ))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void devolveOXmlNaoAssinado() throws Exception {
        mvc.perform(post("/dps/previa").header("X-Emissor-Token", "token-de-teste")
                .contentType(MediaType.APPLICATION_JSON).content(PJ))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idDps").value("DPS355030821234567800019500001000000000000007"))
                .andExpect(jsonPath("$.xml").value(org.hamcrest.Matchers.containsString("<nDPS>7</nDPS>")))
                .andExpect(jsonPath("$.xml").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("Signature"))));
    }

    @Test
    void entradaInvalidaVira422ComCampoEMensagem() throws Exception {
        mvc.perform(post("/dps/previa").header("X-Emissor-Token", "token-de-teste")
                .contentType(MediaType.APPLICATION_JSON).content(PJ.replace("12345678000195", "12345678000196")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.codigo").value("DPS_INVALIDA"))
                .andExpect(jsonPath("$.erros[0].campo").value("prestador.cnpj"));
    }

    @Test
    void jsonIlegivelVira400SemEcoDoCorpo() throws Exception {
        mvc.perform(post("/dps/previa").header("X-Emissor-Token", "token-de-teste")
                .contentType(MediaType.APPLICATION_JSON).content("{\"serie\":\"abc-segredo\""))
                .andExpect(status().isBadRequest())
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("segredo"))));
    }
}
