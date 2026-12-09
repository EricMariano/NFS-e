import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { notas, prestadores } from '../db/schema.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { NotasModule } from './notas.module.js';

const XML = readFileSync(join(process.cwd(), 'src/danfse/__fixtures__/nfse-exemplo.xml'));
const PDF = Buffer.from('%PDF-1.7 falso');
const CHAVE = '35503082212345678000195000000000000126120000000015';

const calculadoraFalsa = {
  classificacoesCbsIbs: async () => [
    { codigo: '000001', descricao: 'D', descricaoTratamentoTributario: 'T', exigeGrupoDesoneracao: false, percentualReducaoCbs: '0.0', percentualReducaoIbsUf: '0.0', percentualReducaoIbsMun: '0.0', tiposDfeClassificacao: [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }] },
  ],
  nbsLista: async () => [],
  nbsAplicaveis: async () => [],
  classificacoesPorNbs: async () => [],
};

let seqCnpj = 70_000;
function cnpjNovo(): string {
  const base = `${String(++seqCnpj).padStart(8, '0')}0001`;
  const dv = (d: string) => {
    let soma = 0;
    let peso = 2;
    for (let i = d.length - 1; i >= 0; i--) {
      soma += (d.charCodeAt(i) - 48) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const r = soma % 11;
    return String(r < 2 ? 0 : 11 - r);
  };
  const d1 = dv(base);
  return base + d1 + dv(base + d1);
}
let seq = 0;

/** Servidor HTTP local: `tratar` devolve [status, content-type, corpo]. */
function servidor(tratar: (url: string, corpo: Buffer, h: Record<string, unknown>) => [number, string, Buffer | string]) {
  const chamadas: { url: string; corpo: Buffer; headers: Record<string, unknown> }[] = [];
  const srv: Server = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (c: Buffer) => partes.push(c));
    req.on('end', () => {
      const corpo = Buffer.concat(partes);
      chamadas.push({ url: req.url!, corpo, headers: req.headers });
      const [status, tipo, resp] = tratar(req.url!, corpo, req.headers);
      res.writeHead(status, { 'content-type': tipo });
      res.end(resp);
    });
  });
  return new Promise<{ url: string; chamadas: typeof chamadas; fechar: () => Promise<void> }>((ok) =>
    srv.listen(0, '127.0.0.1', () =>
      ok({ url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, chamadas, fechar: () => new Promise<void>((f) => (srv.closeAllConnections(), srv.close(() => f()))) }),
    ),
  );
}

describe('GET /notas/:id/xml e /notas/:id/danfse', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let emissor: Awaited<ReturnType<typeof servidor>>;
  let sidecar: Awaited<ReturnType<typeof servidor>>;
  let modoEmissor: 'ok' | '404' | 'hash' | '503' = 'ok';
  let modoSidecar: 'ok' | '400' = 'ok';
  const env0 = { ...process.env };

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    emissor = await servidor(() => {
      if (modoEmissor === '404') return [404, 'application/json', '{"codigo":"EMISSAO_NAO_ENCONTRADA"}'];
      if (modoEmissor === 'hash') return [500, 'application/json', '{"codigo":"XML_HASH_DIVERGENTE","detalhe":"sha esperado abc"}'];
      if (modoEmissor === '503') return [503, 'text/plain', 'segredo interno'];
      return [200, 'application/xml', XML];
    });
    sidecar = await servidor(() => (modoSidecar === 'ok' ? [200, 'application/pdf', PDF] : [400, 'application/json', '{"sucesso":false,"mensagem":"<NFSe>dado fiscal</NFSe>"}']));
    process.env.EMISSOR_URL = emissor.url;
    process.env.DANFSE_URL = sidecar.url;
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule, TomadoresModule, NotasModule],
    })
      .overrideProvider(CalculadoraRegularClient)
      .useValue(calculadoraFalsa)
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.listen(0);
    base = await app.getUrl();
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
    await emissor?.fechar();
    await sidecar?.fechar();
    process.env.EMISSOR_URL = env0.EMISSOR_URL;
    process.env.DANFSE_URL = env0.DANFSE_URL;
  });

  async function chamar(caminho: string, o: { metodo?: string; corpo?: unknown; cookie?: string } = {}) {
    const r = await fetch(base + caminho, {
      method: o.metodo ?? 'GET',
      headers: { ...(o.corpo !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) },
      body: o.corpo !== undefined ? JSON.stringify(o.corpo) : undefined,
    });
    return r;
  }
  const json = async (r: Response) => (await r.json()) as any;

  /** Conta com uma nota criada pela API; `emitir` a marca como emitida direto no banco (a emissão real é do worker). */
  async function cenario(emitir: boolean) {
    const rc = await chamar('/auth/cadastro', { metodo: 'POST', corpo: { nomeConta: 'Conta', email: `d${++seq}@exemplo.com`, senha: 'senha-de-teste-123' } });
    const cookie = rc.headers.getSetCookie()[0]!.split(';')[0]!;
    const p = await json(await chamar('/prestadores', { metodo: 'POST', cookie, corpo: { razaoSocial: 'Acme Tecnologia Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III', cnpj: cnpjNovo() } }));
    await banco.db.update(prestadores).set({ certificadoId: 'cert-teste', certificadoTitular: 'ACME', certificadoValidoAte: new Date(Date.now() + 30 * 86_400_000) }).where(eq(prestadores.id, p.id));
    const s = await json(await chamar('/servicos', { metodo: 'POST', cookie, corpo: { descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301', prestadorId: p.id } }));
    await chamar(`/servicos/${s.id}/confirmar`, { metodo: 'POST', cookie });
    const t = await json(await chamar('/tomadores', { metodo: 'POST', cookie, corpo: { tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda', endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' } } } }));
    const n = await json(await chamar('/notas', { metodo: 'POST', cookie, corpo: { prestadorId: p.id, servicoId: s.id, tomadorId: t.id, competencia: '2026-11-30', valorServico: '1500.00' } }));
    expect(n.status).toBe('enfileirada');
    if (emitir) await banco.db.update(notas).set({ status: 'emitida', chaveAcesso: CHAVE, emitidaEm: new Date() }).where(eq(notas.id, n.id));
    return { cookie, id: n.id as string, idDps: n.idDps as string };
  }

  it('xml: devolve o XML com o nome da chave de acesso e pede ao emissor pelo Id da DPS', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = 'ok';
    const c = await cenario(true);
    const r = await chamar(`/notas/${c.id}/xml`, { cookie: c.cookie });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('application/xml');
    expect(r.headers.get('content-disposition')).toBe(`attachment; filename="${CHAVE}.xml"`);
    expect(Buffer.from(await r.arrayBuffer()).equals(XML)).toBe(true);
    const ultima = emissor.chamadas.at(-1)!;
    expect(ultima.url).toBe(`/emissoes/${c.idDps}/xml`);
    expect(ultima.headers['x-emissor-token']).toBeTruthy();
  });

  it('danfse: envia o XML ao sidecar e devolve o PDF com o nome da chave', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = 'ok';
    modoSidecar = 'ok';
    const c = await cenario(true);
    const r = await chamar(`/notas/${c.id}/danfse`, { cookie: c.cookie });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('application/pdf');
    expect(r.headers.get('content-disposition')).toBe(`attachment; filename="${CHAVE}.pdf"`);
    expect(Buffer.from(await r.arrayBuffer()).equals(PDF)).toBe(true);
    const ultima = sidecar.chamadas.at(-1)!;
    expect(ultima.url).toBe('/api/danfse');
    expect(ultima.headers['content-type']).toBe('application/xml');
    expect(ultima.corpo.equals(XML)).toBe(true);
  });

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await chamar('/notas/00000000-0000-4000-8000-000000000000/xml')).status).toBe(401);
    expect((await chamar('/notas/00000000-0000-4000-8000-000000000000/danfse')).status).toBe(401);
  });

  it('nota não emitida: 409 NOTA_NAO_EMITIDA e não chama emissor nem sidecar', async (ctx) => {
    if (!noAr) ctx.skip();
    const c = await cenario(false);
    const antes = [emissor.chamadas.length, sidecar.chamadas.length];
    for (const rota of ['xml', 'danfse']) {
      const r = await chamar(`/notas/${c.id}/${rota}`, { cookie: c.cookie });
      expect(r.status).toBe(409);
      expect(await json(r)).toMatchObject({ codigo: 'NOTA_NAO_EMITIDA' });
    }
    expect([emissor.chamadas.length, sidecar.chamadas.length]).toEqual(antes);
  });

  it('nota de outra conta: 404 sem chamar o emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const dona = await cenario(true);
    const outra = await cenario(true);
    const antes = emissor.chamadas.length;
    for (const rota of ['xml', 'danfse']) {
      expect((await chamar(`/notas/${dona.id}/${rota}`, { cookie: outra.cookie })).status).toBe(404);
    }
    expect(emissor.chamadas.length).toBe(antes);
  });

  it('emissor responde 404: 404 XML_NAO_ENCONTRADO', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = '404';
    const c = await cenario(true);
    for (const rota of ['xml', 'danfse']) {
      const r = await chamar(`/notas/${c.id}/${rota}`, { cookie: c.cookie });
      expect(r.status).toBe(404);
      expect(await json(r)).toMatchObject({ codigo: 'XML_NAO_ENCONTRADO' });
    }
  });

  it('hash divergente: 500 XML_INTEGRIDADE sem repassar detalhes do emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = 'hash';
    const c = await cenario(true);
    for (const rota of ['xml', 'danfse']) {
      const r = await chamar(`/notas/${c.id}/${rota}`, { cookie: c.cookie });
      const texto = await r.text();
      expect(r.status).toBe(500);
      expect(JSON.parse(texto)).toMatchObject({ codigo: 'XML_INTEGRIDADE' });
      expect(texto).not.toMatch(/sha|abc|HASH/i);
    }
  });

  it('emissor fora do ar ou com erro inesperado: 502 EMISSOR_INDISPONIVEL sem vazar o corpo', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = '503';
    const c = await cenario(true);
    const r = await chamar(`/notas/${c.id}/xml`, { cookie: c.cookie });
    const texto = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(texto)).toMatchObject({ codigo: 'EMISSOR_INDISPONIVEL' });
    expect(texto).not.toContain('segredo');
  });

  it('sidecar rejeitando o XML: 502 DANFSE_INDISPONIVEL sem vazar o corpo; o XML segue disponível', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = 'ok';
    modoSidecar = '400';
    const c = await cenario(true);
    const r = await chamar(`/notas/${c.id}/danfse`, { cookie: c.cookie });
    const texto = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(texto)).toMatchObject({ codigo: 'DANFSE_INDISPONIVEL' });
    expect(texto).not.toContain('dado fiscal');
    expect((await chamar(`/notas/${c.id}/xml`, { cookie: c.cookie })).status).toBe(200);
    modoSidecar = 'ok';
  });

  it('sidecar fora do ar: 502 DANFSE_INDISPONIVEL', async (ctx) => {
    if (!noAr) ctx.skip();
    modoEmissor = 'ok';
    const c = await cenario(true);
    await sidecar.fechar(); // a porta passa a recusar conexões
    const r = await chamar(`/notas/${c.id}/danfse`, { cookie: c.cookie });
    expect(r.status).toBe(502);
    expect(await json(r)).toMatchObject({ codigo: 'DANFSE_INDISPONIVEL' });
  });
});
