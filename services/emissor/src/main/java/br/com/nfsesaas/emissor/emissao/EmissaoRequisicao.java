package br.com.nfsesaas.emissor.emissao;

import java.util.UUID;

import br.com.nfsesaas.emissor.dps.DpsRequisicao;

/** Corpo de POST /emissoes: certificado do Prestador e a DPS (mesmo DTO de /dps/previa). */
public record EmissaoRequisicao(UUID certificadoId, DpsRequisicao dps) {
}
