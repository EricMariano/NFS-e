import { Module } from '@nestjs/common';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { TomadoresModule } from '../tomadores/tomadores.module.js';
import { NotasController } from './notas.controller.js';
import { NotasService } from './notas.service.js';

@Module({
  imports: [PrestadoresModule, ServicosModule, TomadoresModule],
  controllers: [NotasController],
  providers: [NotasService],
  exports: [NotasService],
})
export class NotasModule {}
