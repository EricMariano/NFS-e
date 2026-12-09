import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Metadados devolvidos pelo emissor (ADR 0009); nunca o arquivo nem a senha. */
export interface CertificadoMetadados {
  id: string;
  cnpj: string;
  titular: string;
  serie: string;
  validadeInicio: string;
  validadeFim: string;
  criadoEm: string;
}

/**
 * Falha ao falar com o emissor. Guarda só status e código fixo: nunca o corpo da
 * resposta nem qualquer dado da requisição (arquivo, senha).
 */
export class ErroEmissor extends Error {
  constructor(
    readonly status: number | null,
    readonly codigo: string | null,
  ) {
    super(`emissor: ${status ?? 'sem resposta'}${codigo ? ` ${codigo}` : ''}`);
  }
}

/** Cliente HTTP do emissor Java (ADR 0003): autentica com `X-Emissor-Token`. */
@Injectable()
export class EmissorClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(config: ConfigService) {
    this.baseUrl = config.get('EMISSOR_URL', 'http://localhost:8090/api');
    this.token = config.get('EMISSOR_TOKEN', 'token-emissor-dev');
  }

  /** Repassa o PKCS#12 ao emissor, que o abre, confere o CNPJ e o guarda cifrado. Tudo em memória. */
  async cadastrarCertificado(arquivo: Buffer, senha: string, cnpj: string, timeoutMs = 15_000): Promise<CertificadoMetadados> {
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(arquivo)], { type: 'application/x-pkcs12' }), 'certificado.p12');
    form.append('senha', senha);
    form.append('cnpj', cnpj);
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/certificados`, {
        method: 'POST',
        headers: { 'X-Emissor-Token': this.token, Accept: 'application/json' },
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ErroEmissor(null, null); // sem a causa: ela pode citar a URL ou o corpo
    }
    const texto = await resposta.text();
    let corpo: Record<string, unknown> | null = null;
    try {
      const j: unknown = texto ? JSON.parse(texto) : null;
      if (j && typeof j === 'object') corpo = j as Record<string, unknown>;
    } catch {
      /* corpo não é JSON */
    }
    if (!resposta.ok) {
      const codigo = typeof corpo?.codigo === 'string' && /^[A-Z_]{1,60}$/.test(corpo.codigo) ? corpo.codigo : null;
      throw new ErroEmissor(resposta.status, codigo);
    }
    const m = corpo as Partial<CertificadoMetadados> | null;
    if (!m || typeof m.id !== 'string' || typeof m.titular !== 'string' || typeof m.validadeFim !== 'string') {
      throw new ErroEmissor(resposta.status, 'RESPOSTA_INVALIDA');
    }
    return m as CertificadoMetadados;
  }

  /**
   * XML da NFS-e emitida (`GET /emissoes/{idDps}/xml`): o emissor lê do S3 e confere o SHA-256.
   * Erros viram `ErroEmissor` com status e código fixo (404 EMISSAO_NAO_ENCONTRADA, 500 XML_HASH_DIVERGENTE).
   */
  async obterXml(idDps: string, timeoutMs = 15_000): Promise<Buffer> {
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/emissoes/${encodeURIComponent(idDps)}/xml`, {
        headers: { 'X-Emissor-Token': this.token, Accept: 'application/xml' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resposta.ok) return Buffer.from(await resposta.arrayBuffer());
    } catch {
      throw new ErroEmissor(null, null);
    }
    let codigo: string | null = null;
    try {
      const c = ((await resposta.json()) as { codigo?: unknown } | null)?.codigo;
      if (typeof c === 'string' && /^[A-Z_]{1,60}$/.test(c)) codigo = c;
    } catch {
      /* corpo não é JSON */
    }
    throw new ErroEmissor(resposta.status, codigo);
  }
}
