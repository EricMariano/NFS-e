import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CalculadorasModule } from './calculadoras/calculadoras.module.js';
import { DbModule } from './db/db.module.js';
import { SaudeController } from './saude/saude.controller.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DbModule, CalculadorasModule],
  controllers: [SaudeController],
})
export class AppModule {}
