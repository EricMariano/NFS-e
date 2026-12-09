import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { Queue } from 'bullmq';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AgendadorRecorrencias } from './agendador-recorrencias.js';
import { CRON_RECORRENCIAS_PADRAO, FUSO_RECORRENCIAS, ID_AGENDADOR_RECORRENCIAS, NOME_FILA_RECORRENCIAS, lerConfigFila } from './config.js';

const config = lerConfigFila();

/** True se o Redis responde PING (conexão TCP crua; pula os testes se não). */
function redisDisponivel(): Promise<boolean> {
  const { host, port } = config.redis as { host: string; port: number };
  return new Promise((resolve) => {
    const sock = connect({ host, port });
    const fim = (ok: boolean) => { sock.destroy(); resolve(ok); };
    sock.setTimeout(1500, () => fim(false));
    sock.on('error', () => fim(false));
    sock.on('connect', () => sock.write('PING\r\n'));
    sock.on('data', (d) => fim(d.toString().startsWith('+PONG')));
  });
}

const esperar = async (cond: () => boolean, ms = 8000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

describe('agendador das recorrências (Redis)', () => {
  let noAr = false;
  let prefixo = '';
  const abertos: AgendadorRecorrencias[] = [];

  beforeAll(async () => {
    noAr = await redisDisponivel();
  });
  afterEach(async () => {
    for (const a of abertos.splice(0)) await a.parar().catch(() => undefined);
    if (prefixo) {
      const q = new Queue(NOME_FILA_RECORRENCIAS, { connection: config.redis, prefix: prefixo });
      await q.obliterate({ force: true }).catch(() => undefined);
      await q.close();
    }
  });

  async function subir(cron: string, gerar: () => Promise<unknown>) {
    prefixo = `teste-${randomBytes(6).toString('hex')}`;
    const a = new AgendadorRecorrencias({ gerar }, { redis: config.redis, prefixo, recorrenciasCron: cron });
    abertos.push(a);
    await a.iniciar();
    return a;
  }
  const agendadores = async () => {
    const q = new Queue(NOME_FILA_RECORRENCIAS, { connection: config.redis, prefix: prefixo });
    try {
      return await q.getJobSchedulers();
    } finally {
      await q.close();
    }
  };

  it('registra o job scheduler com o cron e o fuso certos e roda o gerador ao subir', async (ctx) => {
    if (!noAr) ctx.skip();
    let chamadas = 0;
    await subir(CRON_RECORRENCIAS_PADRAO, async () => { chamadas++; });
    const lista = await agendadores();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ key: ID_AGENDADOR_RECORRENCIAS, pattern: '0 8 * * *', tz: FUSO_RECORRENCIAS });
    // recuperação de dias perdidos: uma execução ao subir
    expect(await esperar(() => chamadas >= 1)).toBe(true);
  });

  it('respeita o cron configurado e subir de novo não duplica o agendamento', async (ctx) => {
    if (!noAr) ctx.skip();
    const a = await subir('30 6 * * *', async () => undefined);
    const outro = new AgendadorRecorrencias({ gerar: async () => undefined }, { redis: config.redis, prefixo, recorrenciasCron: '30 6 * * *' });
    abertos.push(outro);
    await outro.iniciar();
    const lista = await agendadores();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ pattern: '30 6 * * *', tz: 'America/Sao_Paulo' });
    await a.parar();
  });
});
