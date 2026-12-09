import { Module } from '@nestjs/common';
import { CalculadorasModule } from '../calculadoras/calculadoras.module.js';
import { DanfseModule } from '../danfse/danfse.module.js';
import { EmissorModule } from '../emissor/emissor.module.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { SimplesModule } from '../simples/simples.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { DocumentosNotaService } from './documentos.service.js';
import { NotasController } from './notas.controller.js';
import { NotasService } from './notas.service.js';
import { PreviaIbsCbsService } from './previa-ibs-cbs.service.js';

@Module({
  imports: [CalculadorasModule, DanfseModule, EmissorModule, PrestadoresModule, ServicosModule, SimplesModule, TomadoresModule],
  controllers: [NotasController],
  providers: [NotasService, DocumentosNotaService, PreviaIbsCbsService],
  exports: [NotasService],
})
export class NotasModule {}
