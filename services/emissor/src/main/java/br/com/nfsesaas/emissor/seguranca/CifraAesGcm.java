package br.com.nfsesaas.emissor.seguranca;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * AES-256-GCM com nonce aleatório de 96 bits por operação. O AAD amarra o texto
 * cifrado ao registro (id, versão da chave e campo), então um blob copiado para
 * outra linha não decifra.
 */
public final class CifraAesGcm {

    public record Cifrado(byte[] texto, byte[] nonce) {
    }

    private static final int NONCE_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec chave;
    private final SecureRandom aleatorio = new SecureRandom();

    public CifraAesGcm(byte[] chaveMestra) {
        if (chaveMestra == null || chaveMestra.length != 32) {
            throw new IllegalArgumentException("A chave mestra deve ter 32 bytes (AES-256).");
        }
        this.chave = new SecretKeySpec(chaveMestra.clone(), "AES");
    }

    public Cifrado cifrar(byte[] claro, String aad) {
        try {
            byte[] nonce = new byte[NONCE_BYTES];
            aleatorio.nextBytes(nonce);
            Cipher cifra = Cipher.getInstance("AES/GCM/NoPadding");
            cifra.init(Cipher.ENCRYPT_MODE, chave, new GCMParameterSpec(TAG_BITS, nonce));
            cifra.updateAAD(aad.getBytes(StandardCharsets.UTF_8));
            return new Cifrado(cifra.doFinal(claro), nonce);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Falha ao cifrar.");
        }
    }

    public byte[] decifrar(byte[] texto, byte[] nonce, String aad) {
        try {
            Cipher cifra = Cipher.getInstance("AES/GCM/NoPadding");
            cifra.init(Cipher.DECRYPT_MODE, chave, new GCMParameterSpec(TAG_BITS, nonce));
            cifra.updateAAD(aad.getBytes(StandardCharsets.UTF_8));
            return cifra.doFinal(texto);
        } catch (GeneralSecurityException e) {
            // Sem a causa: nada do conteúdo pode vazar pela exceção.
            throw new IllegalStateException("Falha ao decifrar (chave errada ou dado adulterado).");
        }
    }
}
