package br.com.nfsesaas.emissor.sefin;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import br.com.nfsesaas.emissor.certificado.CertificadoService;
import br.com.nfsesaas.emissor.certificado.CertificadoService.Aberto;
import br.com.nfsesaas.emissor.sefin.SefinConfiguracao.FormatoIdDps;
import tools.jackson.databind.JsonNode;

/**
 * Cliente da Sefin Nacional (ADR 0002). Cada chamada abre um HttpClient próprio, com mTLS feito
 * com o certificado A1 do Prestador, aberto em memória só durante a chamada. Nunca registra corpo
 * de requisição, certificado ou senha.
 */
@Component
public class SefinCliente {

    private static final Logger log = LoggerFactory.getLogger(SefinCliente.class);
    private static final Pattern CHAVE = Pattern.compile("[0-9A-Z]{50}");
    private static final Pattern ID_DPS = Pattern.compile("(DPS)?([0-9A-Z]{42})");

    private final SefinConfiguracao cfg;
    private final Function<UUID, Optional<Aberto>> certificados;
    private final KeyStore truststore;

    @Autowired
    public SefinCliente(SefinConfiguracao cfg, CertificadoService certificados) {
        this(cfg, certificados::abrir);
    }

    public SefinCliente(SefinConfiguracao cfg, Function<UUID, Optional<Aberto>> certificados) {
        this.cfg = cfg;
        this.certificados = certificados;
        this.truststore = MtlsContexto.truststore(cfg);
        log.info("Cliente da Sefin: ambiente={} url={}", cfg.ambiente(), cfg.baseUrl());
    }

    /**
     * POST /nfse. Devolve {@link ResultadoSefin.NfseObtida}, {@link ResultadoSefin.Rejeicao} ou
     * {@link ResultadoSefin.FalhaTransitoria}. Em falha transitória a DPS pode ter sido gerada:
     * consulte por Id antes de reenviar.
     */
    public ResultadoSefin enviarDps(UUID certificadoId, String dpsXmlAssinado) {
        confirmarTrava();
        String corpo = "{\"dpsXmlGZipB64\":\"" + RespostaSefin.compactar(dpsXmlAssinado) + "\"}";
        var req = base("/nfse").header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(corpo, StandardCharsets.UTF_8));
        var r = executar(certificadoId, req);
        if (r instanceof Resposta resp) {
            return interpretaNfse(resp, true);
        }
        return (ResultadoSefin) r;
    }

    /** GET /nfse/{chave}. Devolve NfseObtida, NaoEncontrado, Rejeicao ou FalhaTransitoria. */
    public ResultadoSefin consultarNfse(UUID certificadoId, String chaveAcesso) {
        confirmarTrava();
        if (chaveAcesso == null || !CHAVE.matcher(chaveAcesso).matches()) {
            throw new IllegalArgumentException("Chave de acesso inválida.");
        }
        var r = executar(certificadoId, base("/nfse/" + chaveAcesso).GET());
        return r instanceof Resposta resp ? interpretaNfse(resp, false) : (ResultadoSefin) r;
    }

    /**
     * GET /dps/{id}: chave de acesso da NFS-e gerada a partir da DPS. Devolve ChaveEncontrada,
     * NaoEncontrado, Rejeicao (ex.: certificado que não é ator da nota) ou FalhaTransitoria.
     */
    public ResultadoSefin consultarPorIdDps(UUID certificadoId, String idDps) {
        return consultaDps(certificadoId, idDps, "GET");
    }

    /** HEAD /dps/{id}: devolve DpsExiste, NaoEncontrado, Rejeicao ou FalhaTransitoria. */
    public ResultadoSefin existeDps(UUID certificadoId, String idDps) {
        return consultaDps(certificadoId, idDps, "HEAD");
    }

    private ResultadoSefin consultaDps(UUID certificadoId, String idDps, String metodo) {
        confirmarTrava();
        var m = idDps == null ? null : ID_DPS.matcher(idDps);
        if (m == null || !m.matches()) {
            throw new IllegalArgumentException("Id da DPS inválido.");
        }
        String digitos = m.group(2);
        List<String> tentativas = switch (cfg.formatoIdDps()) {
            case SEM_PREFIXO -> List.of(digitos);
            case COM_PREFIXO -> List.of("DPS" + digitos);
            case AUTO -> List.of(digitos, "DPS" + digitos);
        };
        ResultadoSefin ultimo = new ResultadoSefin.NaoEncontrado();
        for (String id : tentativas) {
            var req = base("/dps/" + id);
            req = "HEAD".equals(metodo) ? req.method("HEAD", HttpRequest.BodyPublishers.noBody()) : req.GET();
            var r = executar(certificadoId, req);
            ultimo = r instanceof Resposta resp ? interpretaDps(resp, "HEAD".equals(metodo)) : (ResultadoSefin) r;
            if (!(ultimo instanceof ResultadoSefin.NaoEncontrado)) {
                return ultimo;
            }
        }
        return ultimo;
    }

    // --- internos ---

    private record Resposta(int status, String corpo) {
    }

    private void confirmarTrava() {
        // Defesa em profundidade: o construtor da configuração já recusa produção sem confirmação.
        if ("producao".equals(cfg.ambiente()) && !cfg.producaoConfirmada()) {
            throw new IllegalStateException("Produção sem EMISSOR_CONFIRMA_PRODUCAO=sim.");
        }
    }

    private HttpRequest.Builder base(String caminho) {
        return HttpRequest.newBuilder(URI.create(cfg.baseUrl() + caminho)).timeout(cfg.requestTimeout())
                .header("Accept", "application/json").header("User-Agent", "nfse-emissor");
    }

    /** Devolve {@link Resposta} ou uma FalhaTransitoria. */
    private Object executar(UUID certificadoId, HttpRequest.Builder req) {
        Aberto cert = certificados.apply(certificadoId).orElseThrow(CertificadoNaoEncontradoException::new);
        var ssl = MtlsContexto.criar(cert, truststore);
        try (var http = HttpClient.newBuilder().sslContext(ssl).connectTimeout(cfg.connectTimeout())
                .followRedirects(HttpClient.Redirect.NEVER).build()) {
            var pronto = req.build();
            var resp = http.send(pronto, HttpResponse.BodyHandlers.ofByteArray());
            // Só método, caminho e status: nunca corpo, headers nem certificado. O correlationId vem do MDC.
            log.info("Sefin {} {} status={}", pronto.method(), pronto.uri().getPath(), resp.statusCode());
            return new Resposta(resp.statusCode(), new String(resp.body(), StandardCharsets.UTF_8));
        } catch (HttpTimeoutException e) {
            return new ResultadoSefin.FalhaTransitoria("Tempo esgotado na chamada à Sefin.", null);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new ResultadoSefin.FalhaTransitoria("Chamada à Sefin interrompida.", null);
        } catch (IOException e) {
            // Só a classe: mensagens do JDK podem citar detalhes do certificado.
            return new ResultadoSefin.FalhaTransitoria("Falha de rede ou TLS: " + e.getClass().getSimpleName(), null);
        }
    }

    private ResultadoSefin interpretaNfse(Resposta r, boolean envio) {
        int s = r.status();
        if (s >= 200 && s < 300) {
            return nfseDeSucesso(r);
        }
        return erroHttp(r, envio);
    }

    private ResultadoSefin interpretaDps(Resposta r, boolean head) {
        int s = r.status();
        if (s >= 200 && s < 300) {
            if (head) {
                return new ResultadoSefin.DpsExiste();
            }
            JsonNode no = RespostaSefin.json(r.corpo());
            var chave = RespostaSefin.texto(no, "chaveAcesso", "chave", "chNFSe");
            if (chave.isEmpty() && no != null && no.isString()) {
                chave = Optional.of(no.asString());
            }
            return chave.<ResultadoSefin>map(c -> new ResultadoSefin.ChaveEncontrada(c, RespostaSefin.corpoBruto(r.corpo())))
                    .orElseGet(() -> new ResultadoSefin.FalhaTransitoria("Resposta sem chave de acesso.", s));
        }
        return erroHttp(r, false);
    }

    private ResultadoSefin nfseDeSucesso(Resposta r) {
        JsonNode no = RespostaSefin.json(r.corpo());
        var b64 = RespostaSefin.texto(no, "nfseXmlGZipB64", "nfseXml", "xmlNfse");
        if (b64.isEmpty()) {
            return new ResultadoSefin.FalhaTransitoria("Resposta de sucesso sem o XML da NFS-e.", r.status());
        }
        String xml;
        try {
            xml = RespostaSefin.descompactar(b64.get());
        } catch (IllegalArgumentException e) {
            return new ResultadoSefin.FalhaTransitoria("XML da NFS-e ilegível na resposta.", r.status());
        }
        var dados = RespostaSefin.lerXml(xml);
        String chave = RespostaSefin.texto(no, "chaveAcesso", "chave").orElse(dados.chave());
        if (chave == null) {
            return new ResultadoSefin.FalhaTransitoria("Resposta de sucesso sem chave de acesso.", r.status());
        }
        String numero = dados.numero() != null ? dados.numero() : RespostaSefin.texto(no, "numero", "nNFSe").orElse(null);
        return new ResultadoSefin.NfseObtida(chave, xml, numero, dados.dataEmissao(), RespostaSefin.corpoBruto(r.corpo()));
    }

    private ResultadoSefin erroHttp(Resposta r, boolean envio) {
        int s = r.status();
        if (s == 404 && !envio) {
            return new ResultadoSefin.NaoEncontrado();
        }
        if (s >= 500 || s == 408 || s == 429) {
            return new ResultadoSefin.FalhaTransitoria("A Sefin respondeu HTTP " + s + ".", s);
        }
        if (s >= 300 && s < 400) {
            return new ResultadoSefin.FalhaTransitoria("A Sefin respondeu redirecionamento HTTP " + s + ".", s);
        }
        var erros = RespostaSefin.erros(RespostaSefin.json(r.corpo()));
        return new ResultadoSefin.Rejeicao(s, erros, RespostaSefin.corpoBruto(r.corpo()));
    }
}
