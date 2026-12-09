// drizzle-kit qualifica as referências com "public"; os testes de integração rodam
// em um schema próprio (ADR 0007), então removemos o qualificador das migrações.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pasta = join(import.meta.dirname, '..', 'drizzle');
for (const f of readdirSync(pasta).filter((n) => n.endsWith('.sql'))) {
  const caminho = join(pasta, f);
  const antes = readFileSync(caminho, 'utf8');
  const depois = antes.replaceAll('"public".', '');
  if (depois !== antes) writeFileSync(caminho, depois);
}
