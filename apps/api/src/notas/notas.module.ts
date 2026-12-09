import { Module } from '@nestjs/common';
import { DanfseModule } from '../danfse/danfse.module.js';
import { EmissorModule } from '../emissor/emissor.module.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { DocumentosNotaService } from './documentos.service.js';
import { NotasController } from './notas.controller.js';
import { NotasService } from './notas.service.js';

@Module({
  imports: [DanfseModule, EmissorModule, PrestadoresModule, ServicosModule, TomadoresModule],
  controllers: [NotasController],
  providers: [NotasService, DocumentosNotaService],
  exports: [NotasService],
})
export class NotasModule {}
