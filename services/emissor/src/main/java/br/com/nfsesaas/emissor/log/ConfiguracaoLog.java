package br.com.nfsesaas.emissor.log;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;

@Configuration
public class ConfiguracaoLog {

    /** Primeiro da cadeia, antes do token: até o 401 devolve o id de correlação. */
    @Bean
    FilterRegistrationBean<CorrelacaoFilter> correlacaoFilter() {
        var registro = new FilterRegistrationBean<>(new CorrelacaoFilter());
        registro.addUrlPatterns("/*");
        registro.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return registro;
    }
}
