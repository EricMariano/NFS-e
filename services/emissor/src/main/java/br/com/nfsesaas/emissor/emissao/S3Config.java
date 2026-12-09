package br.com.nfsesaas.emissor.emissao;

import java.net.URI;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.checksums.RequestChecksumCalculation;
import software.amazon.awssdk.core.checksums.ResponseChecksumValidation;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;

@Configuration
public class S3Config {

    /**
     * Endpoint configurável (Versity local; vazio = AWS), path-style. Credenciais por variável de
     * ambiente: EMISSOR_S3_ACCESS_KEY/EMISSOR_S3_SECRET_KEY ou, se vazias, a cadeia padrão da AWS
     * (AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY).
     */
    @Bean(destroyMethod = "close")
    S3Client s3Client(@Value("${emissor.s3.endpoint:}") String endpoint,
            @Value("${emissor.s3.regiao:us-east-1}") String regiao,
            @Value("${emissor.s3.access-key:}") String accessKey,
            @Value("${emissor.s3.secret-key:}") String secretKey) {
        var b = S3Client.builder().region(Region.of(regiao))
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                // O checksum SHA-256 é enviado explicitamente; sem o CRC32 automático do SDK.
                .requestChecksumCalculation(RequestChecksumCalculation.WHEN_REQUIRED)
                .responseChecksumValidation(ResponseChecksumValidation.WHEN_REQUIRED)
                .overrideConfiguration(ClientOverrideConfiguration.builder()
                        .apiCallTimeout(Duration.ofSeconds(60)).apiCallAttemptTimeout(Duration.ofSeconds(20)).build());
        if (!endpoint.isBlank()) {
            b.endpointOverride(URI.create(endpoint.trim()));
        }
        if (!accessKey.isBlank() && !secretKey.isBlank()) {
            b.credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey, secretKey)));
        }
        return b.build();
    }
}
