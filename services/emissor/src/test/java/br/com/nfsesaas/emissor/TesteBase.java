package br.com.nfsesaas.emissor;

import java.sql.DriverManager;
import java.util.UUID;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Base dos testes de integração. Usa o Postgres do compose (rede nfse_default)
 * num schema exclusivo por execução, criado pelo Flyway e apagado ao final da JVM.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class TesteBase {

    private static final String SCHEMA = "emissor_teste_" + UUID.randomUUID().toString().replace("-", "");

    static {
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            try (var c = DriverManager.getConnection(url(), usuario(), senha());
                    var st = c.createStatement()) {
                st.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
            } catch (Exception e) {
                System.err.println("Não foi possível apagar o schema de teste " + SCHEMA);
            }
        }));
    }

    @DynamicPropertySource
    static void schema(DynamicPropertyRegistry r) {
        r.add("emissor.s3.bucket-xml", S3Teste::bucket);
        r.add("spring.flyway.schemas", () -> SCHEMA);
        r.add("spring.flyway.default-schema", () -> SCHEMA);
        r.add("spring.datasource.hikari.schema", () -> SCHEMA);
    }

    private static String url() {
        return env("EMISSOR_TEST_DB_URL", "jdbc:postgresql://postgres:5432/nfse");
    }

    private static String usuario() {
        return env("EMISSOR_TEST_DB_USER", "nfse");
    }

    private static String senha() {
        return env("EMISSOR_TEST_DB_PASSWORD", "nfse");
    }

    private static String env(String nome, String padrao) {
        String v = System.getenv(nome);
        return v == null || v.isBlank() ? padrao : v;
    }
}
