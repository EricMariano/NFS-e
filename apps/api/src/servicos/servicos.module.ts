import { Module } from '@nestjs/common';
import { CalculadorasModule } from '../calculadoras/calculadoras.module.js';
import { ClassificacoesService } from './classificacoes.service.js';
import { ServicosApoioController, ServicosController } from './servicos.controller.js';
import { ServicosService } from './servicos.service.js';

/** `ServicosService.garantirServicoConfirmado` é a regra que a emissão (F4) usa. */
@Module({
  imports: [CalculadorasModule],
  controllers: [ServicosApoioController, ServicosController],
  providers: [ServicosService, ClassificacoesService],
  exports: [ServicosService, ClassificacoesService],
})
export class ServicosModule {}
