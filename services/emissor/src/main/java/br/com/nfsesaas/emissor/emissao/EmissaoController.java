package br.com.nfsesaas.emissor.emissao;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Emissão idempotente (token do emissor). Não há rota para apagar (ADR 0006). */
@RestController
public class EmissaoController {

    private final EmissaoService servico;

    public EmissaoController(EmissaoService servico) {
        this.servico = servico;
    }

    /** 200 emitida (nova ou já gravada), 422 rejeitada pela Sefin, 409 número já usado por outra nota (DPS_NUMERO_JA_USADO), 502 falha transitória (retentar). */
    @PostMapping("/emissoes")
    public ResponseEntity<EmissaoResposta> emitir(@RequestBody EmissaoRequisicao requisicao) {
        Emissao e = servico.emitir(requisicao);
        HttpStatus status = switch (e.status()) {
            case EMITIDA -> HttpStatus.OK;
            case REJEITADA -> HttpStatus.UNPROCESSABLE_ENTITY;
            case CONFLITO_NUMERACAO -> HttpStatus.CONFLICT;
            default -> HttpStatus.BAD_GATEWAY;
        };
        return ResponseEntity.status(status).body(EmissaoResposta.de(e));
    }

    @GetMapping("/emissoes/{idDps}")
    public EmissaoResposta obter(@PathVariable String idDps) {
        return EmissaoResposta.de(servico.consultar(idDps));
    }

    @GetMapping(value = "/emissoes/{idDps}/xml", produces = MediaType.APPLICATION_XML_VALUE)
    public ResponseEntity<byte[]> xml(@PathVariable String idDps) {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_XML).body(servico.xml(idDps));
    }
}
