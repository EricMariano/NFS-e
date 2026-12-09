import { Module } from '@nestjs/common';
import { CalculadorasModule } from '../calculadoras/calculadoras.module.js';
import { PrestadoresModule } from '../prestadores/prestadores.module.js';
import { ServicosModule } from '../servicos/servicos.module.js';
import { SimplesModule } from '../simples/simples.module.js';
import { SimulacoesController } from './simulacoes.controller.js';
import { SimulacoesService } from './simulacoes.service.js';

/** Simulador Simples por dentro × IBS/CBS por fora (F6.2). */
@Module({
  imports: [CalculadorasModule, PrestadoresModule, ServicosModule, SimplesModule],
  controllers: [SimulacoesController],
  providers: [SimulacoesService],
})
export class SimulacoesModule {}
