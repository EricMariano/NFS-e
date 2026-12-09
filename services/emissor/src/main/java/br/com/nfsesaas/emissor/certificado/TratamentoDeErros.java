package br.com.nfsesaas.emissor.certificado;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import br.com.nfsesaas.emissor.dps.DpsInvalidaException;

/** Respostas de erro fixas: nunca devolvem mensagem de exceção, que poderia citar dado sensível. */
@RestControllerAdvice
public class TratamentoDeErros {

    private static final Logger log = LoggerFactory.getLogger(TratamentoDeErros.class);

    @ExceptionHandler(CertificadoInvalidoException.class)
    ResponseEntity<Map<String, String>> invalido(CertificadoInvalidoException e) {
        return ResponseEntity.unprocessableEntity()
                .body(Map.of("codigo", e.motivo().name(), "mensagem", e.getMessage()));
    }

    @ExceptionHandler(DpsInvalidaException.class)
    ResponseEntity<Map<String, Object>> dpsInvalida(DpsInvalidaException e) {
        return ResponseEntity.unprocessableEntity().body(Map.of("codigo", "DPS_INVALIDA", "erros", e.erros()));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, String>> corpoIlegivel(HttpMessageNotReadableException e) {
        // Sem a mensagem do Jackson, que cita trechos do corpo.
        return ResponseEntity.badRequest().body(Map.of("codigo", "REQUISICAO_INVALIDA"));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> grande(MaxUploadSizeExceededException e) {
        return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE).body(Map.of("codigo", "ARQUIVO_GRANDE_DEMAIS"));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Map<String, String>> inesperado(Exception e) {
        if (e instanceof ErrorResponse er) { // erros do próprio Spring MVC (parte ausente, tipo inválido...)
            return ResponseEntity.status(er.getStatusCode()).body(Map.of("codigo", "REQUISICAO_INVALIDA"));
        }
        // Só a classe: mensagem e causa ficam de fora de propósito.
        log.error("Falha inesperada: {}", e.getClass().getName());
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("codigo", "ERRO_INTERNO"));
    }
}
