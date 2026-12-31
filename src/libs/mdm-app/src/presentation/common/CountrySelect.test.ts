import type { CountrySummary } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { countryChoices, sortCountries } from './CountrySelect.tsx';

function country(alpha2: string, officialName: string, extra: Partial<CountrySummary> = {}): CountrySummary {
  return { placeId: `90000000-0000-4000-8000-${alpha2.charCodeAt(0)}${alpha2.charCodeAt(1)}`.padEnd(36, '0'), alpha2, alpha3: `${alpha2}X`, numeric: '000', officialName, englishName: null, status: 'Active', levelCount: 0, version: 1, ...extra };
}

const COUNTRIES = [country('CL', 'Chile', { englishName: 'Chile' }), country('PE', 'Perú', { englishName: 'Peru' }), country('EC', 'Ecuador'), country('XX', 'País antiguo', { status: 'Inactive' })];

describe('opciones del selector de país (G-759)', () => {
  it('ofrece los países activos de Geografía con su nombre en español: el del tenant primero y el resto por nombre (G-780)', () => {
    expect(countryChoices(COUNTRIES, '', 'PE')).toEqual([
      { id: 'PE', name: 'Perú' },
      { id: 'CL', name: 'Chile' },
      { id: 'EC', name: 'Ecuador' },
    ]);
    const unordered = [country('PE', 'Perú'), country('ES', 'Ñandú'), country('AR', 'Argentina'), country('ZW', 'Zimbabue'), country('CO', 'Colombia')];
    expect(sortCountries(unordered, 'PE').map((item) => item.alpha2)).toEqual(['PE', 'AR', 'CO', 'ES', 'ZW']);
  });

  it('con un tenant de otro país, el suyo va primero y Perú queda por su nombre (G-776)', () => {
    expect(countryChoices(COUNTRIES, '', 'EC').map((option) => option.id)).toEqual(['EC', 'CL', 'PE']);
    // Un país que Geografía no tiene no altera el orden por nombre.
    expect(sortCountries(COUNTRIES, 'QQ').map((item) => item.alpha2)).toEqual(['CL', 'EC', 'XX', 'PE']);
  });

  it('el país ya elegido figura una sola vez y no desaparece: ni si está inactivo, ni si Geografía no lo conoce', () => {
    expect(countryChoices(COUNTRIES, 'PE', 'PE').map((option) => option.id)).toEqual(['PE', 'CL', 'EC']);
    expect(countryChoices(COUNTRIES, 'XX', 'PE')[0]).toEqual({ id: 'XX', name: 'País antiguo' });
    expect(countryChoices(COUNTRIES, 'ZZ', 'PE')[0]).toEqual({ id: 'ZZ', name: 'ZZ' });
  });
});
