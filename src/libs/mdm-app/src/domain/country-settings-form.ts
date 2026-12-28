import { CLOCK_CYCLES, MEASUREMENT_SYSTEMS, WEEK_STARTS, isKnownLocale, isKnownTimeZone, type CountrySettings, type CountrySettingsInput } from '@mdm/contracts';

/** Borrador de la configuración settingsal de un país (D-068): lo que se elige, en texto. */
export interface CountrySettingsDraft {
  readonly currency: string;
  readonly otherCurrencies: readonly string[];
  readonly timeZone: string;
  readonly otherTimeZones: readonly string[];
  readonly formatLocale: string;
  readonly measurementSystem: string;
  readonly weekStart: string;
  readonly clockCycle: string;
}

export type CountrySettingsField = keyof CountrySettingsDraft;
export type CountrySettingsIssue = 'required' | 'locale';
/** Los campos que se revisan, en el orden del formulario. */
export const CHECKED_SETTINGS_FIELDS = ['currency', 'timeZone', 'formatLocale'] as const satisfies readonly CountrySettingsField[];

/** Sin declarar, se parte de lo que es igual casi en todas partes; la moneda, la zona y el formato los dice quien conoce el país. */
const UNDECLARED: CountrySettingsDraft = { currency: '', otherCurrencies: [], timeZone: '', otherTimeZones: [], formatLocale: '', measurementSystem: 'metric', weekStart: '1', clockCycle: 'h23' };

export function draftOfSettings(settings: CountrySettings | null): CountrySettingsDraft {
  if (settings === null) return UNDECLARED;
  const [currency = '', ...otherCurrencies] = settings.currencyCodes;
  const [timeZone = '', ...otherTimeZones] = settings.timeZones;
  const { formatLocale, measurementSystem, weekStart, clockCycle } = settings;
  return { currency, otherCurrencies, timeZone, otherTimeZones, formatLocale, measurementSystem, weekStart: String(weekStart), clockCycle };
}

export function settingsIssues(draft: CountrySettingsDraft): Partial<Record<CountrySettingsField, CountrySettingsIssue>> {
  const locale = draft.formatLocale.trim();
  return {
    ...(draft.currency === '' ? { currency: 'required' as const } : {}),
    ...(isKnownTimeZone(draft.timeZone) && draft.timeZone !== '' ? {} : { timeZone: 'required' as const }),
    ...(locale === '' ? { formatLocale: 'required' as const } : isKnownLocale(locale) ? {} : { formatLocale: 'locale' as const }),
  };
}

/** La principal va primera y no se repite entre las demás. */
const principalFirst = (principal: string, others: readonly string[]): readonly string[] => [...new Set([principal, ...others])];

export function toCountrySettingsInput(draft: CountrySettingsDraft): CountrySettingsInput {
  return {
    currencyCodes: principalFirst(draft.currency, draft.otherCurrencies),
    timeZones: principalFirst(draft.timeZone, draft.otherTimeZones),
    formatLocale: Intl.getCanonicalLocales(draft.formatLocale.trim())[0] ?? draft.formatLocale.trim(),
    measurementSystem: MEASUREMENT_SYSTEMS.find((system) => system === draft.measurementSystem) ?? 'metric',
    weekStart: WEEK_STARTS.find((day) => String(day) === draft.weekStart) ?? 1,
    clockCycle: CLOCK_CYCLES.find((cycle) => cycle === draft.clockCycle) ?? 'h23',
  };
}

/** Todas las zonas IANA del navegador, con las que ya tenía el país aunque no las conozca. */
export function timeZoneOptions(current: readonly string[]): readonly string[] {
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set([...current, ...known])].filter((zone) => zone !== '').toSorted();
}

/** Cómo se escriben una fecha y un importe en el país: la muestra que acompaña a lo elegido. */
export function settingsSample(settings: CountrySettingsInput, minorUnits: number, instant: Date): { readonly date: string; readonly money: string } {
  const [currency = 'USD'] = settings.currencyCodes;
  const [timeZone = 'UTC'] = settings.timeZones;
  return {
    date: new Intl.DateTimeFormat(settings.formatLocale, { dateStyle: 'short', timeStyle: 'short', timeZone, hourCycle: settings.clockCycle }).format(instant),
    money: new Intl.NumberFormat(settings.formatLocale, { style: 'currency', currency, minimumFractionDigits: minorUnits, maximumFractionDigits: minorUnits }).format(1234567.89),
  };
}
