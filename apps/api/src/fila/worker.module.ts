import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { CalculadorasModule } from '../calculadoras/calculadoras.module.js';
import { DATABASE_URL_PADRAO, DB, DbModule, type Db } from '../db/db.module.js';
import { EmissorModule } from '../emissor/emissor.module.js';
import { GeradorRecorrencias } from '../recorrencias/gerador.js';
import { RecorrenciasModule } from '../recorrencias/recorrencias.module.js';
import { PreviaIbsCbsService } from '../notas/previa-ibs-cbs.service.js';
import { SimplesModule } from '../simples/simples.module.js';
import { AgendadorRecorrencias } from './agendador-recorrencias.js';
import { CANAL_OUTBOX, NOME_FILA_EMISSAO, lerConfigFila, type ConfigFila, type JobEmissao } from './config.js';
import { ConsumidorEmissao } from './consumidor-emissao.js';
import { OuvinteOutbox } from './ouvinte-outbox.js';
import { ProcessadorEmissao } from './processador-emissao.js';
import { ProcessadorEmissaoNfse } from './processador-emissao.nfse.js';
import { PublicadorOutbox } from './publicador-outbox.js';

const CONFIG_FILA = Symbol('CONFIG_FILA');

/** Dono do ciclo de vida: sobe e derruba publicador, ouvinte, consumidor e fila na ordem certa. */
@Injectable()
export class WorkerRuntime implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(WorkerRuntime.name);
  private readonly fila: Queue<JobEmissao>;
  private readonly publicador: PublicadorOutbox;
  private readonly ouvinte: OuvinteOutbox;
  private readonly consumidor: ConsumidorEmissao;
  private readonly agendador: AgendadorRecorrencias;

  constructor(
    @Inject(CONFIG_FILA) config: ConfigFila,
    @Inject(DB) db: Db,
    processador: ProcessadorEmissao,
    env: ConfigService,
    recorrencias: GeradorRecorrencias,
  ) {
    this.fila = new Queue<JobEmissao>(NOME_FILA_EMISSAO, { connection: config.redis, prefix: config.prefixo });
    this.fila.on('error', (e) => this.log.error(`Fila: ${e.message}`));
    this.publicador = new PublicadorOutbox(db, this.fila, config);
    this.ouvinte = new OuvinteOutbox(env.get<string>('DATABASE_URL') ?? DATABASE_URL_PADRAO, CANAL_OUTBOX, () => this.publicador.acordar());
    this.consumidor = new ConsumidorEmissao(processador, config);
    this.agendador = new AgendadorRecorrencias(recorrencias, config);
  }

  async onModuleInit() {
    await this.consumidor.iniciar();
    this.publicador.iniciar();
    await this.ouvinte.iniciar();
    await this.agendador.iniciar();
    this.log.log('Worker no ar: publicador do outbox, consumidor da fila de emissão e agendador das recorrências.');
  }

  /** Ordem: para de ouvir, para de publicar, termina os jobs em andamento, fecha a fila. O pool fecha depois (DbModule). */
  async onModuleDestroy() {
    await this.agendador.parar();
    await this.ouvinte.parar();
    await this.publicador.parar();
    await this.consumidor.parar();
    await this.fila.close();
    this.log.log('Worker encerrado.');
  }
}

/** Módulo do processo worker (sem HTTP). A API HTTP não importa este módulo. */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DbModule, CalculadorasModule, EmissorModule, SimplesModule, RecorrenciasModule],
  providers: [
    { provide: CONFIG_FILA, useFactory: () => lerConfigFila() },
    PreviaIbsCbsService,
    { provide: ProcessadorEmissao, useClass: ProcessadorEmissaoNfse },
    WorkerRuntime,
  ],
})
export class WorkerModule {}
