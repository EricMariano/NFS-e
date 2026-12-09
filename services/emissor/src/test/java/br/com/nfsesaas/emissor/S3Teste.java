package br.com.nfsesaas.emissor;

import java.net.URI;
import java.util.UUID;

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.checksums.RequestChecksumCalculation;
import software.amazon.awssdk.core.checksums.ResponseChecksumValidation;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;

/** Cria, uma vez por JVM, um bucket de teste com Object Lock no Versity local. */
public final class S3Teste {

    private static final String BUCKET = "nfse-teste-" + UUID.randomUUID().toString().substring(0, 12);
    private static boolean criado;

    private S3Teste() {
    }

    public static S3Client cliente() {
        String ep = System.getenv("EMISSOR_TEST_S3_ENDPOINT");
        return S3Client.builder().region(Region.US_EAST_1)
                .endpointOverride(URI.create(ep == null || ep.isBlank() ? "http://s3:7070" : ep))
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("nfse-dev", "nfse-dev-segredo")))
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                .requestChecksumCalculation(RequestChecksumCalculation.WHEN_REQUIRED)
                .responseChecksumValidation(ResponseChecksumValidation.WHEN_REQUIRED).build();
    }

    public static synchronized String bucket() {
        if (!criado) {
            try (var s3 = cliente()) {
                s3.createBucket(b -> b.bucket(BUCKET).objectLockEnabledForBucket(true));
            }
            criado = true;
        }
        return BUCKET;
    }
}
