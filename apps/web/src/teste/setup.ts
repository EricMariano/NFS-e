import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// O Request do Node não resolve URL relativa (no navegador, resolve contra a página).
const RequestNode = globalThis.Request;
globalThis.Request = class extends RequestNode {
  constructor(entrada: RequestInfo | URL, init?: RequestInit) {
    super(typeof entrada === 'string' && entrada.startsWith('/') ? `http://localhost${entrada}` : entrada, init);
  }
} as typeof Request;
