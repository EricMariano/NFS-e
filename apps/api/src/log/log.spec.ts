import { describe, expect, it } from 'vitest';
import { cabecalhosCorrelacao, comCorrelacao, normalizarCorrelacao } from './contexto.js';
import { criarPino, LoggerNest, definirLog, mascararDocumento } from './log.js';

function captura() {
  const linhas: string[] = [];
  return { linhas, destino: { write: (l: string) => void linhas.push(l) } };
}

describe('log', () => {
  it('normalizarCorrelacao aceita [A-Za-z0-9-]{1,64} e troca o resto por UUID', () => {
    expect(normalizarCorrelacao('abc-123')).toBe('abc-123');
    for (const ruim of ['', 'a b', 'a'.repeat(65), 'x\r\ny: z', '<script>', undefined, 42]) {
      expect(normalizarCorrelacao(ruim)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    }
  });

  it('cabecalhosCorrelacao só tem valor dentro do contexto', () => {
    expect(cabecalhosCorrelacao()).toEqual({});
    expect(comCorrelacao('id-1', () => cabecalhosCorrelacao())).toEqual({ 'X-Correlation-Id': 'id-1' });
  });

  it('redige headers e campos sensíveis em qualquer profundidade', () => {
    const c = captura();
    const log = criarPino({ destino: c.destino, nivel: 'info' });
    log.info({
      headers: { cookie: 'sid=SEGREDO', authorization: 'Bearer SEGREDO', 'x-emissor-token': 'SEGREDO', 'set-cookie': ['SEGREDO'] },
      senha: 'SEGREDO', password: 'SEGREDO', arquivo: 'SEGREDO', pkcs12: 'SEGREDO', token: 'SEGREDO',
      req: { headers: { Cookie: 'SEGREDO' }, body: { senha: 'SEGREDO' } },
      a: { b: { c: { senha: 'SEGREDO' } } },
      ok: 'visivel',
    }, 'teste');
    expect(c.linhas.join('')).not.toContain('SEGREDO');
    expect(c.linhas.join('')).toContain('visivel');
  });

  it('inclui o correlationId do contexto em cada linha', () => {
    const c = captura();
    const log = criarPino({ destino: c.destino, nivel: 'info' });
    comCorrelacao('corr-9', () => log.info('x'));
    log.info('y');
    expect(JSON.parse(c.linhas[0]!).correlationId).toBe('corr-9');
    expect(JSON.parse(c.linhas[1]!).correlationId).toBeUndefined();
  });

  it('o adaptador do Nest leva contexto e nível, e não vaza a mensagem de um Error', () => {
    const c = captura();
    definirLog(criarPino({ destino: c.destino, nivel: 'info' }));
    try {
      const l = new LoggerNest();
      l.log('olá', 'Ctx');
      l.error(new Error('insert ... params: SEGREDO'), undefined, 'Ctx');
    } finally {
      definirLog(undefined);
    }
    expect(JSON.parse(c.linhas[0]!)).toMatchObject({ msg: 'olá', contexto: 'Ctx', level: 30 });
    expect(c.linhas.join('')).not.toContain('SEGREDO');
  });

  it('mascara documentos', () => {
    expect(mascararDocumento('11222333000181')).toBe('************81');
    expect(mascararDocumento(null)).toBe('');
  });
});
