import { describe, expect, it } from 'vitest';
import { cookieSeguro } from './cookie.js';

describe('cookieSeguro', () => {
  it('é Secure em produção e não em dev', () => {
    expect(cookieSeguro({ NODE_ENV: 'production' })).toBe(true);
    expect(cookieSeguro({ NODE_ENV: 'development' })).toBe(false);
    expect(cookieSeguro({})).toBe(false);
  });
  it('COOKIE_SECURE sobrepõe o padrão', () => {
    expect(cookieSeguro({ NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toBe(false);
    expect(cookieSeguro({ NODE_ENV: 'development', COOKIE_SECURE: 'true' })).toBe(true);
  });
});
