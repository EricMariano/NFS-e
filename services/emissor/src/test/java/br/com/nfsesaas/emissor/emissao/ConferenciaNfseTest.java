package br.com.nfsesaas.emissor.emissao;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;

import org.junit.jupiter.api.Test;

import br.com.nfsesaas.emissor.dps.DpsFixtures;
import br.com.nfsesaas.emissor.dps.DpsRequisicao;

/** Normalização da conferência (F1.7): decimais, documentos e datas. */
class ConferenciaNfseTest {

    private static final String ID = "DPS355030821234567800019500001000000000000001";

    private static String xml(String vServ, String tomaCnpj, String dCompet, String prestCnpj) {
        return "<NFSe xmlns=\"http://www.sped.fazenda.gov.br/nfse\"><infNFSe Id=\"NFSx\">"
                + "<emit><CNPJ>12345678000195</CNPJ></emit><DPS><infDPS Id=\"" + ID + "\">"
                + "<dCompet>" + dCompet + "</dCompet><prest><CNPJ>" + prestCnpj + "</CNPJ></prest>"
                + "<toma><CNPJ>" + tomaCnpj + "</CNPJ></toma><serv><cServ><cTribNac>010101</cTribNac></cServ></serv>"
                + "<valores><vServPrest><vServ>" + vServ + "</vServ></vServPrest></valores>"
                + "</infDPS></DPS></infNFSe></NFSe>";
    }

    @Test
    void valoresEquivalentesNaoDivergem() {
        DpsRequisicao d = DpsFixtures.tomadorPjNacional();
        assertThat(d.valores().valorServico()).isEqualByComparingTo(new BigDecimal("10000"));
        var campos = ConferenciaNfse.divergencias(xml("10000.0", "11.222.333/0001-81", "2026-12-09", "12345678000195"),
                ID, d);
        assertThat(campos).isEmpty();
    }

    @Test
    void listaTodosOsCamposDivergentes() {
        var campos = ConferenciaNfse.divergencias(xml("1.00", "99888777000155", "2026-12-10", "99999999000191"),
                ID, DpsFixtures.tomadorPjNacional());
        assertThat(campos).containsExactlyInAnyOrder("prestador.cnpj", "tomador.documento", "valores.valorServico",
                "competencia");
        assertThat(LocalDate.parse("2026-12-09")).isNotNull();
    }

    @Test
    void xmlSemDpsOuIlegivelDiverge() {
        var d = DpsFixtures.tomadorPjNacional();
        assertThat(ConferenciaNfse.divergencias("<NFSe/>", ID, d)).containsExactly("nfse.xml");
        assertThat(ConferenciaNfse.divergencias("não é xml", ID, d)).containsExactly("nfse.xml");
    }
}
