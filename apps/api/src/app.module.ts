import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { CalculadorasModule } from './calculadoras/calculadoras.module.js';
import { DbModule } from './db/db.module.js';
import { NotasModule } from './notas/notas.module.js';
import { PrestadoresModule } from './prestadores/prestadores.module.js';
import { RecorrenciasModule } from './recorrencias/recorrencias.module.js';
import { SimulacoesModule } from './simulacoes/simulacoes.module.js';
import { SimplesModule } from './simples/simples.module.js';
import { ServicosModule } from './servicos/servicos.module.js';
import { TomadoresModule } from './tomadores/tomadores.module.js';
import { SaudeController } from './saude/saude.controller.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DbModule, AuthModule, CalculadorasModule, PrestadoresModule, ServicosModule, TomadoresModule, NotasModule, RecorrenciasModule, SimplesModule, SimulacoesModule],
  controllers: [SaudeController],
})
export class AppModule {}
