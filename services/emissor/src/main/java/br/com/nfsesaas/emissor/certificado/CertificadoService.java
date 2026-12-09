package br.com.nfsesaas.emissor.certificado;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import br.com.nfsesaas.emissor.certificado.CertificadoInvalidoException.Motivo;
import br.com.nfsesaas.emissor.certificado.CertificadoRepository.Metadados;
import br.com.nfsesaas.emissor.seguranca.CifraAesGcm;

@Service
public class CertificadoService {

    /** Certificado decifrado em memória, para assinar (F1.4) e abrir mTLS (F1.5). Nunca serializar. */
    public record Aberto(java.security.PrivateKey chave, java.security.cert.X509Certificate[] cadeia) {
        @Override
        public String toString() {
            return "Aberto[]";
        }
    }

    private final CertificadoLeitor leitor;
    private final CertificadoRepository repo;
    private final CifraAesGcm cifra;
    private final int chaveVersao;

    public CertificadoService(CertificadoLeitor leitor, CertificadoRepository repo, CifraAesGcm cifra,
            @Value("${emissor.chave-versao:1}") int chaveVersao) {
        this.leitor = leitor;
        this.repo = repo;
        this.cifra = cifra;
        this.chaveVersao = chaveVersao;
    }

    public Metadados cadastrar(byte[] pkcs12, char[] senha, String cnpjEsperado) {
        String esperado = cnpjEsperado == null ? "" : cnpjEsperado.replaceAll("\\D", "");
        if (esperado.length() != 14) {
            throw new CertificadoInvalidoException(Motivo.CNPJ_ESPERADO_INVALIDO);
        }
        var lido = leitor.ler(pkcs12, senha);
        if (!lido.cnpj().equals(esperado)) {
            throw new CertificadoInvalidoException(Motivo.CNPJ_DIVERGENTE);
        }
        UUID id = UUID.randomUUID();
        byte[] senhaBytes = new String(senha).getBytes(StandardCharsets.UTF_8);
        try {
            var p12 = cifra.cifrar(pkcs12, aad(id, "pkcs12"));
            var sen = cifra.cifrar(senhaBytes, aad(id, "senha"));
            return repo.inserir(id, lido, p12.texto(), p12.nonce(), sen.texto(), sen.nonce(), chaveVersao);
        } finally {
            Arrays.fill(senhaBytes, (byte) 0);
        }
    }

    public Optional<Metadados> metadados(UUID id) {
        return repo.buscarMetadados(id);
    }

    /** Remove o certificado (apaga ou zera o material cifrado, conforme haja emissões). */
    public CertificadoRepository.Remocao remover(UUID id) {
        return repo.remover(id);
    }

    /** Decifra e abre o certificado. Uso interno do emissor. */
    public Optional<Aberto> abrir(UUID id) {
        return repo.buscarLinha(id).map(l -> {
            byte[] p12 = cifra.decifrar(l.pkcs12Cifrado(), l.pkcs12Nonce(), aad(id, "pkcs12"));
            byte[] senhaBytes = cifra.decifrar(l.senhaCifrada(), l.senhaNonce(), aad(id, "senha"));
            char[] senha = new String(senhaBytes, StandardCharsets.UTF_8).toCharArray();
            try {
                var lido = leitor.ler(p12, senha);
                return new Aberto(lido.chave(), lido.cadeia());
            } finally {
                Arrays.fill(senha, '\0');
                Arrays.fill(senhaBytes, (byte) 0);
                Arrays.fill(p12, (byte) 0);
            }
        });
    }

    private String aad(UUID id, String campo) {
        return id + "|" + chaveVersao + "|" + campo;
    }
}
