package br.com.nfsesaas.emissor.dps;

import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Escritor de XML compacto (sem espaços entre tags), como o manual da Sefin pede: a DPS é
 * assinada depois de serializada, então qualquer reformatação posterior invalida a assinatura.
 * Escapa &amp;, &lt; e &gt;; recusa caracteres proibidos no XML 1.0.
 */
final class XmlCompacto {

    private final StringBuilder sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
    private final Deque<String> abertos = new ArrayDeque<>();

    XmlCompacto abre(String nome, String... atributos) {
        sb.append('<').append(nome);
        for (int i = 0; i < atributos.length; i += 2) {
            sb.append(' ').append(atributos[i]).append("=\"").append(escapar(atributos[i + 1])).append('"');
        }
        sb.append('>');
        abertos.push(nome);
        return this;
    }

    XmlCompacto fecha() {
        sb.append("</").append(abertos.pop()).append('>');
        return this;
    }

    /** Elemento de texto; valor nulo omite o elemento. */
    XmlCompacto el(String nome, String valor) {
        if (valor != null) {
            sb.append('<').append(nome).append('>').append(escapar(valor)).append("</").append(nome).append('>');
        }
        return this;
    }

    String fim() {
        if (!abertos.isEmpty()) {
            throw new IllegalStateException("Elemento aberto: " + abertos.peek());
        }
        return sb.toString();
    }

    private static String escapar(String s) {
        StringBuilder o = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '&' -> o.append("&amp;");
                case '<' -> o.append("&lt;");
                case '>' -> o.append("&gt;");
                case '"' -> o.append("&quot;");
                default -> {
                    if (c < 0x20 && c != '\n' && c != '\t' && c != '\r' || c == 0xFFFE || c == 0xFFFF) {
                        throw new IllegalArgumentException("Caractere inválido em XML.");
                    }
                    o.append(c);
                }
            }
        }
        return o.toString();
    }
}
