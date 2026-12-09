package br.com.nfsesaas.emissor.emissao;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import br.com.nfsesaas.emissor.assinatura.AssinadorDps;
import br.com.nfsesaas.emissor.certificado.CertificadoService;
import br.com.nfsesaas.emissor.dps.DpsInvalidaException;
import br.com.nfsesaas.emissor.dps.DpsInvalidaException.Erro;
import br.com.nfsesaas.emissor.dps.DpsMontada;
import br.com.nfsesaas.emissor.dps.DpsMontador;
import br.com.nfsesaas.emissor.dps.DpsRequisicao;
import br.com.nfsesaas.emissor.emissao.ArmazenamentoXml.ArmazenamentoException;
import br.com.nfsesaas.emissor.sefin.CertificadoNaoEncontradoException;
import br.com.nfsesaas.emissor.sefin.ErroSefin;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin.ChaveEncontrada;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin.FalhaTransitoria;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin.NaoEncontrado;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin.NfseObtida;
import br.com.nfsesaas.emissor.sefin.ResultadoSefin.Rejeicao;
import br.com.nfsesaas.emissor.sefin.SefinCliente;
import tools.jackson.databind.json.JsonMapper;

/**
 * Emissão idempotente pelo Id da DPS (ADR 0003, 0006). A linha em {@code emissoes} é reivindicada
 * numa transação curta (insert-on-conflict + SELECT FOR UPDATE) que a marca ENVIANDO; o envio à
 * Sefin acontece fora da transação, e chamadas concorrentes com o mesmo Id esperam o resultado da
 * primeira em vez de enviar de novo. Se a tentativa anterior morreu sem resultado, a Sefin é
 * consultada pelo Id antes de reenviar (e E0014 no envio também leva à consulta).
 * Ordem de gravação: objeto no bucket primeiro, status EMITIDA depois; uma linha EMITIDA sempre
 * tem o objeto (e o banco recusa EMITIDA sem chave de objeto).
 */
@Service
public class EmissaoService {

    private static final Logger log = LoggerFactory.getLogger(EmissaoService.class);
    private static final ZoneId FUSO = ZoneId.of("America/Sao_Paulo");
    private static final Pattern ID_DPS = Pattern.compile("DPS[0-9A-Z]{42}");
    private static final Pattern CHAVE = Pattern.compile("[0-9A-Z]{50}");
    private static final long ESPERA_MS = 100;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private enum Decisao {
        RESPONDER, ESPERAR, ENVIAR
    }

    private record Reivindicacao(Decisao decisao, Emissao emissao, boolean tentativaAnterior) {
    }

    private final DpsMontador montador;
    private final AssinadorDps assinador;
    private final CertificadoService certificados;
    private final SefinCliente sefin;
    private final EmissaoRepository repo;
    private final ArmazenamentoXml armazenamento;
    private final Clock relogio;
    private final TransactionTemplate tx;
    private final Duration lease;

    public EmissaoService(DpsMontador montador, AssinadorDps assinador, CertificadoService certificados,
            SefinCliente sefin, EmissaoRepository repo, ArmazenamentoXml armazenamento, Clock relogio,
            PlatformTransactionManager tm, @Value("${emissor.emissao.lease:90s}") Duration lease) {
        this.montador = montador;
        this.assinador = assinador;
        this.certificados = certificados;
        this.sefin = sefin;
        this.repo = repo;
        this.armazenamento = armazenamento;
        this.relogio = relogio;
        this.tx = new TransactionTemplate(tm);
        this.lease = lease;
    }

    public Emissao emitir(EmissaoRequisicao req) {
        if (req == null || req.certificadoId() == null) {
            throw new DpsInvalidaException(List.of(new Erro("certificadoId", "O certificado é obrigatório.")));
        }
        DpsRequisicao dps = req.dps();
        if (dps == null) {
            throw new DpsInvalidaException(List.of(new Erro("dps", "A DPS é obrigatória.")));
        }
        UUID certId = req.certificadoId();
        OffsetDateTime dhNovo = (dps.emitidaEm() != null ? dps.emitidaEm() : OffsetDateTime.now(relogio))
                .toInstant().atZone(FUSO).toOffsetDateTime().truncatedTo(ChronoUnit.SECONDS);
        // Valida a entrada (422) antes de tocar no banco.
        var montada = montador.montar(comEmissao(dps, dhNovo));
        String idDps = montada.idDps();
        // idDps no MDC: sai em todo log da emissão (junto do correlationId).
        try (var ignorado = MDC.putCloseable("idDps", idDps)) {
            return emitirComId(certId, dps, dhNovo, montada, idDps);
        }
    }

    private Emissao emitirComId(UUID certId, DpsRequisicao dps, OffsetDateTime dhNovo, DpsMontada montada,
            String idDps) {
        var meta = certificados.metadados(certId).orElseThrow(CertificadoNaoEncontradoException::new);
        if (!meta.cnpj().equals(dps.prestador().cnpj())) {
            throw new DpsInvalidaException(List.of(new Erro("prestador.cnpj", "Diferente do CNPJ do certificado.")));
        }
        String hash = hashDe(certId, dps);

        boolean esperou = false;
        Reivindicacao r;
        while ((r = reivindicar(idDps, certId, dps, dhNovo, hash, esperou)).decisao() == Decisao.ESPERAR) {
            esperou = true;
            dormir();
        }
        if (r.decisao() == Decisao.RESPONDER) {
            return r.emissao();
        }

        OffsetDateTime dh = r.emissao().dhEmi();
        try {
            String xml = dh.toInstant().equals(dhNovo.toInstant()) ? montada.xml()
                    : montador.montar(comEmissao(dps, dh)).xml();
            var aberto = certificados.abrir(certId).orElseThrow(CertificadoNaoEncontradoException::new);
            String assinado = assinador.assinar(xml, aberto);
            return transmitir(r.emissao(), certId, assinado, r.tentativaAnterior(), dps);
        } catch (RuntimeException e) {
            // Falha inesperada (assinatura, certificado, banco): não deixa a linha presa em ENVIANDO.
            log.error("Falha na emissão idDps={}: {}", idDps, e.getClass().getSimpleName());
            try {
                repo.marcarFalhaTransitoria(idDps, null, "ERRO_INTERNO");
            } catch (RuntimeException ignorado) {
                // o prazo (lease) libera a linha
            }
            throw e;
        }
    }

    public Emissao consultar(String idDps) {
        try (var ignorado = MDC.putCloseable("idDps", validarId(idDps))) {
            return buscar(idDps);
        }
    }

    private Emissao buscar(String idDps) {
        return repo.buscar(idDps).orElseThrow(() -> new EmissaoException(HttpStatus.NOT_FOUND, "EMISSAO_NAO_ENCONTRADA"));
    }

    /** Lê o XML do bucket e confere o SHA-256 gravado no banco. */
    public byte[] xml(String idDps) {
        try (var ignorado = MDC.putCloseable("idDps", validarId(idDps))) {
            return lerXml(idDps);
        }
    }

    private byte[] lerXml(String idDps) {
        Emissao e = buscar(idDps);
        if (e.status() != StatusEmissao.EMITIDA) {
            throw new EmissaoException(HttpStatus.NOT_FOUND, "XML_INDISPONIVEL");
        }
        byte[] bytes;
        try {
            bytes = armazenamento.ler(e.chaveObjeto());
        } catch (ArmazenamentoException ex) {
            log.error("XML não lido idDps={} codigo={}", e.idDps(), ex.codigo());
            throw new EmissaoException(HttpStatus.BAD_GATEWAY, "ARMAZENAMENTO_INDISPONIVEL");
        }
        if (!Sha256.hex(bytes).equals(e.sha256())) {
            // Sem conteúdo no log: só a identificação.
            log.error("ALERTA XML_HASH_DIVERGENTE idDps={} chaveObjeto={}", e.idDps(), e.chaveObjeto());
            throw new EmissaoException(HttpStatus.INTERNAL_SERVER_ERROR, "XML_HASH_DIVERGENTE");
        }
        return bytes;
    }

    // ---- reivindicação da linha ----

    private Reivindicacao reivindicar(String idDps, UUID certId, DpsRequisicao dps, OffsetDateTime dhNovo,
            String hash, boolean esperou) {
        return tx.execute(st -> {
            repo.criarSeAusente(idDps, certId, dps.prestador().cnpj(), hash, dhNovo);
            Emissao e = repo.buscarComTrava(idDps, lease).orElseThrow();
            boolean mesmoConteudo = e.hashRequisicao().equals(hash) && e.certificadoId().equals(certId)
                    && (dps.emitidaEm() == null || dps.emitidaEm().toInstant().truncatedTo(ChronoUnit.SECONDS)
                            .equals(e.dhEmi().toInstant()));
            if (!mesmoConteudo) {
                throw new EmissaoException(HttpStatus.CONFLICT, "DPS_CONTEUDO_DIVERGENTE");
            }
            switch (e.status()) {
                case EMITIDA, CONFLITO_NUMERACAO:
                    return new Reivindicacao(Decisao.RESPONDER, e, false);
                case ENVIANDO:
                    if (e.emAndamento()) {
                        return new Reivindicacao(Decisao.ESPERAR, e, false);
                    }
                    break;
                case REJEITADA, FALHA_TRANSITORIA:
                    // Quem esperou devolve o resultado da primeira chamada em vez de reenviar.
                    if (esperou) {
                        return new Reivindicacao(Decisao.RESPONDER, e, false);
                    }
                    break;
                default:
                    break;
            }
            boolean anterior = e.status() == StatusEmissao.ENVIANDO || e.status() == StatusEmissao.FALHA_TRANSITORIA;
            repo.marcarEnviando(idDps);
            return new Reivindicacao(Decisao.ENVIAR, e, anterior);
        });
    }

    private static void dormir() {
        try {
            Thread.sleep(ESPERA_MS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new EmissaoException(HttpStatus.SERVICE_UNAVAILABLE, "EMISSAO_INTERROMPIDA");
        }
    }

    // ---- transmissão ----

    private Emissao transmitir(Emissao e, UUID certId, String assinado, boolean tentativaAnterior,
            DpsRequisicao dps) {
        String idDps = e.idDps();
        if (tentativaAnterior) {
            // Pode ter havido envio sem resposta: consulta antes de reenviar.
            ResultadoSefin c = consultarExistente(certId, idDps);
            if (c instanceof NfseObtida n) {
                return finalizar(e, n, dps);
            }
            if (c instanceof FalhaTransitoria f) {
                return falha(idDps, null, f.motivo());
            }
            // NaoEncontrado (ou recusa da consulta): a DPS não foi gerada; segue para o envio.
        }
        ResultadoSefin r = sefin.enviarDps(certId, assinado);
        if (r instanceof NfseObtida n) {
            return finalizar(e, n, null); // resposta direta do nosso POST: não precisa conferir
        }
        if (r instanceof Rejeicao rej) {
            if (rej.duplicada()) {
                ResultadoSefin c = consultarExistente(certId, idDps);
                if (c instanceof NfseObtida n) {
                    return finalizar(e, n, dps);
                }
                return falha(idDps, rej.erros(), "E0014_SEM_CONSULTA");
            }
            if (rej.possivelmenteTransitoria()) {
                return falha(idDps, rej.erros(), "SEFIN_ERRO_TRANSITORIO_HTTP_" + rej.status());
            }
            repo.marcarRejeitada(idDps, json(rej.erros()), "SEFIN_REJEITOU_HTTP_" + rej.status());
            return repo.buscar(idDps).orElseThrow();
        }
        if (r instanceof FalhaTransitoria f) {
            return falha(idDps, null, f.motivo());
        }
        return falha(idDps, null, "RESPOSTA_INESPERADA");
    }

    /** NfseObtida se a Sefin já gerou a nota; NaoEncontrado se não; FalhaTransitoria se a consulta falhou. */
    private ResultadoSefin consultarExistente(UUID certId, String idDps) {
        ResultadoSefin r = sefin.consultarPorIdDps(certId, idDps);
        if (r instanceof ChaveEncontrada c) {
            ResultadoSefin n = sefin.consultarNfse(certId, c.chaveAcesso());
            return n instanceof NfseObtida ? n : new FalhaTransitoria("NFS-e não obtida pela chave de acesso.", null);
        }
        return r instanceof NaoEncontrado || r instanceof FalhaTransitoria ? r : new NaoEncontrado();
    }

    /**
     * Objeto primeiro, linha depois. Com {@code conferir} (nota achada pelo Id, não vinda do nosso
     * POST), a NFS-e é comparada com a DPS; divergência vira CONFLITO_NUMERACAO, sem tocar no bucket.
     */
    private Emissao finalizar(Emissao e, NfseObtida n, DpsRequisicao conferir) {
        String idDps = e.idDps();
        if (conferir != null) {
            List<String> campos = ConferenciaNfse.divergencias(n.nfseXml(), idDps, conferir);
            if (!campos.isEmpty()) {
                log.warn("CONFLITO_NUMERACAO idDps={} campos={}", idDps, campos);
                repo.marcarConflitoNumeracao(idDps, String.join(",", campos));
                return repo.buscar(idDps).orElseThrow();
            }
        }
        if (n.chaveAcesso() == null || !CHAVE.matcher(n.chaveAcesso()).matches()) {
            return falha(idDps, null, "CHAVE_DE_ACESSO_INVALIDA");
        }
        byte[] bytes = n.nfseXml().getBytes(StandardCharsets.UTF_8);
        String sha = Sha256.hex(bytes);
        String chaveObjeto = chaveObjeto(e.cnpjPrestador(), n.chaveAcesso(), e.dhEmi());
        try {
            armazenamento.gravar(chaveObjeto, bytes, sha);
        } catch (RuntimeException ex) {
            String codigo = ex instanceof ArmazenamentoException a ? a.codigo() : "S3_FALHOU";
            return falha(idDps, null, "ARMAZENAMENTO_" + codigo);
        }
        try {
            repo.marcarEmitida(idDps, n.chaveAcesso(), n.numero(), chaveObjeto, sha);
        } catch (RuntimeException ex) {
            // Objeto órfão é inofensivo; o reprocessamento reencontra a nota pela Sefin e confere o objeto.
            log.error("Falha ao gravar a linha idDps={}: {}", idDps, ex.getClass().getSimpleName());
            return falha(idDps, null, "PERSISTENCIA_FALHOU");
        }
        return repo.buscar(idDps).orElseThrow();
    }

    private Emissao falha(String idDps, List<ErroSefin> erros, String motivo) {
        repo.marcarFalhaTransitoria(idDps, erros == null ? null : json(erros), motivo);
        return repo.buscar(idDps).orElseThrow();
    }

    // ---- utilidades ----

    /** nfse/&lt;cnpj&gt;/&lt;aaaa&gt;/&lt;mm&gt;/&lt;chaveAcesso&gt;.xml, com aaaa/mm do AAMM da chave (posições 37 a 40). */
    static String chaveObjeto(String cnpj, String chaveAcesso, OffsetDateTime dhEmi) {
        String aamm = chaveAcesso.substring(36, 40);
        String ano;
        String mes;
        if (aamm.chars().allMatch(Character::isDigit) && Integer.parseInt(aamm.substring(2)) >= 1
                && Integer.parseInt(aamm.substring(2)) <= 12) {
            ano = "20" + aamm.substring(0, 2);
            mes = aamm.substring(2);
        } else {
            ano = String.format("%04d", dhEmi.getYear());
            mes = String.format("%02d", dhEmi.getMonthValue());
        }
        return "nfse/" + cnpj + "/" + ano + "/" + mes + "/" + chaveAcesso + ".xml";
    }

    /** Hash do conteúdo: certificado + DTO sem emitidaEm (o dhEmi é decidido na primeira tentativa). */
    static String hashDe(UUID certId, DpsRequisicao dps) {
        String canonico = certId + "|" + JSON.writeValueAsString(comEmissao(dps, null));
        return Sha256.hex(canonico.getBytes(StandardCharsets.UTF_8));
    }

    private static DpsRequisicao comEmissao(DpsRequisicao d, OffsetDateTime emissao) {
        return new DpsRequisicao(d.serie(), d.numero(), d.competencia(), emissao, d.prestador(), d.tomador(),
                d.servico(), d.valores(), d.ibsCbs());
    }

    private static String json(List<ErroSefin> erros) {
        return JSON.writeValueAsString(erros == null ? List.of() : erros);
    }

    private static String validarId(String idDps) {
        if (idDps == null || !ID_DPS.matcher(idDps).matches()) {
            throw new EmissaoException(HttpStatus.BAD_REQUEST, "ID_DPS_INVALIDO");
        }
        return idDps;
    }
}
