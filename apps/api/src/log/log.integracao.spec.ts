import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module.js';
import { CalculadoraRegularClient } from '../calculadoras/calculadora-regular.client.js';
import { CalculadoraSimplesClient } from '../calculadoras/calculadora-simples.client.js';
import { configurarApp } from '../configurar-app.js';
import { criarBancoTeste, postgresDisponivel, type BancoTeste } from '../db/banco-teste.js';
import { DB } from '../db/db.module.js';
import { outbox, prestadores } from '../db/schema.js';
import { EmissorClient } from '../emissor/emissor.client.js';
import { ProcessadorEmissaoNfse } from '../fila/processador-emissao.nfse.js';
import { calculadoraFalsa, emissorFalso, emitidaFalsa } from '../fila/servidores-falsos.js';
import type { JobEmissao } from '../fila/config.js';
import { NotasModule } from '../notas/notas.module.js';
import { PreviaIbsCbsService } from '../notas/previa-ibs-cbs.service.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import { SimplesModule } from '../simples/simples.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { comCorrelacao } from './contexto.js';
import { criarPino, definirLog, LoggerNest } from './log.js';

const TEMPO = 30_000;
const SENHA_CONTA = 'Senha-Da-Conta-QWX-777';
const SENHA_CERT = 'Senha-Do-Cert-ZQX-123';
const CONTEUDO_ARQUIVO = 'conteudo-pkcs12-secreto';
const TOKEN_EMISSOR = 'token-emissor-dev';
const nfse = [{ sigla: 'NFS-e', tipo: 91, descricao: 'x' }];
const regularFalsa = {
  classificacoesCbsIbs: async () => [{ codigo: '000001', descricao: 'D', descricaoTratamentoTributario: 'T', exigeGrupoDesoneracao: false, percentualReducaoCbs: '0.0', percentualReducaoIbsUf: '0.0', percentualReducaoIbsMun: '0.0', tiposDfeClassificacao: nfse }],
  nbsLista: async () => [], nbsAplicaveis: async () => [], classificacoesPorNbs: async () => [],
};
let seq = 0;
let seqCnpj = 90_000;
function cnpjNovo(): string {
  const base = `${String(++seqCnpj).padStart(8, '0')}0001`;
  const dv = (d: string) => {
    let soma = 0, peso = 2;
    for (let i = d.length - 1; i >= 0; i--) { soma += (d.charCodeAt(i) - 48) * peso; peso = peso === 9 ? 2 : peso + 1; }
    const r = soma % 11;
    return String(r < 2 ? 0 : 11 - r);
  };
  const d1 = dv(base);
  return base + d1 + dv(base + d1);
}

describe('logs: redação e correlação (integração)', () => {
  let noAr = false;
  let banco: BancoTeste;
  let app: INestApplication;
  let base: string;
  let emissor: Awaited<ReturnType<typeof emissorFalso>>;
  let calculadora: Awaited<ReturnType<typeof calculadoraFalsa>>;
  let processador: ProcessadorEmissaoNfse;
  let linhas: string[] = [];
  const registros = () => linhas.map((l) => JSON.parse(l) as Record<string, any>);

  beforeAll(async () => {
    noAr = await postgresDisponivel();
    if (!noAr) return;
    emissor = await emissorFalso();
    calculadora = await calculadoraFalsa();
    process.env.EMISSOR_URL = emissor.url;
    const config = new ConfigService({ EMISSOR_URL: emissor.url, CALCULADORA_SIMPLES_URL: calculadora.url });
    banco = await criarBancoTeste();
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule, PrestadoresModule, ServicosModule, TomadoresModule, SimplesModule, NotasModule],
    })
      .overrideProvider(CalculadoraRegularClient).useValue(regularFalsa)
      .overrideProvider(CalculadoraSimplesClient).useValue(new CalculadoraSimplesClient(config))
      .useMocker((token) => (token === DB ? banco.db : undefined))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    Logger.overrideLogger(new LoggerNest());
    await app.listen(0);
    base = await app.getUrl();
    processador = new ProcessadorEmissaoNfse(banco.db, new EmissorClient(config), modulo.get(PreviaIbsCbsService), modulo.get(AliquotaEfetivaService));
  });
  afterAll(async () => {
    definirLog(undefined);
    Logger.overrideLogger(['error', 'warn', 'log']);
    delete process.env.EMISSOR_URL;
    await app?.close();
    await banco?.encerrar();
    await emissor?.fechar();
    await calculadora?.fechar();
  });
  beforeEach(() => {
    if (!noAr) return;
    linhas = [];
    definirLog(criarPino({ destino: { write: (l: string) => void linhas.push(l) }, nivel: 'trace' }));
    emissor.limpar();
  });

  async function cadastrar() {
    const r = await fetch(base + '/auth/cadastro', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nomeConta: 'Conta', email: `l${++seq}@exemplo.com`, senha: SENHA_CONTA }),
    });
    return { email: `l${seq}@exemplo.com`, cookie: r.headers.getSetCookie()[0]!.split(';')[0]! };
  }
  const json = (cookie: string, extra: Record<string, string> = {}) => ({ 'content-type': 'application/json', cookie, ...extra });

  async function cenario(cookie: string) {
    const p = await (await fetch(base + '/prestadores', { method: 'POST', headers: json(cookie), body: JSON.stringify({ cnpj: cnpjNovo(), razaoSocial: 'Acme Tecnologia Ltda', codigoMunicipio: '3550308', email: 'a@acme.com', anexoPadrao: 'III', atividadeSnPadrao: 9 }) })).json() as any;
    await banco.db.update(prestadores).set({ certificadoId: 'cert-teste', certificadoTitular: 'ACME', certificadoValidoAte: new Date('2030-01-01T00:00:00Z') }).where(eq(prestadores.id, p.id));
    const s = await (await fetch(base + '/servicos', { method: 'POST', headers: json(cookie), body: JSON.stringify({ prestadorId: p.id, descricao: 'Desenvolvimento de software sob demanda', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000', cIndOp: '100301' }) })).json() as any;
    await fetch(`${base}/servicos/${s.id}/confirmar`, { method: 'POST', headers: json(cookie) });
    const t = await (await fetch(base + '/tomadores', { method: 'POST', headers: json(cookie), body: JSON.stringify({ tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda', endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' } } }) })).json() as any;
    return { prestadorId: p.id as string, servicoId: s.id as string, tomadorId: t.id as string };
  }
  const criarNota = (cookie: string, c: { prestadorId: string; servicoId: string; tomadorId: string }, extra: Record<string, string> = {}) =>
    fetch(base + '/notas', { method: 'POST', headers: json(cookie, extra), body: JSON.stringify({ ...c, competencia: '2026-11-30', valorServico: '1500.00' }) });
  async function enviarCertificado(cookie: string, id: string, extra: Record<string, string> = {}) {
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(Buffer.from(CONTEUDO_ARQUIVO))]), 'c.pfx');
    form.append('senha', SENHA_CERT);
    return fetch(`${base}/prestadores/${id}/certificado`, { method: 'POST', headers: { cookie, ...extra }, body: form });
  }

  it('redação: cadastro, login, upload de certificado e criação de nota não deixam segredo no log', async (ctx) => {
    if (!noAr) ctx.skip();
    const { email, cookie: cookieCadastro } = await cadastrar();
    const valorCookie = cookieCadastro.split('=')[1]!;
    const cookie0 = cookieCadastro;
    const login = await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie0, authorization: 'Bearer abc-segredo' }, body: JSON.stringify({ email, senha: SENHA_CONTA }) });
    expect(login.status).toBeLessThan(300);
    const cookie = login.headers.getSetCookie()[0]!.split(';')[0]!; // o login rotaciona a sessão
    const valorCookieNovo = cookie.split('=')[1]!;
    const c = await cenario(cookie);
    expect((await enviarCertificado(cookie, c.prestadorId)).status).toBe(502); // emissor falso não tem /certificados
    expect((await criarNota(cookie, c)).status).toBe(201);

    const tudo = linhas.join('\n');
    for (const segredo of [SENHA_CONTA, SENHA_CERT, CONTEUDO_ARQUIVO, TOKEN_EMISSOR, valorCookie, valorCookieNovo, 'abc-segredo', '11222333000181']) expect(tudo).not.toContain(segredo);
    const acessos = registros().filter((r) => r.msg === 'requisicao');
    expect(acessos.length).toBeGreaterThanOrEqual(6);
    for (const a of acessos) {
      expect(Object.keys(a).sort()).toEqual(expect.arrayContaining(['metodo', 'rota', 'status', 'duracaoMs', 'correlationId']));
      expect(a).not.toHaveProperty('body');
      expect(a).not.toHaveProperty('headers');
    }
    expect(acessos.find((a) => a.rota === '/prestadores/:id/certificado')).toMatchObject({ metodo: 'POST', status: 502 });
  }, TEMPO);

  it('correlação: o id enviado volta no header, entra nos logs e chega ao emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie } = await cadastrar();
    const c = await cenario(cookie);
    linhas.length = 0;
    emissor.limpar();
    const r = await enviarCertificado(cookie, c.prestadorId, { 'X-Correlation-Id': 'acao-web-123' });
    expect(r.headers.get('x-correlation-id')).toBe('acao-web-123');
    expect(registros().filter((l) => l.msg === 'requisicao').map((l) => l.correlationId)).toEqual(['acao-web-123']);
    const [chamada] = emissor.todas();
    expect(chamada!.caminho).toBe('/api/certificados');
    expect(chamada!.headers['x-correlation-id']).toBe('acao-web-123');
  });

  it('correlação: id inválido é substituído por UUID e sem id a API gera um', async (ctx) => {
    if (!noAr) ctx.skip();
    for (const ruim of ['com espaço', 'a'.repeat(65), 'a_b']) {
      const r = await fetch(base + '/saude', { headers: { 'X-Correlation-Id': ruim } });
      const devolvido = r.headers.get('x-correlation-id')!;
      expect(devolvido).not.toBe(ruim);
      expect(devolvido).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    }
    expect((await fetch(base + '/saude')).headers.get('x-correlation-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('correlação: o id vai no payload do outbox e o processador o usa nas chamadas ao emissor', async (ctx) => {
    if (!noAr) ctx.skip();
    const { cookie } = await cadastrar();
    const c = await cenario(cookie);
    const r = await criarNota(cookie, c, { 'X-Correlation-Id': 'nota-abc-1' });
    const nota = (await r.json()) as { id: string; idDps: string };
    const [o] = await banco.db.select().from(outbox).where(eq(outbox.chaveAgregacao, nota.idDps));
    expect(o!.payload).toMatchObject({ notaId: nota.id, idDps: nota.idDps, correlationId: 'nota-abc-1' });

    // O consumidor põe o id do job no contexto antes de chamar o processador (ver consumidor-emissao.ts).
    const job = o!.payload as JobEmissao;
    emissor.estado.respostas = [emitidaFalsa(nota.idDps)];
    emissor.limpar();
    linhas.length = 0;
    await comCorrelacao(job.correlationId!, () => processador.processar(job));
    expect(emissor.emissoes()).toHaveLength(1);
    for (const req of emissor.todas()) expect(req.headers['x-correlation-id']).toBe('nota-abc-1');
    const doJob = registros().filter((l) => l.correlationId === 'nota-abc-1');
    expect(doJob.length).toBeGreaterThan(0);
  });
});
