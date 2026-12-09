import { Module } from '@nestjs/common';
import { DanfseClient } from './danfse.client.js';

@Module({ providers: [DanfseClient], exports: [DanfseClient] })
export class DanfseModule {}
