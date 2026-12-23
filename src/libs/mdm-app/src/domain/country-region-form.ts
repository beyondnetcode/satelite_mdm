import { CLOCK_CYCLES, MEASUREMENT_SYSTEMS, WEEK_STARTS, isKnownLocale, isKnownTimeZone, type CountryRegion, type CountryRegionInput } from '@mdm/contracts';

/** Borrador de la configuración regional de un país (D-068): lo que se elige, en texto. */
export interface CountryRegionDraft {
  readonly currency: string;
  readonly otherCurrencies: readonly string[];
  readonly timeZone: string;
  readonly otherTimeZones: readonly string[];
  readonly formatLocale: string;
  readonly measurementSystem: string;
  readonly weekStart: string;
  readonly clockCycle: string;
}

export type CountryRegionField = keyof CountryRegionDraft;
export type CountryRegionIssue = 'required' | 'locale';
/** Los campos que se revisan, en el orden del formulario. */
export const CHECKED_REGION_FIELDS = ['currency', 'timeZone', 'formatLocale'] as const satisfies readonly CountryRegionField[];

/** Sin declarar, se parte de lo que es igual casi en todas partes; la moneda, la zona y el formato los dice quien conoce el país. */
const UNDECLARED: CountryRegionDraft = { currency: '', otherCurrencies: [], timeZone: '', otherTimeZones: [], formatLocale: '', measurementSystem: 'metric', weekStart: '1', clockCycle: 'h23' };

export function draftOfRegion(region: CountryRegion | null): CountryRegionDraft {
  if (region === null) return UNDECLARED;
  const [currency = '', ...otherCurrencies] = region.currencyCodes;
  const [timeZone = '', ...otherTimeZones] = region.timeZones;
  const { formatLocale, measurementSystem, weekStart, clockCycle } = region;
  return { currency, otherCurrencies, timeZone, otherTimeZones, formatLocale, measurementSystem, weekStart: String(weekStart), clockCycle };
}

export function regionIssues(draft: CountryRegionDraft): Partial<Record<CountryRegionField, CountryRegionIssue>> {
  const locale = draft.formatLocale.trim();
  return {
    ...(draft.currency === '' ? { currency: 'required' as const } : {}),
    ...(isKnownTimeZone(draft.timeZone) && draft.timeZone !== '' ? {} : { timeZone: 'required' as const }),
    ...(locale === '' ? { formatLocale: 'required' as const } : isKnownLocale(locale) ? {} : { formatLocale: 'locale' as const }),
  };
}

/** La principal va primera y no se repite entre las demás. */
const principalFirst = (principal: string, others: readonly string[]): readonly string[] => [...new Set([principal, ...others])];

export function toCountryRegionInput(draft: CountryRegionDraft): CountryRegionInput {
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
export function regionSample(region: CountryRegionInput, minorUnits: number, instant: Date): { readonly date: string; readonly money: string } {
  const [currency = 'USD'] = region.currencyCodes;
  const [timeZone = 'UTC'] = region.timeZones;
  return {
    date: new Intl.DateTimeFormat(region.formatLocale, { dateStyle: 'short', timeStyle: 'short', timeZone, hourCycle: region.clockCycle }).format(instant),
    money: new Intl.NumberFormat(region.formatLocale, { style: 'currency', currency, minimumFractionDigits: minorUnits, maximumFractionDigits: minorUnits }).format(1234567.89),
  };
}
