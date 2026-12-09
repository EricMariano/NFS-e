import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { beforeAll, describe, expect, it } from 'vitest';
import { DanfseClient, ErroDanfse } from './danfse.client.js';

const URL_SIDECAR = process.env.DANFSE_URL ?? 'http://localhost:8083';
const xml = readFileSync(join(process.cwd(), 'src/danfse/__fixtures__/nfse-exemplo.xml'));

/** Contra o sidecar real da Receita (compose, porta 8083); pulado se não responder. */
describe('DanfseClient (sidecar real)', () => {
  let noAr = false;
  const cliente = () => new DanfseClient({ get: (k: string, d?: unknown) => (k === 'DANFSE_URL' ? URL_SIDECAR : d) } as ConfigService);

  beforeAll(async () => {
    try {
      noAr = (await fetch(`${URL_SIDECAR}/health/ready`, { signal: AbortSignal.timeout(1500) })).ok;
    } catch {
      noAr = false;
    }
  });

  it('gera o PDF a partir de uma NFS-e de exemplo', async (ctx) => {
    if (!noAr) ctx.skip();
    const pdf = await cliente().gerarPdf(xml);
    expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it('XML inválido vira ErroDanfse 400, sem o corpo', async (ctx) => {
    if (!noAr) ctx.skip();
    await expect(cliente().gerarPdf(Buffer.from('<NFSe/>'))).rejects.toMatchObject({ constructor: ErroDanfse, status: 400, message: 'danfse: 400' });
  });
});
