package br.com.nfsesaas.emissor.dps;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Entrada da montagem da DPS (leiaute 1.02). Só o que o MVP usa: Prestador optante do
 * Simples Nacional (ME/EPP) emitindo para Tomador PJ, PF ou do exterior.
 * Não há valores de IBS/CBS: a Sefin calcula e grava na NFS-e (docs/pesquisa, seção 7).
 * Valores monetários e percentuais são BigDecimal, nunca double.
 */
public record DpsRequisicao(
        /** Série da DPS: 0 a 49999 é emissão com aplicativo próprio. */
        @NotNull @Min(0) @Max(49999) Integer serie,
        @NotNull @Min(1) @Max(999_999_999_999_999L) Long numero,
        /** Data da prestação do serviço (dCompet). */
        @NotNull LocalDate competencia,
        /** Data e hora da emissão. Sem valor, usa o relógio do emissor; no reprocessamento, repita o valor original. */
        OffsetDateTime emitidaEm,
        @NotNull @Valid Prestador prestador,
        @NotNull @Valid Tomador tomador,
        @NotNull @Valid Servico servico,
        @NotNull @Valid Valores valores,
        /** Classificação de IBS/CBS. Opcional no XSD; o produto sempre envia. */
        @Valid IbsCbs ibsCbs) {

    public record Prestador(
            @NotNull @Pattern(regexp = "[0-9A-Z]{14}", message = "deve ter 14 caracteres [0-9A-Z]") String cnpj,
            /** Código IBGE do município do endereço do CNPJ (cLocEmi). */
            @NotNull @Pattern(regexp = "[0-9]{7}", message = "deve ter 7 dígitos") String municipioEmissor,
            /** Só quando o Prestador tem inscrição no CNC do município emissor. */
            @Size(min = 1, max = 15) String inscricaoMunicipal,
            @Pattern(regexp = "[0-9]{6,20}", message = "deve ter de 6 a 20 dígitos") String telefone,
            @Size(min = 1, max = 80) String email,
            /** 1 = tributos federais e ISSQN pelo Simples (padrão); 2 ou 3 conforme leiaute. */
            @Min(1) @Max(3) Integer regApTribSN) {
    }

    /** Exatamente um entre cnpj, cpf, nif e motivoSemNif. */
    public record Tomador(
            @Pattern(regexp = "[0-9A-Z]{14}", message = "deve ter 14 caracteres [0-9A-Z]") String cnpj,
            @Pattern(regexp = "[0-9]{11}", message = "deve ter 11 dígitos") String cpf,
            @Size(min = 1, max = 40) String nif,
            /** 1 = dispensado do NIF, 2 = não exigência do NIF (0 é rejeitado pela Sefin). */
            @Min(0) @Max(2) Integer motivoSemNif,
            @NotBlank @Size(max = 300) String nome,
            @Valid Endereco endereco,
            @Pattern(regexp = "[0-9]{6,20}", message = "deve ter de 6 a 20 dígitos") String telefone,
            @Size(min = 1, max = 80) String email) {
    }

    /** Informe `nacional` ou `exterior`, nunca os dois. */
    public record Endereco(
            @Valid Nacional nacional,
            @Valid Exterior exterior,
            @NotBlank @Size(max = 255) String logradouro,
            @NotBlank @Size(max = 60) String numero,
            @Size(min = 1, max = 156) String complemento,
            @NotBlank @Size(max = 60) String bairro) {

        public record Nacional(
                @NotNull @Pattern(regexp = "[0-9]{7}", message = "deve ter 7 dígitos") String municipio,
                @NotNull @Pattern(regexp = "[0-9]{8}", message = "deve ter 8 dígitos") String cep) {
        }

        public record Exterior(
                @NotNull @Pattern(regexp = "[A-Z]{2}", message = "deve ser ISO 3166 alfa-2 maiúsculo") String pais,
                @NotBlank @Size(max = 11) String codigoPostal,
                @NotBlank @Size(max = 60) String cidade,
                @NotBlank @Size(max = 60) String estadoProvinciaRegiao) {
        }
    }

    public record Servico(
            /** Município IBGE onde o serviço foi prestado. Exclusivo com paisPrestacao. */
            @Pattern(regexp = "[0-9]{7}", message = "deve ter 7 dígitos") String municipioPrestacao,
            /** País ISO2, só se o serviço foi prestado no exterior. */
            @Pattern(regexp = "[A-Z]{2}", message = "deve ser ISO 3166 alfa-2 maiúsculo") String paisPrestacao,
            /** Código de tributação nacional (cTribNac), 6 dígitos. */
            @NotNull @Pattern(regexp = "[0-9]{6}", message = "deve ter 6 dígitos") String codigoTributacaoNacional,
            @Pattern(regexp = "[0-9]{3}", message = "deve ter 3 dígitos") String codigoTributacaoMunicipal,
            /** NBS, 9 dígitos. Obrigatório com IBS/CBS e na exportação. */
            @Pattern(regexp = "[0-9]{9}", message = "deve ter 9 dígitos") String nbs,
            @NotBlank @Size(max = 2000) String descricao,
            @Valid ComercioExterior comercioExterior) {
    }

    /** Grupo comExt: obrigatório quando o Tomador é do exterior. */
    public record ComercioExterior(
            @NotNull @Pattern(regexp = "[0-5]") String modoPrestacao,
            @NotNull @Pattern(regexp = "[0-69]") String vinculoPrestacao,
            /** Código BACEN da moeda, 3 dígitos (220 = dólar). */
            @NotNull @Pattern(regexp = "[0-9]{3}") String moeda,
            @Pattern(regexp = "[0-9]{1,20}") String numeroFatura,
            BigDecimal valorFatura,
            @NotNull @Pattern(regexp = "0[0-8]") String mecanismoApoioPrestador,
            @NotNull @Pattern(regexp = "[0-9]{2}") String mecanismoApoioTomador,
            @NotNull @Pattern(regexp = "[0-3]") String movimentacaoTemporariaBens,
            @Size(min = 15, max = 15) String numeroDuimp,
            @Size(min = 14, max = 14) String numeroDue,
            @NotNull @Pattern(regexp = "[01]") String enviarMdic,
            @Pattern(regexp = "[0-9]{1,20}") String numeroContratoCambio) {
    }

    public record Valores(
            /** Valor do serviço em reais, até 2 casas decimais. */
            @NotNull BigDecimal valorServico,
            /** 1 = tributável, 3 = exportação de serviço. */
            @NotNull @Min(1) @Max(3) Integer tribIssqn,
            /** País ISO2 do resultado do serviço; só com tribIssqn 3 e serviço prestado no Brasil. */
            @Pattern(regexp = "[A-Z]{2}", message = "deve ser ISO 3166 alfa-2 maiúsculo") String paisResultado,
            /** Percentual aproximado de tributos do Simples (pTotTribSN), de 0 a 99,99. */
            @NotNull BigDecimal percentualTotalTributosSn) {
    }

    public record IbsCbs(
            /** 0 = não é uso ou consumo pessoal, 1 = é. */
            @NotNull @Min(0) @Max(1) Integer indFinal,
            /** Indicador de operação (6 dígitos); obrigatório quando há tributação, proibido sem ela. */
            @Pattern(regexp = "[0-9]{6}", message = "deve ter 6 dígitos") String cIndOp,
            @NotNull @Pattern(regexp = "[0-9]{3}", message = "deve ter 3 dígitos") String cst,
            @NotNull @Pattern(regexp = "[0-9]{6}", message = "deve ter 6 dígitos") String cClassTrib) {
    }
}
