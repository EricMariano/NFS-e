package br.com.nfsesaas.emissor.seguranca;

import java.util.Base64;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ConfiguracaoSeguranca {

    /** Chave mestra obrigatória: sem ela o serviço não sobe. Nunca ecoa o valor. */
    @Bean
    CifraAesGcm cifra(@Value("${emissor.chave-mestra:}") String chaveBase64) {
        if (chaveBase64.isBlank()) {
            throw new IllegalStateException("EMISSOR_CHAVE_MESTRA não definida.");
        }
        byte[] chave;
        try {
            chave = Base64.getDecoder().decode(chaveBase64.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("EMISSOR_CHAVE_MESTRA não é Base64 válido.");
        }
        if (chave.length != 32) {
            throw new IllegalStateException("EMISSOR_CHAVE_MESTRA deve ter 32 bytes (Base64 de 32 bytes).");
        }
        return new CifraAesGcm(chave);
    }

    @Bean
    FilterRegistrationBean<TokenFilter> tokenFilter(@Value("${emissor.token:}") String token) {
        if (token.isBlank()) {
            throw new IllegalStateException("EMISSOR_TOKEN não definido.");
        }
        var registro = new FilterRegistrationBean<>(new TokenFilter(token));
        registro.addUrlPatterns("/certificados", "/certificados/*", "/dps", "/dps/*", "/emissoes", "/emissoes/*");
        return registro;
    }
}
