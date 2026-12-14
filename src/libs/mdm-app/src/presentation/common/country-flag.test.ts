import { describe, expect, it } from 'vitest';
import { countryFlag } from './country-flag.ts';

describe('countryFlag', () => {
  it('compone la bandera con los indicadores regionales del alfa-2', () => {
    expect(countryFlag('PE')).toBe('🇵🇪');
    expect(countryFlag('CL')).toBe('🇨🇱');
  });

  it('sin un alfa-2 en mayúsculas no hay bandera', () => {
    expect(countryFlag('')).toBe('');
    expect(countryFlag('pe')).toBe('');
    expect(countryFlag('PER')).toBe('');
  });
});
