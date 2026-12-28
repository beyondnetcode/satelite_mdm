import type { PartyIdentifier, PartyLocation } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { organizationCountry, organizationCountryOf } from './party-policy.ts';

const RUC: PartyIdentifier = {
  identifierId: 'c0000000-0000-4000-8000-000000000001',
  countryCode: 'PE',
  schemeCode: 'PE-RUC',
  value: '20100412447',
  isPrimary: true,
  isCurrent: true,
  validFrom: '2020-01-01',
  validTo: null,
};

/** Sin ubicación propia: el país se deriva del primario (D-1056). */
const derived = (identifiers: readonly PartyIdentifier[]) => ({ identifiers, location: null });

const CHILE: PartyLocation = { countryCode: 'CL', countryName: 'Chile', placeId: null, path: [] };

describe('D-1056: país del socio de negocio sin ubicación propia', () => {
  it('es el del identificador primario vigente', () => {
    expect(organizationCountry(derived([{ ...RUC, isPrimary: false, countryCode: 'CL' }, RUC]))).toBe('PE');
  });

  it('un primario vencido o un no primario no cuentan; sin primario vigente no hay país', () => {
    expect(organizationCountry(derived([{ ...RUC, isCurrent: false }]))).toBeNull();
    expect(organizationCountry(derived([{ ...RUC, isPrimary: false }]))).toBeNull();
    expect(organizationCountry(derived([]))).toBeNull();
  });
});

describe('D-1057: con ubicación propia, el país sale de location.countryCode', () => {
  it('manda sobre el del primario y dice de dónde sale', () => {
    expect(organizationCountryOf({ identifiers: [RUC], location: CHILE })).toEqual({ code: 'CL', origin: 'location' });
    expect(organizationCountryOf(derived([RUC]))).toEqual({ code: 'PE', origin: 'identifier' });
  });

  it('con ubicación y sin identificadores, también hay país', () => {
    expect(organizationCountry({ identifiers: [], location: CHILE })).toBe('CL');
  });
});
