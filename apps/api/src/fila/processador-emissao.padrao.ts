import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';
import { notas } from '../db/schema.js';
import type { JobEmissao } from './config.js';
import { ProcessadorEmissao } from './processador-emissao.js';

/** Só registra o job e marca a nota como `processando`. Usado nos testes da fila; o worker usa o `ProcessadorEmissaoNfse` (F4.3). */
@Injectable()
export class ProcessadorEmissaoPadrao extends ProcessadorEmissao {
  private readonly log = new Logger(ProcessadorEmissaoPadrao.name);

  constructor(@Inject(DB) private readonly db: Db) {
    super();
  }

  async processar(job: JobEmissao): Promise<void> {
    this.log.log(`Job recebido: ${job.idDps} (nota ${job.notaId})`);
    // Só avança enfileirada → processando; nunca regride uma nota já emitida ou rejeitada.
    await this.db
      .update(notas)
      .set({ status: 'processando', atualizadoEm: new Date() })
      .where(and(eq(notas.id, job.notaId), eq(notas.status, 'enfileirada')));
  }
}
