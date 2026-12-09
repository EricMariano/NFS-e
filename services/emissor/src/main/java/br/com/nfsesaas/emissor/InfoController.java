package br.com.nfsesaas.emissor;

import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Esqueleto do emissor. Próximos passos (ADR 0003): montar a DPS, assinar com
 * XMLDSig (Apache Santuario / javax.xml.crypto), transmitir com mTLS para a
 * produção restrita e gravar o XML no bucket com Object Lock (ADR 0006).
 */
@RestController
public class InfoController {

    private final String ambiente;

    public InfoController(@Value("${emissor.ambiente}") String ambiente) {
        this.ambiente = ambiente;
    }

    @GetMapping("/info")
    public Map<String, String> info() {
        return Map.of("servico", "emissor", "ambiente", ambiente);
    }
}
