import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC compila os decorators do Nest (esbuild não emite emitDecoratorMetadata).
export default defineConfig({
  test: { include: ['src/**/*.spec.ts'], environment: 'node',
    // Os testes criam muitas contas do mesmo IP; os limites reais são testados com opções explícitas.
    env: { RATE_LIMIT_LOGIN_MAX: '100000', RATE_LIMIT_CADASTRO_MAX: '100000', RATE_LIMIT_CERTIFICADO_MAX: '100000' } },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
