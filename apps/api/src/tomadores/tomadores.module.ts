import { Module } from '@nestjs/common';
import { TomadoresController } from './tomadores.controller.js';
import { TomadoresService } from './tomadores.service.js';

@Module({ controllers: [TomadoresController], providers: [TomadoresService], exports: [TomadoresService] })
export class TomadoresModule {}
