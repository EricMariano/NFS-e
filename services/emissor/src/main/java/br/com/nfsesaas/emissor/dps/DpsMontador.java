package br.com.nfsesaas.emissor.dps;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import br.com.nfsesaas.emissor.dps.DpsInvalidaException.Erro;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.ComercioExterior;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Endereco;
import br.com.nfsesaas.emissor.dps.DpsRequisicao.Tomador;

/**
 * Monta o XML da DPS 1.02 (sem assinatura) a partir do DTO. Escrita explícita elemento a elemento,
 * na ordem do XSD, e validação final pelo próprio XSD: quem assina (F1.4) e envia (F1.6) recebe
 * sempre um XML válido. Regras da Sefin para ME/EPP do Simples (docs/pesquisa/emissao-nfse-nacional.md,
 * seção 6): sem prest/xNome e prest/end, regApTribSN informado, pTotTribSN em totTrib, sem pAliq.
 */
@Service
public class DpsMontador {

    private static final ZoneId FUSO = ZoneId.of("America/Sao_Paulo");
    private static final DateTimeFormatter DH_EMI = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssxxx");
    private static final BigDecimal LIMITE_VALOR = new BigDecimal("999999999999999.99");

    private final Validator validador;
    private final DpsValidadorXsd xsd;
    private final Clock relogio;
    private final String tpAmb;
    private final String verAplic;

    public DpsMontador(Validator validador, DpsValidadorXsd xsd, Clock relogio,
            @Value("${emissor.ambiente}") String ambiente,
            @Value("${emissor.versao-aplicacao:emissor-0.1.0}") String verAplic) {
        this.validador = validador;
        this.xsd = xsd;
        this.relogio = relogio;
        this.tpAmb = switch (ambiente) {
            case "producao-restrita" -> "2";
            case "producao" -> "1";
            default -> throw new IllegalStateException("EMISSOR_AMBIENTE inválido.");
        };
        if (verAplic.isBlank() || verAplic.length() > 20) {
            throw new IllegalStateException("emissor.versao-aplicacao deve ter de 1 a 20 caracteres.");
        }
        this.verAplic = verAplic;
    }

    /** Monta e valida. Lança DpsInvalidaException se a entrada ou o XML violar alguma regra. */
    public DpsMontada montar(DpsRequisicao r) {
        if (r == null) {
            throw new DpsInvalidaException(List.of(new Erro("corpo", "A requisição é obrigatória.")));
        }
        List<Erro> erros = new ArrayList<>();
        for (ConstraintViolation<DpsRequisicao> v : validador.validate(r)) {
            erros.add(new Erro(v.getPropertyPath().toString(), v.getMessage()));
        }
        erros.sort(Comparator.comparing(Erro::campo));
        if (!erros.isEmpty()) {
            throw new DpsInvalidaException(erros);
        }
        OffsetDateTime emissao = (r.emitidaEm() != null ? r.emitidaEm().toInstant().atZone(FUSO).toOffsetDateTime()
                : OffsetDateTime.now(relogio).atZoneSameInstant(FUSO).toOffsetDateTime()).truncatedTo(ChronoUnit.SECONDS);
        regras(r, emissao, erros);
        if (!erros.isEmpty()) {
            throw new DpsInvalidaException(erros);
        }

        String id = IdDps.formar(r.prestador().municipioEmissor(), r.prestador().cnpj(), r.serie(), r.numero());
        String xml;
        try {
            xml = escrever(r, id, emissao);
        } catch (IllegalArgumentException e) {
            throw new DpsInvalidaException(List.of(new Erro("texto", "Há caractere inválido em XML em algum texto.")));
        }
        xsd.validar(xml);
        return new DpsMontada(id, xml);
    }

    // ---- regras de negócio que o XSD não cobre (todas citadas na pesquisa F1.1) ----

    private void regras(DpsRequisicao r, OffsetDateTime emissao, List<Erro> e) {
        var p = r.prestador();
        var t = r.tomador();
        var s = r.servico();
        var v = r.valores();

        if (!Documentos.cnpjValido(p.cnpj())) {
            e.add(new Erro("prestador.cnpj", "Dígito verificador inválido (E0080)."));
        }
        if (r.competencia().isAfter(emissao.toLocalDate())) {
            e.add(new Erro("competencia", "Não pode ser posterior à data de emissão (E0015)."));
        }

        int docs = (t.cnpj() != null ? 1 : 0) + (t.cpf() != null ? 1 : 0) + (t.nif() != null ? 1 : 0)
                + (t.motivoSemNif() != null ? 1 : 0);
        if (docs != 1) {
            e.add(new Erro("tomador", "Informe exatamente um entre cnpj, cpf, nif e motivoSemNif."));
        }
        if (t.cnpj() != null && !Documentos.cnpjValido(t.cnpj())) {
            e.add(new Erro("tomador.cnpj", "Dígito verificador inválido (E0188)."));
        }
        if (t.cnpj() != null && t.cnpj().equals(p.cnpj())) {
            e.add(new Erro("tomador.cnpj", "Não pode ser igual ao do Prestador (E0202)."));
        }
        if (t.cpf() != null && !Documentos.cpfValido(t.cpf())) {
            e.add(new Erro("tomador.cpf", "Dígito verificador inválido."));
        }
        if (t.motivoSemNif() != null && t.motivoSemNif() == 0) {
            e.add(new Erro("tomador.motivoSemNif", "O valor 0 é rejeitado pela Sefin (E0226); use 1 ou 2."));
        }
        boolean exterior = t.nif() != null || t.motivoSemNif() != null;
        Endereco end = t.endereco();
        if (end != null && (end.nacional() == null) == (end.exterior() == null)) {
            e.add(new Erro("tomador.endereco", "Informe nacional ou exterior, e só um deles."));
        } else if (exterior && (end == null || end.exterior() == null)) {
            e.add(new Erro("tomador.endereco", "Tomador com NIF ou sem NIF exige endereço no exterior (E0242)."));
        } else if (t.cnpj() != null && (end == null || end.nacional() == null)) {
            e.add(new Erro("tomador.endereco", "Tomador PJ nacional exige endereço nacional (E0235)."));
        } else if (end != null && !exterior && end.exterior() != null) {
            e.add(new Erro("tomador.endereco", "Endereço no exterior só com NIF ou motivoSemNif."));
        }
        if (end != null && end.exterior() != null && "BR".equals(end.exterior().pais())) {
            e.add(new Erro("tomador.endereco.exterior.pais", "Não pode ser BR (E0246)."));
        }

        if ((s.municipioPrestacao() == null) == (s.paisPrestacao() == null)) {
            e.add(new Erro("servico", "Informe municipioPrestacao ou paisPrestacao, e só um deles."));
        }
        if ((r.ibsCbs() != null || s.comercioExterior() != null || exterior) && s.nbs() == null) {
            e.add(new Erro("servico.nbs", "Obrigatório com IBS/CBS e em exportação (E0318, E0322)."));
        }
        if ("000".equals(s.codigoTributacaoMunicipal())) {
            e.add(new Erro("servico.codigoTributacaoMunicipal", "O valor 000 não é permitido (E0315)."));
        }
        if (exterior && s.comercioExterior() == null) {
            e.add(new Erro("servico.comercioExterior", "Obrigatório para Tomador no exterior (E0330)."));
        }
        if (s.comercioExterior() != null) {
            comExt(s.comercioExterior(), e);
        }

        decimal("valores.valorServico", v.valorServico(), LIMITE_VALOR, true, e);
        decimal("valores.percentualTotalTributosSn", v.percentualTotalTributosSn(), new BigDecimal("99.99"), false, e);
        if (v.tribIssqn() == 2) {
            e.add(new Erro("valores.tribIssqn", "Imunidade (2) e não incidência (4) estão fora do MVP; use 1 ou 3."));
        }
        if (v.tribIssqn() == 1 && v.paisResultado() != null) {
            e.add(new Erro("valores.paisResultado", "Só informar com tribIssqn 3 (E0591)."));
        }
        if (v.tribIssqn() == 3 && s.municipioPrestacao() != null && v.paisResultado() == null) {
            e.add(new Erro("valores.paisResultado", "Obrigatório na exportação com serviço prestado no Brasil (E0590)."));
        }

        var ic = r.ibsCbs();
        if (ic != null && !ic.cClassTrib().startsWith(ic.cst())) {
            e.add(new Erro("ibsCbs.cClassTrib", "Os 3 primeiros dígitos devem ser iguais ao CST (E0959)."));
        }
    }

    private void comExt(ComercioExterior c, List<Erro> e) {
        if ("0".equals(c.modoPrestacao())) {
            e.add(new Erro("servico.comercioExterior.modoPrestacao", "O valor 0 é rejeitado (E0333)."));
        }
        if ("00".equals(c.mecanismoApoioPrestador())) {
            e.add(new Erro("servico.comercioExterior.mecanismoApoioPrestador", "O valor 00 é rejeitado; use 01 se não houver."));
        }
        if ("0".equals(c.movimentacaoTemporariaBens())) {
            e.add(new Erro("servico.comercioExterior.movimentacaoTemporariaBens", "O valor 0 é rejeitado; use 1 se não houver."));
        }
        if ("2".equals(c.movimentacaoTemporariaBens()) && c.numeroDuimp() == null) {
            e.add(new Erro("servico.comercioExterior.numeroDuimp", "Obrigatório com movimentação 2."));
        }
        if ("3".equals(c.movimentacaoTemporariaBens()) && c.numeroDue() == null) {
            e.add(new Erro("servico.comercioExterior.numeroDue", "Obrigatório com movimentação 3."));
        }
        if (c.valorFatura() != null) {
            decimal("servico.comercioExterior.valorFatura", c.valorFatura(), LIMITE_VALOR, false, e);
        }
    }

    /** Até 2 casas decimais, não negativo, dentro do limite do tipo do XSD. */
    private static void decimal(String campo, BigDecimal valor, BigDecimal max, boolean positivo, List<Erro> e) {
        if (valor.signum() < 0 || positivo && valor.signum() == 0) {
            e.add(new Erro(campo, positivo ? "Deve ser maior que zero." : "Não pode ser negativo."));
        } else if (valor.stripTrailingZeros().scale() > 2) {
            e.add(new Erro(campo, "No máximo 2 casas decimais."));
        } else if (valor.compareTo(max) > 0) {
            e.add(new Erro(campo, "Acima do máximo " + max.toPlainString() + "."));
        }
    }

    /** Formato do XSD (TSDec15V2/TSDec2V2): ponto decimal, sempre 2 casas, sem milhar. */
    private static String dec(BigDecimal v) {
        return v.setScale(2).toPlainString();
    }

    // ---- escrita, na ordem exata do XSD (xs:sequence) ----

    private String escrever(DpsRequisicao r, String id, OffsetDateTime emissao) {
        var p = r.prestador();
        var s = r.servico();
        var x = new XmlCompacto();
        x.abre("DPS", "xmlns", "http://www.sped.fazenda.gov.br/nfse", "versao", "1.02");
        x.abre("infDPS", "Id", id);
        x.el("tpAmb", tpAmb);
        x.el("dhEmi", DH_EMI.format(emissao));
        x.el("verAplic", verAplic);
        x.el("serie", r.serie().toString());
        x.el("nDPS", r.numero().toString());
        x.el("dCompet", r.competencia().toString());
        x.el("tpEmit", "1");
        x.el("finNFSe", "0");
        x.el("cLocEmi", p.municipioEmissor());

        x.abre("prest");
        x.el("CNPJ", p.cnpj());
        x.el("IM", texto(p.inscricaoMunicipal()));
        // Sem xNome e end: a Sefin preenche pelo cadastro quando tpEmit = 1 (E0121, E0128).
        x.el("fone", p.telefone());
        x.el("email", texto(p.email()));
        x.abre("regTrib");
        x.el("opSimpNac", "3");
        x.el("regApTribSN", String.valueOf(p.regApTribSN() != null ? p.regApTribSN() : 1));
        x.el("regEspTrib", "0");
        x.fecha().fecha();

        tomador(x, r.tomador());
        x.el("indDest", "0");

        x.abre("serv");
        x.abre("locPrest");
        x.el("cLocPrestacao", s.municipioPrestacao());
        x.el("cPaisPrestacao", s.paisPrestacao());
        x.fecha();
        x.abre("cServ");
        x.el("cTribNac", s.codigoTributacaoNacional());
        x.el("cTribMun", s.codigoTributacaoMunicipal());
        x.el("cNBS", s.nbs());
        x.el("xDescServ", texto(s.descricao()).replace("\r\n", "\n").replace('\r', '\n'));
        x.fecha();
        if (s.comercioExterior() != null) {
            comExt(x, s.comercioExterior());
        }
        x.fecha();

        var v = r.valores();
        x.abre("valores");
        x.abre("vServPrest").el("vServ", dec(v.valorServico())).fecha();
        x.abre("trib");
        x.abre("tribMun");
        x.el("tribISSQN", v.tribIssqn().toString());
        x.el("cPaisResult", v.paisResultado());
        x.el("tpRetISSQN", "1");
        x.fecha(); // sem pAliq: ME/EPP com regApTribSN 1 e sem retenção (E0625)
        x.abre("totTrib").el("pTotTribSN", dec(v.percentualTotalTributosSn())).fecha();
        x.fecha().fecha();

        var ic = r.ibsCbs();
        if (ic != null) {
            x.abre("IBSCBS");
            x.el("indFinal", ic.indFinal().toString());
            x.el("cIndOp", ic.cIndOp());
            x.abre("valores").abre("trib");
            x.el("CST", ic.cst());
            x.el("cClassTrib", ic.cClassTrib());
            x.fecha().fecha().fecha();
        }
        x.fecha().fecha();
        return x.fim();
    }

    private void tomador(XmlCompacto x, Tomador t) {
        x.abre("toma");
        x.el("CNPJ", t.cnpj());
        x.el("CPF", t.cpf());
        x.el("NIF", texto(t.nif()));
        x.el("cNaoNIF", t.motivoSemNif() == null ? null : t.motivoSemNif().toString());
        x.el("xNome", texto(t.nome()));
        var end = t.endereco();
        if (end != null) {
            x.abre("end");
            if (end.nacional() != null) {
                x.abre("endNac").el("cMun", end.nacional().municipio()).el("CEP", end.nacional().cep()).fecha();
            } else {
                var ex = end.exterior();
                x.abre("endExt").el("cPais", ex.pais()).el("cEndPost", texto(ex.codigoPostal()))
                        .el("xCidade", texto(ex.cidade())).el("xEstProvReg", texto(ex.estadoProvinciaRegiao())).fecha();
            }
            x.el("xLgr", texto(end.logradouro()));
            x.el("nro", texto(end.numero()));
            x.el("xCpl", texto(end.complemento()));
            x.el("xBairro", texto(end.bairro()));
            x.fecha();
        }
        x.el("fone", t.telefone());
        x.el("email", texto(t.email()));
        x.fecha();
    }

    private void comExt(XmlCompacto x, ComercioExterior c) {
        x.abre("comExt");
        x.el("mdPrestacao", c.modoPrestacao());
        x.el("vincPrest", c.vinculoPrestacao());
        x.el("tpMoeda", c.moeda());
        x.el("nFatura", c.numeroFatura());
        x.el("vFatura", c.valorFatura() == null ? null : dec(c.valorFatura()));
        x.el("mecAFComexP", c.mecanismoApoioPrestador());
        x.el("mecAFComexT", c.mecanismoApoioTomador());
        x.el("movTempBens", c.movimentacaoTemporariaBens());
        x.el("nDUIMP", c.numeroDuimp());
        x.el("nDUE", c.numeroDue());
        x.el("mdic", c.enviarMdic());
        x.el("nContCambio", c.numeroContratoCambio());
        x.fecha();
    }

    /** Sem espaços nas pontas (boa prática do manual); nulo continua nulo. */
    private static String texto(String s) {
        return s == null ? null : s.strip();
    }
}
