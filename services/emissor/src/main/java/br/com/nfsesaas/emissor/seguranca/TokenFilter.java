package br.com.nfsesaas.emissor.seguranca;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.web.filter.OncePerRequestFilter;

/** Exige o token compartilhado com a API no header X-Emissor-Token. */
public class TokenFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Emissor-Token";

    private final byte[] esperado;

    public TokenFilter(String token) {
        this.esperado = token.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String recebido = req.getHeader(HEADER);
        // Comparação em tempo constante.
        if (recebido == null || !MessageDigest.isEqual(esperado, recebido.getBytes(StandardCharsets.UTF_8))) {
            res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            res.setContentType("application/json");
            res.getWriter().write("{\"codigo\":\"NAO_AUTORIZADO\"}");
            return;
        }
        chain.doFilter(req, res);
    }
}
