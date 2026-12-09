import { Module } from '@nestjs/common';
import { NotasModule } from '../notas/notas.module.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { GeradorRecorrencias } from './gerador.js';
import { RecorrenciasController } from './recorrencias.controller.js';
import { RecorrenciasService } from './recorrencias.service.js';

/** O gerador é exportado para o worker (agendador diário); só a API expõe o CRUD. */
@Module({
  imports: [NotasModule, PrestadoresModule, ServicosModule, TomadoresModule],
  controllers: [RecorrenciasController],
  providers: [RecorrenciasService, GeradorRecorrencias],
  exports: [GeradorRecorrencias],
})
export class RecorrenciasModule {}
