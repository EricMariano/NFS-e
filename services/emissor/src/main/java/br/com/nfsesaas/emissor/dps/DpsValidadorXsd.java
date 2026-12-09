package br.com.nfsesaas.emissor.dps;

import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;

import javax.xml.XMLConstants;
import javax.xml.transform.stream.StreamSource;
import javax.xml.validation.Schema;
import javax.xml.validation.SchemaFactory;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.xml.sax.ErrorHandler;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;

import br.com.nfsesaas.emissor.dps.DpsInvalidaException.Erro;

/** Valida o XML da DPS contra o XSD 1.02 oficial (classpath: xsd/1.02/DPS_v1.02.xsd). */
@Component
public class DpsValidadorXsd {

    private static final String XSD = "xsd/1.02/DPS_v1.02.xsd";

    private final Schema schema;

    public DpsValidadorXsd() {
        try {
            var fabrica = SchemaFactory.newInstance(XMLConstants.W3C_XML_SCHEMA_NS_URI);
            fabrica.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            // Só os XSDs do próprio pacote, nada de rede: file nos testes, jar e nested
            // no jar executável do Spring Boot (jar:nested:/app/app.jar/!BOOT-INF/...).
            fabrica.setProperty(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "file,jar,nested");
            // O systemId permite resolver include/import relativos na mesma pasta do classpath.
            var recurso = new ClassPathResource(XSD);
            this.schema = fabrica.newSchema(new StreamSource(recurso.getURL().toExternalForm()));
        } catch (SAXException | IOException e) {
            throw new IllegalStateException("Não foi possível carregar o XSD da DPS.", e);
        }
    }

    /** Lança DpsInvalidaException com as violações do XSD, se houver. */
    public void validar(String xml) {
        List<Erro> erros = new ArrayList<>();
        try {
            var validador = schema.newValidator();
            validador.setProperty(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            validador.setProperty(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            validador.setErrorHandler(new ErrorHandler() {
                @Override
                public void warning(SAXParseException e) {
                }

                @Override
                public void error(SAXParseException e) {
                    erros.add(new Erro("xsd", e.getMessage()));
                }

                @Override
                public void fatalError(SAXParseException e) {
                    erros.add(new Erro("xsd", e.getMessage()));
                }
            });
            validador.validate(new StreamSource(new StringReader(xml)));
        } catch (SAXParseException e) {
            if (erros.isEmpty()) {
                erros.add(new Erro("xsd", e.getMessage()));
            }
        } catch (SAXException | IOException e) {
            throw new IllegalStateException("Falha ao validar a DPS pelo XSD.", e);
        }
        if (!erros.isEmpty()) {
            throw new DpsInvalidaException(erros);
        }
    }
}
