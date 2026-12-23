import { CURRENCY_CODE_PATTERN, isKnownLocale, isKnownTimeZone, type Audit, type CountryRegion, type CountryRegionInput, type CurrencyFilter, type CurrencyList, type WriteResult } from '@mdm/contracts';
import { invalid, notFound, preconditionFailed } from './errors.ts';
import type { MockContext } from './context.ts';

/* Monedas y configuración regional de los países (D-068): CU-01 y CO-07, en PROPUESTA. */

export function listCurrencies(context: MockContext, filter: CurrencyFilter): CurrencyList {
  return { items: [...context.store.currencies.values()].filter((item) => filter.includeInactive || item.isActive).toSorted((a, b) => a.code.localeCompare(b.code)) };
}

const unique = (values: readonly string[]): boolean => new Set(values).size === values.length;

function checkRegion(context: MockContext, input: CountryRegionInput): CountryRegionInput {
  if (input.currencyCodes.length === 0) invalid('currencyCodes', 'validation.required');
  const known = (code: string): boolean => CURRENCY_CODE_PATTERN.test(code) && context.store.currencies.has(code);
  if (!unique(input.currencyCodes) || !input.currencyCodes.every(known)) invalid('currencyCodes', 'validation.unknown_currency');
  if (input.timeZones.length === 0) invalid('timeZones', 'validation.required');
  if (!unique(input.timeZones) || !input.timeZones.every(isKnownTimeZone)) invalid('timeZones', 'validation.unknown_time_zone');
  if (!isKnownLocale(input.formatLocale)) invalid('formatLocale', 'validation.unknown_locale');
  return input;
}

/** Quién y cuándo: la primera declaración crea; las siguientes solo mueven la última escritura. */
function auditOf(current: CountryRegion | null, { clock, actor }: MockContext): Audit {
  const at = clock.now();
  return current === null
    ? { createdAt: at, createdBy: actor, updatedAt: null, updatedBy: null }
    : { createdAt: current.createdAt, createdBy: current.createdBy, updatedAt: at, updatedBy: actor };
}

/** `ifMatch` nulo es la primera declaración (`If-None-Match: *`): `412` si el país ya la tenía. */
export function saveCountryRegion(context: MockContext, countryCode: string, input: CountryRegionInput, ifMatch: number | null): WriteResult {
  const country = context.store.geoCountries.get(countryCode);
  if (country === undefined) return notFound();
  const current = country.region;
  if ((current?.version ?? null) !== ifMatch) preconditionFailed();
  const checked = checkRegion(context, input);
  const next: CountryRegion = {
    currencyCodes: [...checked.currencyCodes],
    timeZones: [...checked.timeZones],
    formatLocale: checked.formatLocale,
    measurementSystem: checked.measurementSystem,
    weekStart: checked.weekStart,
    clockCycle: checked.clockCycle,
    version: (current?.version ?? 0) + 1,
    ...auditOf(current, context),
  };
  country.region = next;
  return { version: next.version };
}
