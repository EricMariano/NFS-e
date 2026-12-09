package br.com.nfsesaas.emissor.dps;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.function.UnaryOperator;

import jakarta.validation.Validation;

import org.junit.jupiter.api.Test;

import br.com.nfsesaas.emissor.dps.DpsInvalidaException.Erro;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Endereco;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Servico;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Tomador;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Valores;

/** Testes unitários da montagem: sem Spring e sem banco. */
class DpsMontadorTest {

    private static final Clock RELOGIO = Clock.fixed(Instant.parse("2026-12-09T13:00:00Z"), ZoneOffset.UTC);
    private static final DpsValidadorXsd XSD = new DpsValidadorXsd();
    private static final DpsMontador MONTADOR = new DpsMontador(
            Validation.buildDefaultValidatorFactory().getValidator(), XSD, RELOGIO, "producao-restrita", "emissor-0.1.0");

    private static String golden(String nome) throws IOException {
        try (var in = DpsMontadorTest.class.getResourceAsStream("/dps/" + nome)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static DpsInvalidaException recusa(DpsRequisicao r) {
        var e = org.junit.jupiter.api.Assertions.assertThrows(DpsInvalidaException.class, () -> MONTADOR.montar(r));
        return e;
    }

    private static void recusaCampo(DpsRequisicao r, String campo) {
        assertThat(recusa(r).erros()).extracting(Erro::campo).contains(campo);
    }

    // ---- golden files ----

    @Test
    void tomadorPjNacionalIgualAoGolden() throws IOException {
        var dps = MONTADOR.montar(DpsFixtures.tomadorPjNacional());
        assertThat(dps.xml()).isEqualTo(golden("golden-tomador-pj-nacional.xml"));
        assertThat(dps.idDps()).isEqualTo("DPS355030821234567800019500001000000000000001").hasSize(45);
    }

    @Test
    void tomadorExteriorIgualAoGolden() throws IOException {
        var dps = MONTADOR.montar(DpsFixtures.tomadorExterior());
        assertThat(dps.xml()).isEqualTo(golden("golden-tomador-exterior.xml"));
        assertThat(dps.idDps()).isEqualTo("DPS355030821234567800019500001000000000000002");
    }

    @Test
    void goldenFilesValidamNoXsd() throws IOException {
        XSD.validar(golden("golden-tomador-pj-nacional.xml"));
        XSD.validar(golden("golden-tomador-exterior.xml"));
    }

    // ---- XSD ----

    @Test
    void xsdRecusaElementoForaDeOrdem() throws IOException {
        // tpAmb e dhEmi trocados: xs:sequence exige a ordem do leiaute.
        String xml = golden("golden-tomador-pj-nacional.xml").replace(
                "<tpAmb>2</tpAmb><dhEmi>2026-12-09T10:00:00-03:00</dhEmi>",
                "<dhEmi>2026-12-09T10:00:00-03:00</dhEmi><tpAmb>2</tpAmb>");
        assertThatThrownBy(() -> XSD.validar(xml)).isInstanceOf(DpsInvalidaException.class);
    }

    @Test
    void xsdRecusaCampoObrigatorioAusenteEFormatoInvalido() throws IOException {
        String semFinNFSe = golden("golden-tomador-pj-nacional.xml").replace("<finNFSe>0</finNFSe>", "");
        assertThatThrownBy(() -> XSD.validar(semFinNFSe)).isInstanceOf(DpsInvalidaException.class);
        String valorMalFormado = golden("golden-tomador-pj-nacional.xml").replace("10000.00", "10000.5");
        assertThatThrownBy(() -> XSD.validar(valorMalFormado)).isInstanceOf(DpsInvalidaException.class);
        assertThatThrownBy(() -> XSD.validar("<DPS")).isInstanceOf(DpsInvalidaException.class);
    }

    @Test
    void textoForaDoLatin1EhRecusadoPeloXsdDepoisDeMontar() {
        // TSString (logradouro etc.) limita texto a U+0021..U+00FF; o euro só aparece na validação final.
        var base = DpsFixtures.tomadorPjNacional();
        var t = base.tomador();
        var e = t.endereco();
        var r = comTomador(base, new Tomador(t.cnpj(), null, null, null, t.nome(),
                new Endereco(e.nacional(), null, "Rua € 1", e.numero(), null, e.bairro()), null, null));
        assertThat(recusa(r).erros()).extracting(Erro::campo).isNotEmpty().containsOnly("xsd");
    }

    // ---- formato e escape ----

    @Test
    void valoresSaemComDuasCasasEPontoDecimal() {
        var r = comValores(DpsFixtures.tomadorPjNacional(), new Valores(new BigDecimal("1234.5"), 1, null, new BigDecimal("4.5")));
        String xml = MONTADOR.montar(r).xml();
        assertThat(xml).contains("<vServ>1234.50</vServ>").contains("<pTotTribSN>4.50</pTotTribSN>");
        var inteiro = comValores(DpsFixtures.tomadorPjNacional(), new Valores(new BigDecimal("1E+3"), 1, null, new BigDecimal("0")));
        assertThat(MONTADOR.montar(inteiro).xml()).contains("<vServ>1000.00</vServ>").contains("<pTotTribSN>0.00</pTotTribSN>");
    }

    @Test
    void escapaCaracteresEspeciaisEPreservaAcentos() {
        var base = DpsFixtures.tomadorPjNacional();
        var s = base.servico();
        var r = comServico(base, new Servico(s.municipioPrestacao(), null, s.codigoTributacaoNacional(), null, s.nbs(),
                "  Manutenção & suporte <TI>\r\n2ª linha  ", null));
        String xml = MONTADOR.montar(r).xml();
        assertThat(xml).contains("<xDescServ>Manutenção &amp; suporte &lt;TI&gt;\n2ª linha</xDescServ>");
    }

    @Test
    void xmlSaiCompactoESemPrefixoDeNamespace() {
        String xml = MONTADOR.montar(DpsFixtures.tomadorPjNacional()).xml();
        assertThat(xml).startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?><DPS xmlns=\"http://www.sped.fazenda.gov.br/nfse\" versao=\"1.02\">")
                .doesNotContain("\n").doesNotContain("> <").doesNotContain("<ns");
    }

    @Test
    void dhEmiVaiNoFusoDeSaoPauloESemFracao() {
        var r = comEmissao(DpsFixtures.tomadorPjNacional(), OffsetDateTime.parse("2026-12-09T13:00:00.789Z"));
        assertThat(MONTADOR.montar(r).xml()).contains("<dhEmi>2026-12-09T10:00:00-03:00</dhEmi>");
    }

    @Test
    void semEmitidaEmUsaORelogio() {
        var r = comEmissao(DpsFixtures.tomadorPjNacional(), null);
        assertThat(MONTADOR.montar(r).xml()).contains("<dhEmi>2026-12-09T10:00:00-03:00</dhEmi>");
    }

    @Test
    void ambienteProducaoGeraTpAmb1() {
        var m = new DpsMontador(Validation.buildDefaultValidatorFactory().getValidator(), XSD, RELOGIO, "producao", "x");
        assertThat(m.montar(DpsFixtures.tomadorPjNacional()).xml()).contains("<tpAmb>1</tpAmb>");
    }

    // ---- regras do Simples (sem xNome/end do prestador, regApTribSN, pTotTribSN, sem pAliq) ----

    @Test
    void regrasDoSimplesNaDps() {
        String xml = MONTADOR.montar(DpsFixtures.tomadorPjNacional()).xml();
        String prest = xml.substring(xml.indexOf("<prest>"), xml.indexOf("</prest>"));
        assertThat(prest).doesNotContain("<xNome>").doesNotContain("<end>")
                .contains("<opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib>");
        assertThat(xml).contains("<totTrib><pTotTribSN>6.00</pTotTribSN></totTrib>")
                .doesNotContain("pAliq").doesNotContain("indTotTrib").doesNotContain("IBSCBS/valores/trib/gIBSCBS")
                .doesNotContain("vBC").doesNotContain("vCBS").doesNotContain("regApIBSCBSSN").doesNotContain("cAtvSN");
        assertThat(xml).contains("<tpRetISSQN>1</tpRetISSQN>").contains("<tpEmit>1</tpEmit>").contains("<indDest>0</indDest>");
    }

    @Test
    void regApTribSnPadraoE1() {
        var p = DpsFixtures.prestador();
        var r = new DpsRequisicao(1, 1L, LocalDate.parse("2026-12-09"), DpsFixtures.EMISSAO,
                new DpsRequisicao.Prestador(p.cnpj(), p.municipioEmissor(), "123", "11999998888", "a@b.com", null),
                DpsFixtures.tomadorPjNacional().tomador(), DpsFixtures.servico(null),
                DpsFixtures.tomadorPjNacional().valores(), null);
        String xml = MONTADOR.montar(r).xml();
        assertThat(xml).contains("<IM>123</IM><fone>11999998888</fone><email>a@b.com</email><regTrib>")
                .contains("<regApTribSN>1</regApTribSN>").doesNotContain("<IBSCBS>");
    }

    // ---- Id da DPS ----

    @Test
    void idDaDpsSegueARegraOficial() {
        assertThat(IdDps.formar("3550308", "12345678000195", 1, 1))
                .isEqualTo("DPS355030821234567800019500001000000000000001")
                .matches("DPS[0-9]{7}(1[0-9]{14}|2[0-9A-Z]{14})[0-9]{20}");
        assertThat(IdDps.formar("3304557", "AB123456000123", 49999, 999_999_999_999_999L))
                .isEqualTo("DPS3304557" + "2" + "AB123456000123" + "49999" + "999999999999999").hasSize(45);
    }

    @Test
    void cnpjAlfanumericoEhAceitoQuandoODigitoConfere() {
        assertThat(Documentos.cnpjValido("12345678000195")).isTrue();
        assertThat(Documentos.cnpjValido("12345678000196")).isFalse();
        assertThat(Documentos.cnpjValido("11111111111111")).isFalse();
        assertThat(Documentos.cnpjValido("12ABC34501DE35")).isTrue(); // exemplo oficial da Receita
        assertThat(Documentos.cpfValido("52998224725")).isTrue();
        assertThat(Documentos.cpfValido("52998224726")).isFalse();
    }

    // ---- recusas de entrada ----

    @Test
    void recusaCamposObrigatoriosEFormatos() {
        var r = new DpsRequisicao(null, 0L, null, null, null, null, null, null, null);
        assertThat(recusa(r).erros()).extracting(Erro::campo)
                .contains("serie", "numero", "competencia", "prestador", "tomador", "servico", "valores");
        var base = DpsFixtures.tomadorPjNacional();
        var p = base.prestador();
        var ruim = new DpsRequisicao(base.serie(), base.numero(), base.competencia(), base.emitidaEm(),
                new DpsRequisicao.Prestador("123", "35", null, null, null, 9), base.tomador(), base.servico(), base.valores(), base.ibsCbs());
        assertThat(recusa(ruim).erros()).extracting(Erro::campo)
                .contains("prestador.cnpj", "prestador.municipioEmissor", "prestador.regApTribSN");
        assertThat(p).isNotNull();
    }

    @Test
    void recusaDigitoVerificadorEMesmoCnpjNosDoisLados() {
        var base = DpsFixtures.tomadorPjNacional();
        var t = base.tomador();
        recusaCampo(com(base, t.endereco(), "11222333000182", null), "tomador.cnpj");
        recusaCampo(com(base, t.endereco(), base.prestador().cnpj(), null), "tomador.cnpj");
    }

    @Test
    void recusaMaisDeUmDocumentoDoTomador() {
        var base = DpsFixtures.tomadorPjNacional();
        var t = base.tomador();
        var dois = new Tomador(t.cnpj(), "52998224725", null, null, t.nome(), t.endereco(), null, null);
        recusaCampo(comTomador(base, dois), "tomador");
        var nenhum = new Tomador(null, null, null, null, t.nome(), t.endereco(), null, null);
        recusaCampo(comTomador(base, nenhum), "tomador");
    }

    @Test
    void recusaEnderecoIncompativelComODocumento() {
        var nac = DpsFixtures.tomadorPjNacional();
        var ext = DpsFixtures.tomadorExterior();
        // PJ nacional sem endereço (E0235)
        recusaCampo(com(nac, null, nac.tomador().cnpj(), null), "tomador.endereco");
        // NIF com endereço nacional (E0242)
        recusaCampo(comTomador(ext, new Tomador(null, null, "123", null, "Acme", nac.tomador().endereco(), null, null)),
                "tomador.endereco");
        // país BR no exterior (E0246)
        var br = new Endereco(null, new Endereco.Exterior("BR", "1", "X", "Y"), "Rua", "1", null, "B");
        recusaCampo(comTomador(ext, new Tomador(null, null, "123", null, "Acme", br, null, null)), "tomador.endereco.exterior.pais");
        // nacional e exterior juntos
        var ambos = new Endereco(nac.tomador().endereco().nacional(), ext.tomador().endereco().exterior(), "Rua", "1", null, "B");
        recusaCampo(comTomador(nac, new Tomador(nac.tomador().cnpj(), null, null, null, "X", ambos, null, null)), "tomador.endereco");
    }

    @Test
    void recusaCNaoNifZeroEExportacaoSemComExt() {
        var ext = DpsFixtures.tomadorExterior();
        var t = ext.tomador();
        recusaCampo(comTomador(ext, new Tomador(null, null, null, 0, t.nome(), t.endereco(), null, null)), "tomador.motivoSemNif");
        var s = ext.servico();
        var semComExt = comServico(ext, new Servico(s.municipioPrestacao(), null, s.codigoTributacaoNacional(), null, s.nbs(), s.descricao(), null));
        recusaCampo(semComExt, "servico.comercioExterior");
        var aceito = comTomador(ext, new Tomador(null, null, null, 1, t.nome(), t.endereco(), null, null));
        assertThat(MONTADOR.montar(aceito).xml()).contains("<cNaoNIF>1</cNaoNIF>").doesNotContain("<NIF>");
    }

    @Test
    void recusaValoresInvalidos() {
        var base = DpsFixtures.tomadorPjNacional();
        for (var v : new BigDecimal[] { BigDecimal.ZERO, new BigDecimal("-1"), new BigDecimal("10.001"), new BigDecimal("1000000000000000") }) {
            recusaCampo(comValores(base, new Valores(v, 1, null, new BigDecimal("6"))), "valores.valorServico");
        }
        recusaCampo(comValores(base, new Valores(BigDecimal.TEN, 1, null, new BigDecimal("100"))), "valores.percentualTotalTributosSn");
        recusaCampo(comValores(base, new Valores(BigDecimal.TEN, 1, null, new BigDecimal("-1"))), "valores.percentualTotalTributosSn");
        assertThat(MONTADOR.montar(comValores(base, new Valores(new BigDecimal("10.10"), 1, null, new BigDecimal("99.99")))).xml())
                .contains("<pTotTribSN>99.99</pTotTribSN>");
    }

    @Test
    void recusaPaisResultadoForaDeLugar() {
        var nac = DpsFixtures.tomadorPjNacional();
        recusaCampo(comValores(nac, new Valores(BigDecimal.TEN, 1, "US", BigDecimal.ONE)), "valores.paisResultado");
        var ext = DpsFixtures.tomadorExterior();
        recusaCampo(comValores(ext, new Valores(BigDecimal.TEN, 3, null, BigDecimal.ONE)), "valores.paisResultado");
        recusaCampo(comValores(ext, new Valores(BigDecimal.TEN, 2, null, BigDecimal.ONE)), "valores.tribIssqn");
    }

    @Test
    void recusaClassificacaoEIdentificacaoInconsistentes() {
        var base = DpsFixtures.tomadorPjNacional();
        var ruim = new DpsRequisicao(base.serie(), base.numero(), base.competencia(), base.emitidaEm(), base.prestador(),
                base.tomador(), base.servico(), base.valores(), new DpsRequisicao.IbsCbs(0, "100301", "000", "200001"));
        recusaCampo(ruim, "ibsCbs.cClassTrib");
        var s = base.servico();
        recusaCampo(comServico(base, new Servico(null, null, s.codigoTributacaoNacional(), null, s.nbs(), s.descricao(), null)), "servico");
        recusaCampo(comServico(base, new Servico("3550308", null, s.codigoTributacaoNacional(), null, null, s.descricao(), null)), "servico.nbs");
        recusaCampo(comServico(base, new Servico("3550308", null, s.codigoTributacaoNacional(), "000", s.nbs(), s.descricao(), null)),
                "servico.codigoTributacaoMunicipal");
    }

    @Test
    void recusaCompetenciaPosteriorAEmissaoESerieFora() {
        var base = DpsFixtures.tomadorPjNacional();
        var futura = new DpsRequisicao(base.serie(), base.numero(), LocalDate.parse("2026-12-10"), base.emitidaEm(), base.prestador(),
                base.tomador(), base.servico(), base.valores(), base.ibsCbs());
        recusaCampo(futura, "competencia");
        var serie = new DpsRequisicao(50000, base.numero(), base.competencia(), base.emitidaEm(), base.prestador(),
                base.tomador(), base.servico(), base.valores(), base.ibsCbs());
        recusaCampo(serie, "serie");
    }

    @Test
    void erroNaoCarregaOValorRecebido() {
        var base = DpsFixtures.tomadorPjNacional();
        var p = base.prestador();
        var r = new DpsRequisicao(base.serie(), base.numero(), base.competencia(), base.emitidaEm(),
                new DpsRequisicao.Prestador("SEGREDO-XYZ", p.municipioEmissor(), null, null, null, 1), base.tomador(),
                base.servico(), base.valores(), base.ibsCbs());
        assertThat(recusa(r).erros().toString()).doesNotContain("SEGREDO-XYZ");
    }

    // ---- auxiliares ----

    private static DpsRequisicao comTomador(DpsRequisicao b, Tomador t) {
        return new DpsRequisicao(b.serie(), b.numero(), b.competencia(), b.emitidaEm(), b.prestador(), t, b.servico(), b.valores(), b.ibsCbs());
    }

    private static DpsRequisicao com(DpsRequisicao b, Endereco e, String cnpj, UnaryOperator<Tomador> x) {
        var t = b.tomador();
        return comTomador(b, new Tomador(cnpj, null, null, null, t.nome(), e, null, null));
    }

    private static DpsRequisicao comServico(DpsRequisicao b, Servico s) {
        return new DpsRequisicao(b.serie(), b.numero(), b.competencia(), b.emitidaEm(), b.prestador(), b.tomador(), s, b.valores(), b.ibsCbs());
    }

    private static DpsRequisicao comValores(DpsRequisicao b, Valores v) {
        return new DpsRequisicao(b.serie(), b.numero(), b.competencia(), b.emitidaEm(), b.prestador(), b.tomador(), b.servico(), v, b.ibsCbs());
    }

    private static DpsRequisicao comEmissao(DpsRequisicao b, OffsetDateTime e) {
        return new DpsRequisicao(b.serie(), b.numero(), b.competencia(), e, b.prestador(), b.tomador(), b.servico(), b.valores(), b.ibsCbs());
    }
}
