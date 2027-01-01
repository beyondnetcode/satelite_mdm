import type { Currency } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { currencyIssues, draftOfCurrency, isCurrencyDraftDirty, toRegisterCurrencyRequest } from './currency-form.ts';

const SOL: Currency = { code: 'PEN', numericCode: '604', name: 'Sol', minorUnits: 2, isActive: true, version: 1 };
const BALBOA: Currency = { ...SOL, code: 'PAB', numericCode: '590', name: 'Balboa', isActive: false };
const ALL = [SOL, BALBOA];
const POUND = { code: ' gbp ', name: ' Libra esterlina ', numericCode: '826', minorUnits: '2' };

describe('formulario de una moneda (RS-05 y RS-06)', () => {
  it('un alta vacía pide los cuatro datos', () => {
    expect(currencyIssues(draftOfCurrency(null), null, ALL)).toEqual({ code: 'required', name: 'required', numericCode: 'required', minorUnits: 'required' });
  });

  it('comprueba la forma y que nadie más, ni una desactivada, tenga esos códigos', () => {
    expect(currencyIssues(POUND, null, ALL)).toEqual({});
    expect(currencyIssues({ ...POUND, code: 'GB', numericCode: '82A', name: 'x'.repeat(201) }, null, ALL)).toEqual({ code: 'format', numericCode: 'format', name: 'too_long' });
    expect(currencyIssues({ ...POUND, code: 'pab', numericCode: '590' }, null, ALL)).toEqual({ code: 'taken', numericCode: 'taken' });
  });

  it('al editar no se compara consigo misma', () => {
    expect(currencyIssues(draftOfCurrency(SOL), SOL, ALL)).toEqual({});
    expect(currencyIssues({ ...draftOfCurrency(SOL), numericCode: '590' }, SOL, ALL)).toEqual({ numericCode: 'taken' });
  });

  it('envía el código en mayúsculas, los textos sin espacios y los decimales como número', () => {
    expect(toRegisterCurrencyRequest(POUND)).toEqual({ code: 'GBP', name: 'Libra esterlina', numericCode: '826', minorUnits: 2 });
  });

  it('sabe si hay cambios sin guardar', () => {
    const initial = draftOfCurrency(SOL);
    expect(isCurrencyDraftDirty(initial, { ...initial })).toBe(false);
    expect(isCurrencyDraftDirty(initial, { ...initial, minorUnits: '0' })).toBe(true);
  });
});
