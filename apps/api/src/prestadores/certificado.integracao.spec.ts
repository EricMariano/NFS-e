import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConsoleLogger, Logger, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { PrestadoresModule } from './prestadores.module.js';

const SENHA = 'S3nh4-Ultra-Secreta-ZQX';
const CNPJ = '12345678000195';
let seq = 0;

type Resposta = { status: number; corpo: unknown };
/** Emissor falso: guarda o que recebeu e responde o que o teste mandar. */
function emissorFalso() {
  const recebidas: { headers: IncomingMessage['headers']; corpo: Buffer; url: string }[] = [];
  let resposta: Resposta = { status: 201, corpo: {} };
  const respostaPorMetodo: Record<string, Resposta | undefined> = {};
  const servidor: Server = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (c: Buffer) => partes.push(c));
    req.on('end', () => {
      recebidas.push({ headers: req.headers, corpo: Buffer.concat(partes), url: req.url ?? '' });
      const r = respostaPorMetodo[req.method ?? ''] ?? resposta;
      res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.corpo));
    });
  });
  return {
    servidor,
    recebidas,
    respostaPorMetodo,
    responder: (r: Resposta) => (resposta = r),
    iniciar: () => new Promise<string>((ok) => servidor.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api`))),
  };
}

/** Captura tudo o que o Nest loga, em qualquer nível. */
class LoggerCaptura extends ConsoleLogger {
  linhas: string[] = [];
  constructor() {
    super('teste', { logLevels: ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] });
  }
  protected override printMessages(messages: unknown[]) {
    this.linhas.push(messages.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))).join(' '));
  }
  protected override printStackTrace(stack: string) {
    this.linhas.push(stack);
  }
}

describe('POST /prestadores/:id/certificado (emissor falso)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  const emissor = emissorFalso();
  const logger = new LoggerCaptura();

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    process.env.EMISSOR_URL = await emissor.iniciar();
    process.env.EMISSOR_TOKEN = 'token-de-teste';
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule],
    })
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    Logger.overrideLogger(logger);
    await app.listen(0);
    base = await app.getUrl();
  });
  afterAll(async () => {
    await app?.close();
    await banco?.encerrar();
    await new Promise((ok) => emissor.servidor.close(ok));
    Logger.overrideLogger(['error', 'warn', 'log']);
    delete process.env.EMISSOR_URL;
    delete process.env.EMISSOR_TOKEN;
  });
  afterEach(() => {
    emissor.recebidas.length = 0;
    emissor.responder({ status: 201, corpo: {} });
  });

  async function novaConta() {
    const r = await fetch(base + '/auth/cadastro', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nomeConta: 'Conta', email: `c${++seq}@exemplo.com`, senha: 'senha-de-teste-123' }),
    });
    return r.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  async function novoPrestador(cookie: string, cnpj = CNPJ) {
    const r = await fetch(base + '/prestadores', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ cnpj, razaoSocial: 'Acme Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III' }),
    });
    return ((await r.json()) as { id: string }).id;
  }
  async function enviar(cookie: string | undefined, id: string, o: { bytes?: Buffer | null; senha?: string | null } = {}) {
    const form = new FormData();
    if (o.bytes !== null) form.append('arquivo', new Blob([new Uint8Array(o.bytes ?? Buffer.from('conteudo-pkcs12'))]), 'c.pfx');
    if (o.senha !== null) form.append('senha', o.senha ?? SENHA);
    const r = await fetch(`${base}/prestadores/${id}/certificado`, { method: 'POST', headers: cookie ? { cookie } : {}, body: form });
    const t = await r.text();
    return { status: r.status, texto: t, corpo: t ? (JSON.parse(t) as any) : undefined };
  }

  const metadados = { id: '5b0c1f3e-0000-4000-8000-000000000001', cnpj: CNPJ, titular: 'ACME LTDA', serie: '01', validadeInicio: '2026-01-01T00:00:00Z', validadeFim: '2027-06-30T12:00:00Z', criadoEm: '2026-12-09T10:00:00Z' };

  it('exige sessão', async (ctx) => {
    if (!noAr) ctx.skip();
    expect((await enviar(undefined, '00000000-0000-4000-8000-000000000000')).status).toBe(401);
  });

  it('repassa arquivo, senha e o CNPJ do Prestador ao emissor com o token, e guarda só id, titular e validade', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    emissor.responder({ status: 201, corpo: metadados });
    const r = await enviar(cookie, id);
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ id, certificadoId: metadados.id, certificadoTitular: 'ACME LTDA', certificadoValidoAte: '2027-06-30T12:00:00.000Z' });
    expect(r.texto).not.toContain(SENHA);
    const [chamada] = emissor.recebidas;
    expect(emissor.recebidas).toHaveLength(1);
    expect(chamada!.url).toBe('/api/certificados');
    expect(chamada!.headers['x-emissor-token']).toBe('token-de-teste');
    const corpo = chamada!.corpo.toString('latin1');
    expect(corpo).toContain('name="arquivo"');
    expect(corpo).toContain('conteudo-pkcs12');
    expect(corpo).toMatch(new RegExp(`name="cnpj"\\r\\n\\r\\n${CNPJ}\\r\\n`));
    expect(corpo).toMatch(new RegExp(`name="senha"\\r\\n\\r\\n${SENHA}\\r\\n`));
    // Persistido e visível no GET.
    const g = await (await fetch(`${base}/prestadores/${id}`, { headers: { cookie } })).json();
    expect(g).toMatchObject({ certificadoId: metadados.id, certificadoTitular: 'ACME LTDA' });
  });

  it('ao substituir o certificado, apaga o anterior no emissor; falha nessa limpeza não derruba o envio', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    emissor.responder({ status: 201, corpo: metadados });
    expect((await enviar(cookie, id)).status).toBe(201);
    expect(emissor.recebidas.map((c) => c.url)).toEqual(['/api/certificados']); // primeiro envio: nada a apagar

    const segundo = { ...metadados, id: '5b0c1f3e-0000-4000-8000-000000000002' };
    emissor.responder({ status: 201, corpo: segundo });
    expect((await enviar(cookie, id)).status).toBe(201);
    const apagou = emissor.recebidas.find((c) => c.url === `/api/certificados/${metadados.id}`);
    expect(apagou).toBeDefined();
    expect(apagou!.headers['x-emissor-token']).toBe('token-de-teste');

    // Limpeza que falha: o novo certificado vale mesmo assim.
    const terceiro = { ...metadados, id: '5b0c1f3e-0000-4000-8000-000000000003' };
    emissor.responder({ status: 500, corpo: {} });
    const resp = emissor.respostaPorMetodo;
    resp.POST = { status: 201, corpo: terceiro };
    const r = await enviar(cookie, id);
    resp.POST = undefined;
    expect(r.status).toBe(201);
    expect(r.corpo.certificadoId).toBe(terceiro.id);
  });

  it('ao remover o Prestador, apaga o certificado dele no emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    emissor.responder({ status: 201, corpo: metadados });
    await enviar(cookie, id);
    emissor.recebidas.length = 0;
    const r = await fetch(`${base}/prestadores/${id}`, { method: 'DELETE', headers: { cookie } });
    expect(r.status).toBe(204);
    expect(emissor.recebidas.map((c) => `${c.url}`)).toEqual([`/api/certificados/${metadados.id}`]);
  });

  it('usa o CNPJ do Prestador mesmo que o cliente mande outro', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie, '11222333000181');
    emissor.responder({ status: 201, corpo: metadados });
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(Buffer.from('x'))]), 'c.pfx');
    form.append('senha', SENHA);
    form.append('cnpj', CNPJ);
    const r = await fetch(`${base}/prestadores/${id}/certificado`, { method: 'POST', headers: { cookie }, body: form });
    expect(r.status).toBe(400); // campo estranho é recusado pelo ValidationPipe
    expect(emissor.recebidas).toHaveLength(0);
    expect((await enviar(cookie, id)).status).toBe(201);
    expect(emissor.recebidas[0]!.corpo.toString('latin1')).toContain('11222333000181');
  });

  it.each([
    ['ARQUIVO_OU_SENHA_INVALIDO', 'senha está incorreta'],
    ['CNPJ_DIVERGENTE', 'diferente do CNPJ do Prestador'],
    ['VENCIDO', 'vencido'],
    ['AINDA_NAO_VALIDO', 'ainda não está válido'],
    ['SEM_CHAVE_PRIVADA', 'chave privada'],
    ['CNPJ_NAO_ENCONTRADO', 'identificar o CNPJ'],
  ] as [string, string][])('traduz o 422 %s para português, mantendo o código', async (codigo, trecho) => {
    if (!noAr) return;
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    emissor.responder({ status: 422, corpo: { codigo, mensagem: `texto do emissor com ${SENHA}` } });
    const r = await enviar(cookie, id);
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe(codigo);
    expect(r.corpo.message).toContain(trecho);
    expect(r.texto).not.toContain(SENHA);
    expect((await (await fetch(`${base}/prestadores/${id}`, { headers: { cookie } })).json()) as any).toMatchObject({ certificadoId: null });
  });

  it('emissor fora do ar, com erro ou com token recusado vira 502 sem repassar o corpo', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    for (const status of [500, 401]) {
      emissor.responder({ status, corpo: { codigo: 'ERRO_INTERNO', detalhe: SENHA } });
      const r = await enviar(cookie, id);
      expect(r.status).toBe(502);
      expect(r.texto).not.toContain(SENHA);
    }
    emissor.responder({ status: 201, corpo: { lixo: true } });
    expect((await enviar(cookie, id)).status).toBe(502);
  });

  it('recusa arquivo acima de 64 KB (413), sem arquivo ou sem senha (400), sem chamar o emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    expect((await enviar(cookie, id, { bytes: Buffer.alloc(64 * 1024 + 1, 1) })).status).toBe(413);
    expect((await enviar(cookie, id, { bytes: null })).status).toBe(400);
    expect((await enviar(cookie, id, { senha: null })).status).toBe(400);
    expect((await enviar(cookie, id, { bytes: Buffer.alloc(0) })).status).toBe(400);
    expect(emissor.recebidas).toHaveLength(0);
  });

  it('Prestador de outra conta ou inexistente é 404, sem chamar o emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const dono = await novaConta();
    const id = await novoPrestador(dono);
    const outra = await novaConta();
    expect((await enviar(outra, id)).status).toBe(404);
    expect((await enviar(dono, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect(emissor.recebidas).toHaveLength(0);
  });

  it('nenhum log do Nest contém a senha, o conteúdo do arquivo ou o token', async (ctx) => {
    if (!noAr) ctx.skip();
    const cookie = await novaConta();
    const id = await novoPrestador(cookie);
    logger.linhas.length = 0;
    emissor.responder({ status: 201, corpo: metadados });
    await enviar(cookie, id);
    emissor.responder({ status: 422, corpo: { codigo: 'ARQUIVO_OU_SENHA_INVALIDO', mensagem: SENHA } });
    await enviar(cookie, id);
    emissor.responder({ status: 500, corpo: { detalhe: SENHA } });
    await enviar(cookie, id);
    await enviar(cookie, id, { bytes: Buffer.alloc(64 * 1024 + 1, 1) });
    await enviar(cookie, id, { senha: null });
    const tudo = logger.linhas.join('\n');
    expect(tudo).not.toContain(SENHA);
    expect(tudo).not.toContain('conteudo-pkcs12');
    expect(tudo).not.toContain('token-de-teste');
  });
});
