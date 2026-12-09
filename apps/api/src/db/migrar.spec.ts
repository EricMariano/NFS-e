import { describe, expect, it } from 'vitest';
import { deveMigrarNoInicio } from './migrar.js';

describe('deveMigrarNoInicio', () => {
  it('padrão: migra em dev, não em produção', () => {
    expect(deveMigrarNoInicio({})).toBe(true);
    expect(deveMigrarNoInicio({ NODE_ENV: 'development' })).toBe(true);
    expect(deveMigrarNoInicio({ NODE_ENV: 'production' })).toBe(false);
  });
  it('DB_MIGRAR_NO_INICIO sobrepõe o padrão', () => {
    expect(deveMigrarNoInicio({ NODE_ENV: 'production', DB_MIGRAR_NO_INICIO: 'true' })).toBe(true);
    expect(deveMigrarNoInicio({ DB_MIGRAR_NO_INICIO: 'false' })).toBe(false);
  });
});
