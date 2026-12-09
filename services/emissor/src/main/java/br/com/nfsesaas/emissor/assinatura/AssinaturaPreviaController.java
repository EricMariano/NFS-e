package br.com.nfsesaas.emissor.assinatura;

import java.util.UUID;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import br.com.nfsesaas.emissor.certificado.CertificadoService;
import br.com.nfsesaas.emissor.dps.DpsMontador;
import br.com.nfsesaas.emissor.dps.DpsRequisicao;
import br.com.nfsesaas.emissor.dps.DpsValidadorXsd;

/**
 * Depuração: monta, assina e valida a DPS sem transmitir. Só existe na produção restrita;
 * com {@code emissor.ambiente=producao} a rota nem é registrada.
 */
@RestController
@ConditionalOnProperty(name = "emissor.ambiente", havingValue = "producao-restrita", matchIfMissing = true)
public class AssinaturaPreviaController {

    public record Pedido(UUID certificadoId, DpsRequisicao dps) {
    }

    public record Resposta(String idDps, String algoritmo, String xml) {
    }

    private final DpsMontador montador;
    private final AssinadorDps assinador;
    private final DpsValidadorXsd xsd;
    private final CertificadoService certificados;

    public AssinaturaPreviaController(DpsMontador montador, AssinadorDps assinador, DpsValidadorXsd xsd,
            CertificadoService certificados) {
        this.montador = montador;
        this.assinador = assinador;
        this.xsd = xsd;
        this.certificados = certificados;
    }

    @PostMapping("/dps/assinar-previa")
    public Resposta assinarPrevia(@RequestBody Pedido pedido) {
        if (pedido == null || pedido.certificadoId() == null || pedido.dps() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var certificado = certificados.abrir(pedido.certificadoId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var montada = montador.montar(pedido.dps());
        String assinado = assinador.assinar(montada.xml(), certificado);
        xsd.validar(assinado); // a assinatura não pode ter quebrado o leiaute
        return new Resposta(montada.idDps(), assinador.algoritmo().name(), assinado);
    }
}
