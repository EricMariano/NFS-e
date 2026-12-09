package br.com.nfsesaas.emissor.dps;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Depuração: monta a DPS sem assinar e sem transmitir. Protegido pelo token do emissor. */
@RestController
public class DpsController {

    private final DpsMontador montador;

    public DpsController(DpsMontador montador) {
        this.montador = montador;
    }

    @PostMapping("/dps/previa")
    public DpsMontada previa(@RequestBody DpsRequisicao requisicao) {
        return montador.montar(requisicao);
    }
}
