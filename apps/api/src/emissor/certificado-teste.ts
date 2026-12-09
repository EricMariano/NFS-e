import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Gera em tempo de execução um PKCS#12 autoassinado com o CNPJ no SAN ICP-Brasil (OID 2.16.76.1.3.3). Só para testes. */
export function gerarPkcs12Teste(o: { cnpj: string; senha: string; dias?: number; titular?: string }): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'nfse-cert-'));
  try {
    const cfg = join(dir, 'o.cnf');
    writeFileSync(
      cfg,
      `[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=${o.titular ?? 'EMPRESA TESTE LTDA'}:${o.cnpj}\n[ext]\nsubjectAltName=otherName:2.16.76.1.3.3;UTF8:${o.cnpj}\n`,
    );
    const run = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, SENHA_P12: o.senha } });
    run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k.pem', '-out', 'c.pem', '-days', String(o.dias ?? 30), '-config', cfg]);
    run(['pkcs12', '-export', '-inkey', 'k.pem', '-in', 'c.pem', '-out', 'c.p12', '-passout', 'env:SENHA_P12']);
    return readFileSync(join(dir, 'c.p12'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
