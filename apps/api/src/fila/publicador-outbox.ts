import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/db.module.js';
import { JOB_EMITIR_NFSE, OPCOES_JOB_EMISSAO, type JobEmissao } from './config.js';

/** Tipo do evento do outbox que vira job de emissão (o mesmo gravado por `NotasService`). */
const TIPO_EMITIR_NFSE = 'emitir_nfse';

type LinhaOutbox = { id: string; chave_agregacao: string; payload: JobEmissao };

/**
 * Lê as linhas não publicadas do outbox, enfileira com `jobId` = Id da DPS e marca
 * `publicado_em`. Vale "pelo menos uma vez": se o processo cair entre o `add` e o commit,
 * a linha é republicada, mas o BullMQ ignora o jobId repetido. `FOR UPDATE SKIP LOCKED`
 * deixa várias instâncias trabalharem sem publicar a mesma linha duas vezes.
 */
export class PublicadorOutbox {
  private readonly log = new Logger(PublicadorOutbox.name);
  private parado = true;
  private laco?: Promise<void>;
  private acordarEspera?: () => void;
  private acordado = false;

  constructor(
    private readonly db: Db,
    private readonly fila: Pick<Queue<JobEmissao>, 'add'>,
    private readonly opcoes: { intervaloMs: number; lote: number },
  ) {}

  /** Publica um lote e devolve quantas linhas foram publicadas. Falha ao enfileirar não derruba: grava o erro e para o lote. */
  async publicarPendentes(): Promise<number> {
    return this.db.transaction(async (tx) => {
      const r = await tx.execute<LinhaOutbox>(sql`
        select id, chave_agregacao, payload from outbox
        where publicado_em is null and tipo = ${TIPO_EMITIR_NFSE}
        order by id limit ${this.opcoes.lote}
        for update skip locked`);
      let publicadas = 0;
      for (const linha of r.rows) {
        try {
          await this.fila.add(JOB_EMITIR_NFSE, linha.payload, { ...OPCOES_JOB_EMISSAO, jobId: linha.chave_agregacao });
          await tx.execute(sql`update outbox set publicado_em = now(), ultimo_erro = null where id = ${linha.id}`);
          publicadas++;
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          await tx.execute(sql`update outbox set tentativas = tentativas + 1, ultimo_erro = ${msg.slice(0, 1000)} where id = ${linha.id}`);
          this.log.warn(`Falha ao enfileirar ${linha.chave_agregacao}: ${msg}`);
          break; // Redis fora do ar: tenta de novo no próximo ciclo, na ordem
        }
      }
      return publicadas;
    });
  }

  /** Inicia o laço: publica, dorme até o intervalo ou até `acordar()`, repete. */
  iniciar() {
    if (!this.parado) return;
    this.parado = false;
    this.laco = this.rodar();
  }

  /** Interrompe o sono e publica já. Chamado quando a API avisa por NOTIFY. */
  acordar() {
    this.acordado = true;
    this.acordarEspera?.();
  }

  /** Para o laço e espera o ciclo em andamento terminar. */
  async parar() {
    this.parado = true;
    this.acordarEspera?.();
    await this.laco;
  }

  private async rodar() {
    while (!this.parado) {
      let cheio = false;
      try {
        cheio = (await this.publicarPendentes()) >= this.opcoes.lote;
      } catch (e) {
        this.log.error(`Ciclo do publicador falhou: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (cheio || this.acordado) {
        this.acordado = false;
        continue;
      }
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, this.opcoes.intervaloMs);
        this.acordarEspera = () => {
          clearTimeout(t);
          resolve();
        };
      });
      this.acordarEspera = undefined;
      this.acordado = false;
    }
  }
}
