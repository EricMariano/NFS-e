import { Module } from '@nestjs/common';
import { CalculadoraRegularClient } from './calculadora-regular.client.js';
import { CalculadoraSimplesClient } from './calculadora-simples.client.js';
import { CalculosController } from './calculos.controller.js';

@Module({
  controllers: [CalculosController],
  providers: [CalculadoraSimplesClient, CalculadoraRegularClient],
  exports: [CalculadoraSimplesClient, CalculadoraRegularClient],
})
export class CalculadorasModule {}
