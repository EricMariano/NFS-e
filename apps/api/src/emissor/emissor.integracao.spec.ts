import { ConfigService } from '@nestjs/config';
import { beforeAll, describe, expect, it } from 'vitest';
import { gerarPkcs12Teste } from './certificado-teste.js';
import { EmissorClient, ErroEmissor } from './emissor.client.js';

// Integração com o emissor real (ADR 0009); pulada se ele não responder.
const URL_BASE = process.env.EMISSOR_URL ?? 'http://localhost:8090/api';
const TOKEN = process.env.EMISSOR_TOKEN ?? 'token-emissor-dev';

async function disponivel() {
  try {
    const r = await fetch(`${URL_BASE}/certificados/00000000-0000-0000-0000-000000000000`, {
      headers: { 'X-Emissor-Token': TOKEN },
      signal: AbortSignal.timeout(1_500),
    });
    return r.status === 404;
  } catch {
    return false;
  }
}

describe('emissor (integração)', () => {
  let noAr = false;
  beforeAll(async () => {
    noAr = await disponivel();
  });
  const cliente = new EmissorClient(new ConfigService({ EMISSOR_URL: URL_BASE, EMISSOR_TOKEN: TOKEN }));
  const cnpj = '12345678000195';
  const senha = 'senha-do-teste-ABC';

  it('cadastra um PKCS#12 autoassinado e devolve só metadados', async (ctx) => {
    if (!noAr) ctx.skip();
    const r = await cliente.cadastrarCertificado(gerarPkcs12Teste({ cnpj, senha }), senha, cnpj);
    expect(r.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.cnpj).toBe(cnpj);
    expect(r.titular).toContain('EMPRESA TESTE LTDA');
    expect(Date.parse(r.validadeFim)).toBeGreaterThan(Date.now());
    expect(JSON.stringify(r)).not.toContain(senha);
  });

  it('recusa com 422 e código fixo: CNPJ divergente, senha errada e arquivo inválido', async (ctx) => {
    if (!noAr) ctx.skip();
    const p12 = gerarPkcs12Teste({ cnpj, senha });
    const codigo = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e instanceof ErroEmissor ? `${e.status} ${e.codigo}` : 'outro'));
    expect(await codigo(cliente.cadastrarCertificado(p12, senha, '11222333000181'))).toBe('422 CNPJ_DIVERGENTE');
    expect(await codigo(cliente.cadastrarCertificado(p12, 'errada', cnpj))).toBe('422 ARQUIVO_OU_SENHA_INVALIDO');
    expect(await codigo(cliente.cadastrarCertificado(Buffer.from('nao e pkcs12'), senha, cnpj))).toBe('422 ARQUIVO_OU_SENHA_INVALIDO');
  });

  it('token errado vira ErroEmissor 401', async (ctx) => {
    if (!noAr) ctx.skip();
    const ruim = new EmissorClient(new ConfigService({ EMISSOR_URL: URL_BASE, EMISSOR_TOKEN: 'errado' }));
    await expect(ruim.cadastrarCertificado(Buffer.from('x'), 's', cnpj)).rejects.toMatchObject({ status: 401 });
  });
});
