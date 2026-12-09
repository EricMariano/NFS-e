package br.com.nfsesaas.emissor.emissao;

import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.ObjectLockMode;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

@Component
public class S3ArmazenamentoXml implements ArmazenamentoXml {

    private static final Logger log = LoggerFactory.getLogger(S3ArmazenamentoXml.class);

    private final S3Client s3;
    private final Clock relogio;
    private final String bucket;
    private final ObjectLockMode modo;
    private final long retencaoDias;

    public S3ArmazenamentoXml(S3Client s3, Clock relogio, @Value("${emissor.s3.bucket-xml}") String bucket,
            @Value("${emissor.s3.lock-modo:GOVERNANCE}") String modo,
            @Value("${emissor.s3.retencao-dias:1}") long retencaoDias,
            @Value("${emissor.ambiente}") String ambiente) {
        if (bucket == null || bucket.isBlank()) {
            throw new IllegalStateException("emissor.s3.bucket-xml (EMISSOR_S3_BUCKET_XML) não definido.");
        }
        try {
            this.modo = ObjectLockMode.valueOf(modo.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("EMISSOR_S3_LOCK_MODO deve ser GOVERNANCE ou COMPLIANCE.");
        }
        if (this.modo != ObjectLockMode.GOVERNANCE && this.modo != ObjectLockMode.COMPLIANCE) {
            throw new IllegalStateException("EMISSOR_S3_LOCK_MODO deve ser GOVERNANCE ou COMPLIANCE.");
        }
        // Compliance é irreversível: só no bucket de produção (ADR 0006).
        if (this.modo == ObjectLockMode.COMPLIANCE && !"producao".equals(ambiente)) {
            throw new IllegalStateException("Modo COMPLIANCE só é aceito com EMISSOR_AMBIENTE=producao.");
        }
        if (retencaoDias < 1) {
            throw new IllegalStateException("EMISSOR_S3_RETENCAO_DIAS deve ser pelo menos 1.");
        }
        this.s3 = s3;
        this.relogio = relogio;
        this.bucket = bucket;
        this.retencaoDias = retencaoDias;
    }

    @Override
    public void gravar(String chave, byte[] conteudo, String sha256Hex) {
        try {
            byte[] existente = lerOuNulo(chave);
            if (existente != null) {
                if (!sha256Hex.equals(HexFormat.of().formatHex(Sha256.de(existente)))) {
                    log.error("ALERTA OBJETO_DIVERGENTE chave={}", chave);
                    throw new ArmazenamentoException("OBJETO_DIVERGENTE");
                }
                return; // já gravado com o mesmo conteúdo: não regrava
            }
            s3.putObject(PutObjectRequest.builder().bucket(bucket).key(chave).contentType("application/xml")
                    .checksumSHA256(Base64.getEncoder().encodeToString(HexFormat.of().parseHex(sha256Hex)))
                    .objectLockMode(modo)
                    .objectLockRetainUntilDate(relogio.instant().plus(retencaoDias, ChronoUnit.DAYS)).build(),
                    RequestBody.fromBytes(conteudo));
        } catch (ArmazenamentoException e) {
            throw e;
        } catch (RuntimeException e) {
            log.error("Falha ao gravar no S3: {}", e.getClass().getSimpleName());
            throw new ArmazenamentoException("S3_FALHOU");
        }
    }

    @Override
    public byte[] ler(String chave) {
        try {
            byte[] b = lerOuNulo(chave);
            if (b == null) {
                throw new ArmazenamentoException("OBJETO_AUSENTE");
            }
            return b;
        } catch (ArmazenamentoException e) {
            throw e;
        } catch (RuntimeException e) {
            log.error("Falha ao ler do S3: {}", e.getClass().getSimpleName());
            throw new ArmazenamentoException("S3_FALHOU");
        }
    }

    private byte[] lerOuNulo(String chave) {
        try {
            s3.headObject(HeadObjectRequest.builder().bucket(bucket).key(chave).build());
        } catch (NoSuchKeyException e) {
            return null;
        } catch (S3Exception e) {
            if (e.statusCode() == 404) {
                return null;
            }
            throw e;
        }
        try {
            return s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(chave).build()).asByteArray();
        } catch (NoSuchKeyException e) {
            return null;
        }
    }
}
