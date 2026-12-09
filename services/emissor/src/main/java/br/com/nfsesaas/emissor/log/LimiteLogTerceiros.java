package br.com.nfsesaas.emissor.log;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.turbo.TurboFilter;
import ch.qos.logback.core.spi.FilterReply;

import org.slf4j.Marker;

/**
 * Corta abaixo de INFO tudo que não é código do emissor, qualquer que seja o nível configurado
 * (por exemplo {@code LOGGING_LEVEL_ORG_SPRINGFRAMEWORK_WEB=TRACE}). Spring MVC, JDBC, AWS SDK e XMLDSig
 * em DEBUG/TRACE registram corpos, parâmetros SQL e XML assinado, e isso inclui senha, PKCS#12 e documentos.
 */
public class LimiteLogTerceiros extends TurboFilter {

    private static final String PREFIXO_PROPRIO = "br.com.nfsesaas.emissor";

    @Override
    public FilterReply decide(Marker marker, Logger logger, Level nivel, String formato, Object[] params, Throwable t) {
        if (nivel != null && nivel.isGreaterOrEqual(Level.INFO)) {
            return FilterReply.NEUTRAL;
        }
        return logger.getName().startsWith(PREFIXO_PROPRIO) ? FilterReply.NEUTRAL : FilterReply.DENY;
    }
}
