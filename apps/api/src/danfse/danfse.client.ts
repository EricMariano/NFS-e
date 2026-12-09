import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cabecalhosCorrelacao } from '../log/contexto.js';

/** Falha ao gerar o DANFSe. Só status HTTP (ou null se sem resposta/timeout): nunca o corpo, que pode ecoar o XML. */
export class ErroDanfse extends Error {
  constructor(readonly status: number | null) {
    super(`danfse: ${status ?? 'sem resposta'}`);
  }
}

/**
 * Cliente do sidecar DANFSe da Receita (docs/pesquisa/danfse.md): `POST /api/danfse`
 * com o XML bruto da NFS-e (`application/xml`) devolve o PDF. Tudo em memória.
 */
@Injectable()
export class DanfseClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = config.get('DANFSE_URL', 'http://localhost:8083').replace(/\/+$/, '');
    const t = Number(config.get('DANFSE_TIMEOUT_MS', 15_000));
    this.timeoutMs = Number.isFinite(t) && t > 0 ? t : 15_000;
  }

  async gerarPdf(xml: Buffer): Promise<Buffer> {
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/api/danfse`, {
        method: 'POST',
        headers: { ...cabecalhosCorrelacao(), 'Content-Type': 'application/xml', Accept: 'application/pdf' },
        body: new Uint8Array(xml),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!resposta.ok) throw new ErroDanfse(resposta.status);
      const pdf = Buffer.from(await resposta.arrayBuffer());
      if (pdf.subarray(0, 4).toString('latin1') !== '%PDF') throw new ErroDanfse(resposta.status);
      return pdf;
    } catch (e) {
      if (e instanceof ErroDanfse) throw e;
      throw new ErroDanfse(null); // sem a causa: pode citar a URL
    }
  }
}
