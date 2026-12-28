import { UNITS_OF_MEASURE } from '@mdm/mock';
import { describe, expect, it } from 'vitest';
import { draftOfSettings, settingsIssues, settingsSample, toCountrySettingsInput } from './country-settings-form.ts';
import { convert, equivalenceOf, isUsualIn } from './unit-measure.ts';

const unit = (code: string) => UNITS_OF_MEASURE.find((item) => item.code === code)!;
const plain = (value: string): string => value.replaceAll(/\s/g, ' ');

describe('Unidades métricas e imperiales (D-068)', () => {
  it('escribe la equivalencia exacta con los separadores de quien mira', () => {
    expect(equivalenceOf(unit('POUND'), 'en-US')).toBe('0.45359237 kg');
    expect(equivalenceOf(unit('POUND'), 'es-CL')).toBe('0,45359237 kg');
    expect(equivalenceOf(unit('TRIP'), 'es-PE')).toBeNull();
  });

  it('convierte solo entre unidades de la misma magnitud', () => {
    expect(convert(1, unit('TONNE'), unit('POUND'))).toBeCloseTo(2204.6226, 3);
    expect(convert(1, unit('MILE'), unit('KILOMETER'))).toBeCloseTo(1.609344, 9);
    expect(convert(1, unit('POUND'), unit('MILE'))).toBeNull();
    expect(convert(1, unit('TRIP'), unit('CONTAINER'))).toBeNull();
  });

  it('una hora es de uso en todos los países; una libra, donde se mide en imperial', () => {
    expect(isUsualIn(unit('HOUR'), 'imperial')).toBe(true);
    expect(isUsualIn(unit('POUND'), 'metric')).toBe(false);
  });
});

describe('Configuración regional de un país (D-068)', () => {
  it('sin declarar no supone un país: pide moneda, zona y formato', () => {
    expect(settingsIssues(draftOfSettings(null))).toEqual({ currency: 'required', timeZone: 'required', formatLocale: 'required' });
  });

  it('la moneda y la zona principales van primero y no se repiten', () => {
    const input = toCountrySettingsInput({ ...draftOfSettings(null), currency: 'CLP', otherCurrencies: ['USD', 'CLP'], timeZone: 'America/Santiago', otherTimeZones: ['Pacific/Easter'], formatLocale: ' es-cl ' });
    expect(input).toMatchObject({ currencyCodes: ['CLP', 'USD'], timeZones: ['America/Santiago', 'Pacific/Easter'], formatLocale: 'es-CL' });
  });

  it('rechaza un formato que no es una etiqueta BCP 47', () => {
    expect(settingsIssues({ ...draftOfSettings(null), currency: 'CLP', timeZone: 'America/Santiago', formatLocale: 'chile!' })).toEqual({ formatLocale: 'locale' });
  });

  it('la muestra usa los decimales de la moneda y la hora del país', () => {
    const at = new Date('2026-12-17T03:00:00Z');
    const base = { ...toCountrySettingsInput({ ...draftOfSettings(null), currency: 'USD', timeZone: 'America/New_York', formatLocale: 'en-US' }), clockCycle: 'h12' as const };
    expect(plain(settingsSample(base, 2, at).date)).toBe('12/16/26, 10:00 PM');
    expect(settingsSample(base, 2, at).money).toBe('$1,234,567.89');
    expect(settingsSample({ ...base, currencyCodes: ['CLP'], formatLocale: 'es-CL' }, 0, at).money).toBe('$1.234.568');
  });
});
