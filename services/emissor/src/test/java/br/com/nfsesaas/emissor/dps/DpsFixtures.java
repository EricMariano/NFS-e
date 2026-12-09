package br.com.nfsesaas.emissor.dps;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

import br.com.nfsesaas.emissor.dps.DpsRequisicao.ComercioExterior;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Endereco;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.IbsCbs;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Prestador;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Servico;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Tomador;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Valores;

/** Requisições de referência, equivalentes aos golden files. Dados fictícios. */
public final class DpsFixtures {

    static final OffsetDateTime EMISSAO = OffsetDateTime.parse("2026-12-09T10:00:00-03:00");

    private DpsFixtures() {
    }

    static Prestador prestador() {
        return new Prestador("12345678000195", "3550308", null, null, null, 1);
    }

    static Servico servico(ComercioExterior comExt) {
        return new Servico("3550308", null, "010101", null, "115022000",
                "Desenvolvimento de software sob demanda", comExt);
    }

    public static DpsRequisicao tomadorPjNacional() {
        var endereco = new Endereco(new Endereco.Nacional("3304557", "20040020"), null, "Rua Exemplo", "100", null, "Centro");
        var tomador = new Tomador("11222333000181", null, null, null, "Cliente Exemplo Ltda", endereco, null, null);
        return new DpsRequisicao(1, 1L, LocalDate.parse("2026-12-09"), EMISSAO, prestador(), tomador, servico(null),
                new Valores(new BigDecimal("10000"), 1, null, new BigDecimal("6")),
                new IbsCbs(0, "100301", "000", "000001"));
    }

    public static DpsRequisicao tomadorExterior() {
        var endereco = new Endereco(null,
                new Endereco.Exterior("US", "94105", "San Francisco", "California"), "Market Street", "1", null, "Downtown");
        var tomador = new Tomador(null, null, "123456789", null, "Acme Inc", endereco, null, null);
        var comExt = new ComercioExterior("1", "0", "220", null, null, "01", "01", "1", null, null, "0", null);
        return new DpsRequisicao(1, 2L, LocalDate.parse("2026-12-09"), EMISSAO, prestador(), tomador, servico(comExt),
                new Valores(new BigDecimal("10000.00"), 3, "US", new BigDecimal("6.00")),
                new IbsCbs(0, null, "410", "410004"));
    }
}
