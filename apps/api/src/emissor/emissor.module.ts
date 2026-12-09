import { Module } from '@nestjs/common';
import { EmissorClient } from './emissor.client.js';

@Module({ providers: [EmissorClient], exports: [EmissorClient] })
export class EmissorModule {}
