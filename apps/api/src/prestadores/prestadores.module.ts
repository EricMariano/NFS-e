import { Module } from '@nestjs/common';
import { EmissorModule } from '../emissor/emissor.module.js';
import { PrestadoresController } from './prestadores.controller.js';
import { PrestadoresService } from './prestadores.service.js';

@Module({ imports: [EmissorModule], controllers: [PrestadoresController], providers: [PrestadoresService], exports: [PrestadoresService] })
export class PrestadoresModule {}
