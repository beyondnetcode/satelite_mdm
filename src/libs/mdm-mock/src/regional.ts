import { COUNTRY_CODES, CURRENCY_CODE_PATTERN, isKnownLocale, isKnownTimeZone, type Audit, type CountrySettings, type CountrySettingsInput, type CountrySettingsList, type CurrencyFilter, type CurrencyList, type WriteResult } from '@mdm/contracts';
import { invalid, notFound, preconditionFailed } from './errors.ts';
import type { MockContext } from './context.ts';

/* Configuración regional por país y monedas (API-MDM-006, D-070): RS-01 a RS-04. */

export function listCurrencies(context: MockContext, filter: CurrencyFilter): CurrencyList {
  return { items: [...context.store.currencies.values()].filter((item) => filter.includeInactive || item.isActive).toSorted((a, b) => a.code.localeCompare(b.code)) };
}

const unique = (values: readonly string[]): boolean => new Set(values).size === values.length;

function checkSettings(context: MockContext, input: CountrySettingsInput): CountrySettingsInput {
  if (input.currencyCodes.length === 0) invalid('currencyCodes', 'validation.required');
  const known = (code: string): boolean => CURRENCY_CODE_PATTERN.test(code) && context.store.currencies.has(code);
  if (!unique(input.currencyCodes) || !input.currencyCodes.every(known)) invalid('currencyCodes', 'validation.unknown_currency');
  if (input.timeZones.length === 0) invalid('timeZones', 'validation.required');
  if (!unique(input.timeZones) || !input.timeZones.every(isKnownTimeZone)) invalid('timeZones', 'validation.unknown_time_zone');
  if (!isKnownLocale(input.formatLocale)) invalid('formatLocale', 'validation.unknown_locale');
  return input;
}

/** Quién y cuándo: la primera declaración crea; las siguientes solo mueven la última escritura. */
function auditOf(current: CountrySettings | null, { clock, actor }: MockContext): Audit {
  const at = clock.now();
  return current === null
    ? { createdAt: at, createdBy: actor, updatedAt: null, updatedBy: null }
    : { createdAt: current.createdAt, createdBy: current.createdBy, updatedAt: at, updatedBy: actor };
}

const byCountry = (a: CountrySettings, b: CountrySettings): number => a.countryCode.localeCompare(b.countryCode);

export function listCountrySettings({ store }: MockContext): CountrySettingsList {
  return { items: [...store.countrySettings.values()].toSorted(byCountry) };
}

export function getCountrySettings({ store }: MockContext, countryCode: string): CountrySettings {
  return store.countrySettings.get(countryCode) ?? notFound();
}

/** `ifMatch` nulo es la primera declaración (`If-None-Match: *`): `412` si el país ya la tenía. */
export function saveCountrySettings(context: MockContext, countryCode: string, input: CountrySettingsInput, ifMatch: number | null): WriteResult {
  if (!COUNTRY_CODES.includes(countryCode)) return notFound();
  const current = context.store.countrySettings.get(countryCode) ?? null;
  if ((current?.version ?? null) !== ifMatch) preconditionFailed();
  const checked = checkSettings(context, input);
  const next: CountrySettings = {
    countryCode,
    currencyCodes: [...checked.currencyCodes],
    timeZones: [...checked.timeZones],
    formatLocale: checked.formatLocale,
    measurementSystem: checked.measurementSystem,
    weekStart: checked.weekStart,
    clockCycle: checked.clockCycle,
    version: (current?.version ?? 0) + 1,
    ...auditOf(current, context),
  };
  context.store.countrySettings.set(countryCode, next);
  return { version: next.version };
}
