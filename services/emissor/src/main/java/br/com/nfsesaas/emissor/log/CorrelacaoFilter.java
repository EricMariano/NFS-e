package br.com.nfsesaas.emissor.log;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Id de correlação da requisição: lê {@code X-Correlation-Id} (só {@code [A-Za-z0-9-]{1,64}}, senão gera
 * um UUID), põe no MDC, devolve no header da resposta e limpa o MDC ao fim. Não é repassado à Sefin
 * (sistema externo): só aparece nos nossos logs. Registra uma linha por requisição, sem query, corpo nem headers.
 */
public class CorrelacaoFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Correlation-Id";
    public static final String MDC_CHAVE = "correlationId";

    private static final Pattern VALIDO = Pattern.compile("[A-Za-z0-9-]{1,64}");
    private static final Logger log = LoggerFactory.getLogger(CorrelacaoFilter.class);

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String recebido = req.getHeader(HEADER);
        String id = recebido != null && VALIDO.matcher(recebido).matches() ? recebido : UUID.randomUUID().toString();
        MDC.put(MDC_CHAVE, id);
        res.setHeader(HEADER, id);
        long inicio = System.nanoTime();
        try {
            chain.doFilter(req, res);
        } finally {
            log.info("Requisição {} {} status={} duracaoMs={}", req.getMethod(), req.getRequestURI(), res.getStatus(),
                    (System.nanoTime() - inicio) / 1_000_000);
            MDC.remove(MDC_CHAVE);
            MDC.remove("idDps");
        }
    }
}
