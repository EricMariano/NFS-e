package br.com.nfsesaas.emissor.certificado;

import java.io.IOException;
import java.util.Arrays;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;

import br.com.nfsesaas.emissor.certificado.CertificadoRepository.Metadados;

@RestController
public class CertificadoController {

    private final CertificadoService servico;

    public CertificadoController(CertificadoService servico) {
        this.servico = servico;
    }

    @PostMapping("/certificados")
    public ResponseEntity<Metadados> cadastrar(MultipartHttpServletRequest req) throws IOException {
        // A senha é lida da requisição, não como argumento do método: o Spring registra os
        // argumentos dos handlers em TRACE, o que vazaria a senha.
        MultipartFile arquivo = req.getFile("arquivo");
        String senha = req.getParameter("senha");
        String cnpj = req.getParameter("cnpj");
        if (arquivo == null || senha == null || cnpj == null) {
            throw new CertificadoInvalidoException(CertificadoInvalidoException.Motivo.ARQUIVO_OU_SENHA_INVALIDO);
        }
        char[] chars = senha.toCharArray();
        try {
            return ResponseEntity.status(HttpStatus.CREATED)
                    .body(servico.cadastrar(arquivo.getBytes(), chars, cnpj));
        } finally {
            Arrays.fill(chars, '\0');
        }
    }

    @GetMapping("/certificados/{id}")
    public ResponseEntity<Metadados> obter(@PathVariable UUID id) {
        return servico.metadados(id).map(ResponseEntity::ok).orElse(ResponseEntity.notFound().build());
    }

    /** 204 quando apagou ou zerou o material; 404 se o id não existe. */
    @DeleteMapping("/certificados/{id}")
    public ResponseEntity<Void> remover(@PathVariable UUID id) {
        return servico.remover(id) == CertificadoRepository.Remocao.NAO_ENCONTRADO
                ? ResponseEntity.notFound().build()
                : ResponseEntity.noContent().build();
    }
}
