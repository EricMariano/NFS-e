package br.com.nfsesaas.emissor.sefin;

import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SefinConfig {

    @Bean
    SefinConfiguracao sefinConfiguracao(
            @Value("${emissor.ambiente}") String ambiente,
            @Value("${emissor.sefin.url:}") String url,
            @Value("${emissor.confirma-producao:}") String confirmaProducao,
            @Value("${emissor.sefin.permite-url-livre:false}") boolean permiteUrlLivre,
            @Value("${emissor.sefin.connect-timeout:10s}") Duration connectTimeout,
            @Value("${emissor.sefin.request-timeout:60s}") Duration requestTimeout,
            @Value("${emissor.sefin.truststore-extra:}") String truststoreExtra,
            @Value("${emissor.sefin.truststore-senha:}") String truststoreSenha,
            @Value("${emissor.sefin.id-dps-formato:auto}") String formatoIdDps) {
        return SefinConfiguracao.criar(ambiente, url, confirmaProducao, permiteUrlLivre, connectTimeout,
                requestTimeout, truststoreExtra, truststoreSenha, formatoIdDps);
    }
}
