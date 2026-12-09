import { Module } from '@nestjs/common';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { AliquotaEfetivaService } from './aliquota-efetiva.service.js';
import { MovimentosService } from './movimentos.service.js';
import { SimplesController } from './simples.controller.js';

/** Receita, folha e conferência com o DAS (F3.3). Exporta `AliquotaEfetivaService` para a emissão (F4.3) e o simulador (F6.2). */
@Module({
  imports: [PrestadoresModule],
  controllers: [SimplesController],
  providers: [MovimentosService, AliquotaEfetivaService],
  exports: [AliquotaEfetivaService],
})
export class SimplesModule {}
