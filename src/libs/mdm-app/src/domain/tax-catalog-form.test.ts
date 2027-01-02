import type { DetractionCode, TaxAffectationType } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  draftFromRow,
  emptyTaxCatalogDraft,
  hasErrors,
  parseRate,
  ratesOverlap,
  taxCatalogState,
  toChangeDetraction,
  toCreateAffectation,
  toggleOf,
  validateTaxCatalogDraft,
} from './tax-catalog-form.ts';

/** Catálogos tributarios en la interfaz (UI-MDM-003 §7, API-MDM-004 0.10.0 §3.10). */

const PE10: TaxAffectationType = {
  code: 'PE-10',
  name: 'Gravado – Operación onerosa',
  description: null,
  isActive: true,
  version: 1,
  countryCode: 'PE',
  officialCode: '10',
  seeded: true,
  firstActivatedAt: null,
  firstActivatedBy: null,
  verifiedAt: null,
  verifiedBy: null,
};

const PE037: DetractionCode = {
  ...PE10,
  code: 'PE-037',
  name: 'Demás servicios gravados con el IGV',
  officialCode: '037',
  ratePercent: 12,
  rates: [{ ratePercent: 12, validFrom: '2018-04-01', validTo: null }],
};

const rules = { creating: true, kind: 'affectation' as const, takenCodes: ['PE-10'] };

describe('estado visible y acción de estado', () => {
  it('activo con «Sin verificar» si es de la carga inicial; una fila sembrada e inactiva fue desactivada', () => {
    expect(taxCatalogState(PE10)).toEqual({ kind: 'active', unverified: true });
    expect(taxCatalogState({ ...PE10, seeded: false })).toEqual({ kind: 'active', unverified: false });
    expect(taxCatalogState({ ...PE10, firstActivatedAt: '2026-12-31T15:00:00.000Z' })).toEqual({ kind: 'active', unverified: true });
    expect(taxCatalogState({ ...PE10, verifiedAt: '2027-01-02T15:00:00.000Z', verifiedBy: 'carmen.rios' })).toEqual({ kind: 'active', unverified: false });
    expect(taxCatalogState({ ...PE10, isActive: false })).toEqual({ kind: 'inactive' });
    expect(taxCatalogState({ ...PE10, isActive: false, seeded: false })).toEqual({ kind: 'unactivated' });
    expect(taxCatalogState({ ...PE10, isActive: false, seeded: false, firstActivatedAt: '2026-11-04T15:00:00.000+00:00' })).toEqual({ kind: 'inactive' });
    expect(toggleOf(PE10)).toBe('deactivate');
    expect(toggleOf({ ...PE10, isActive: false, seeded: false })).toBe('activate');
    expect(toggleOf({ ...PE10, isActive: false })).toBe('reactivate');
  });
});

describe('formulario', () => {
  it('el alta empieza con el país como prefijo y exige país, código del país, oficial y nombre', () => {
    const empty = emptyTaxCatalogDraft('PE');
    expect(empty.code).toBe('PE-');
    const errors = validateTaxCatalogDraft(empty, rules);
    expect(errors.fields).toMatchObject({ code: { kind: 'required' }, officialCode: { kind: 'required' }, name: { kind: 'required' } });
    expect(validateTaxCatalogDraft({ ...empty, code: 'CL-20', officialCode: '20', name: 'X' }, rules).fields.code).toEqual({ kind: 'code_format' });
    expect(validateTaxCatalogDraft({ ...empty, code: 'pe-10', officialCode: '10', name: 'X' }, rules).fields.code).toEqual({ kind: 'taken' });
    expect(validateTaxCatalogDraft({ ...empty, code: 'PE-20', officialCode: '2-0', name: 'X' }, rules).fields.officialCode).toEqual({ kind: 'official_format' });
    const valid = { ...empty, code: ' pe-20 ', officialCode: ' 20 ', name: ' Exonerado ' };
    expect(hasErrors(validateTaxCatalogDraft(valid, rules))).toBe(false);
    expect(toCreateAffectation(valid)).toEqual({ code: 'PE-20', countryCode: 'PE', officialCode: '20', name: 'Exonerado' });
  });

  it('la edición no valida la clave: solo nombre y, en la detracción, los tramos', () => {
    const draft = draftFromRow(PE037);
    expect(draft.rates).toEqual([{ ratePercent: '12', validFrom: '2018-04-01', validTo: '' }]);
    expect(hasErrors(validateTaxCatalogDraft(draft, { creating: false, kind: 'detraction', takenCodes: ['PE-037'] }))).toBe(false);
  });

  it('cada tramo: tasa de 0 a 100 con dos decimales (admite coma), fechas válidas y ordenadas; sin solape entre tramos', () => {
    expect(parseRate('12')).toBe(12);
    expect(parseRate('4,5')).toBe(4.5);
    expect(parseRate('12.345')).toBeNull();
    expect(parseRate('101')).toBeNull();
    const detraction = { creating: false, kind: 'detraction' as const, takenCodes: [] };
    const base = draftFromRow(PE037);
    const bad = validateTaxCatalogDraft({ ...base, rates: [{ ratePercent: 'x', validFrom: '', validTo: '' }, { ratePercent: '10', validFrom: '2026-02-01', validTo: '2026-01-01' }] }, detraction);
    expect(bad.rates.get(0)).toEqual({ ratePercent: { kind: 'rate_format' }, validFrom: { kind: 'required' } });
    expect(bad.rates.get(1)).toEqual({ validTo: { kind: 'before' } });
    const overlapping = [
      { ratePercent: '12', validFrom: '2018-04-01', validTo: '' },
      { ratePercent: '4', validFrom: '2026-12-01', validTo: '' },
    ];
    expect(ratesOverlap(overlapping)).toBe(true);
    expect(validateTaxCatalogDraft({ ...base, rates: overlapping }, detraction).fields.rates).toEqual({ kind: 'overlap' });
    const chained = [
      { ratePercent: '4', validFrom: '2026-12-01', validTo: '' },
      { ratePercent: '12', validFrom: '2018-04-01', validTo: '2026-11-30' },
    ];
    expect(ratesOverlap(chained)).toBe(false);
    expect(toChangeDetraction('PE-037', { ...base, rates: chained }).rates.map((rate) => rate.validFrom)).toEqual(['2018-04-01', '2026-12-01']);
  });
});
