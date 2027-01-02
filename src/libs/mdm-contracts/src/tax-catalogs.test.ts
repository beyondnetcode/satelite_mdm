import { describe, expect, it } from 'vitest';
import { parseOrNull } from './parse.ts';
import { parseProblemDetails } from './problem.ts';
import { parseDetractionCode, parseTaxAffectationType } from './services.ts';
import { detractionRateOn, isTaxCatalogCodeOf, normalizeTaxCatalogCode, parseTaxCatalogCreatedResponse } from './tax-catalogs.ts';

/** Catálogos tributarios por país (API-MDM-004 0.10.0 §3.10, SC-16 a SC-25). */

const PE027 = {
  code: 'PE-027',
  name: 'Servicio de transporte de carga',
  isActive: true,
  version: 2,
  countryCode: 'PE',
  officialCode: '027',
  seeded: true,
  firstActivatedAt: null,
  firstActivatedBy: null,
  createdAt: '2026-10-29T00:00:00.000+00:00',
  createdBy: 'mdm-seed',
  updatedAt: '2026-10-29T00:00:00.000+00:00',
  updatedBy: 'mdm-seed',
  ratePercent: 12,
  rates: [{ ratePercent: 12, validFrom: '2018-04-01', validTo: null }],
};

describe('catálogos tributarios (0.10.0)', () => {
  it('el código se normaliza con recorte y mayúsculas y debe empezar por el país', () => {
    expect(normalizeTaxCatalogCode(' pe-10 ')).toBe('PE-10');
    expect(isTaxCatalogCodeOf('PE-10', 'PE')).toBe(true);
    expect(isTaxCatalogCodeOf('CL-10', 'PE')).toBe(false);
    expect(isTaxCatalogCodeOf('PE-', 'PE')).toBe(false);
    expect(isTaxCatalogCodeOf('PE 10', 'PE')).toBe(false);
  });

  it('la tasa de un día es la del tramo que lo cubre, o null', () => {
    const rates = [
      { ratePercent: 10, validFrom: '2018-04-01', validTo: '2026-11-30' },
      { ratePercent: 4, validFrom: '2026-12-01', validTo: null },
    ];
    expect(detractionRateOn(rates, '2026-11-30')).toBe(10);
    expect(detractionRateOn(rates, '2026-12-01')).toBe(4);
    expect(detractionRateOn(rates, '2017-12-31')).toBeNull();
  });

  it('lee la ficha nueva y, con tolerancia, la respuesta anterior a la 0.10.0 sin ficha ni tramos', () => {
    expect(parseOrNull(parseDetractionCode, PE027)).toMatchObject({ seeded: true, rates: [{ validFrom: '2018-04-01' }] });
    const legacy = Object.fromEntries(Object.entries(PE027).filter(([field]) => !['seeded', 'firstActivatedAt', 'firstActivatedBy', 'rates'].includes(field)));
    expect(parseOrNull(parseDetractionCode, legacy)).toMatchObject({ seeded: false, firstActivatedAt: null, rates: [] });
    expect(parseOrNull(parseDetractionCode, { ...PE027, rates: [{ ratePercent: 120, validFrom: '2018-04-01', validTo: null }] })).toBeNull();
    expect(parseOrNull(parseTaxAffectationType, { ...legacy, code: 'PE-10', officialCode: '10' })).toMatchObject({ seeded: false });
    expect(parseOrNull(parseDetractionCode, PE027)).toMatchObject({ verifiedAt: null, verifiedBy: null });
    const verified = { verifiedAt: '2027-01-02T15:00:00.000+00:00', verifiedBy: 'carmen.rios' };
    expect(parseOrNull(parseDetractionCode, { ...PE027, ...verified })).toMatchObject(verified);
    expect(parseOrNull(parseTaxCatalogCreatedResponse, { countryCode: 'PE', code: 'PE-10', version: 1 })).toEqual({ countryCode: 'PE', code: 'PE-10', version: 1 });
  });

  it('los code de error del contrato son conocidos', () => {
    for (const [status, code] of [
      [409, 'tax_affectation_type.code_not_unique'],
      [422, 'detraction_code.rates_overlap'],
      [422, 'detraction_code.rate_invalid'],
      [409, 'detraction_code.already_inactive'],
      [409, 'tax_affectation_type.already_verified'],
      [409, 'detraction_code.already_verified'],
    ] as const) {
      expect(parseProblemDetails({ status, code, title: 'x' })?.code).toBe(code);
    }
  });
});
