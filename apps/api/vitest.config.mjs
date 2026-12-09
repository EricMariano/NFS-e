import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC compila os decorators do Nest (esbuild não emite emitDecoratorMetadata).
export default defineConfig({
  test: { include: ['src/**/*.spec.ts'], environment: 'node' },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
