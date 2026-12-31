import {
  COUNTRY_CODES,
  CURRENCY_CODE_PATTERN,
  CURRENCY_MINOR_UNITS,
  CURRENCY_NAME_MAX,
  CURRENCY_NUMERIC_CODE_PATTERN,
  isKnownLocale,
  isKnownTimeZone,
  type Audit,
  type CountrySettings,
  type CountrySettingsInput,
  type CountrySettingsList,
  type Currency,
  type CurrencyFilter,
  type CurrencyInput,
  type CurrencyList,
  type RegisterCurrencyRequest,
  type RegisteredCurrency,
  type WriteResult,
} from '@mdm/contracts';
import { conflict, invalid, notFound, preconditionFailed } from './errors.ts';
import type { MockContext } from './context.ts';

/* Configuración regional por país y monedas (API-MDM-006, D-070): RS-01 a RS-08. */

export function listCurrencies(context: MockContext, filter: CurrencyFilter): CurrencyList {
  return { items: [...context.store.currencies.values()].filter((item) => filter.includeInactive || item.isActive).toSorted((a, b) => a.code.localeCompare(b.code)) };
}

function checkCurrency(input: CurrencyInput): CurrencyInput {
  const name = input.name.trim();
  if (!CURRENCY_NUMERIC_CODE_PATTERN.test(input.numericCode)) invalid('numericCode', 'validation.currency_numeric_code_invalid');
  if (name === '') invalid('name', 'validation.name_required');
  if (name.length > CURRENCY_NAME_MAX) invalid('name', 'validation.name_too_long');
  if (!CURRENCY_MINOR_UNITS.some((units) => units === input.minorUnits)) invalid('minorUnits', 'validation.currency_minor_units_invalid');
  return { numericCode: input.numericCode, name, minorUnits: input.minorUnits };
}

function checkNumericCode({ store }: MockContext, code: string, numericCode: string): void {
  if ([...store.currencies.values()].some((item) => item.code !== code && item.numericCode === numericCode)) conflict('currency.numeric_code_not_unique');
}

export function registerCurrency(context: MockContext, request: RegisterCurrencyRequest): RegisteredCurrency {
  const { code } = request;
  if (!CURRENCY_CODE_PATTERN.test(code)) invalid('code', 'validation.currency_code_invalid');
  const checked = checkCurrency(request);
  if (context.store.currencies.has(code)) conflict('currency.code_not_unique');
  checkNumericCode(context, code, checked.numericCode);
  context.store.currencies.set(code, { code, ...checked, isActive: true, version: 1 });
  return { code, version: 1 };
}

/** La moneda con la versión que se leyó: `404` si no existe y `412` si cambió. */
function expected({ store }: MockContext, code: string, ifMatch: number): Currency {
  const current = store.currencies.get(code) ?? notFound();
  if (current.version !== ifMatch) preconditionFailed();
  return current;
}

function write({ store }: MockContext, current: Currency, change: Partial<Currency>): WriteResult {
  const next = { ...current, ...change, version: current.version + 1 };
  store.currencies.set(current.code, next);
  return { version: next.version };
}

export function changeCurrency(context: MockContext, code: string, input: CurrencyInput, ifMatch: number): WriteResult {
  const checked = checkCurrency(input);
  const current = expected(context, code, ifMatch);
  checkNumericCode(context, code, checked.numericCode);
  return write(context, current, checked);
}

export function deactivateCurrency(context: MockContext, code: string, ifMatch: number): WriteResult {
  const current = expected(context, code, ifMatch);
  if (!current.isActive) conflict('currency.already_inactive');
  if ([...context.store.countrySettings.values()].some((settings) => settings.currencyCodes.includes(code))) conflict('currency.in_use');
  return write(context, current, { isActive: false });
}

export function activateCurrency(context: MockContext, code: string, ifMatch: number): WriteResult {
  const current = expected(context, code, ifMatch);
  if (current.isActive) conflict('currency.already_active');
  return write(context, current, { isActive: true });
}

const unique = (values: readonly string[]): boolean => new Set(values).size === values.length;

function checkSettings(context: MockContext, input: CountrySettingsInput): CountrySettingsInput {
  if (input.currencyCodes.length === 0) invalid('currencyCodes', 'validation.required');
  const known = (code: string): boolean => CURRENCY_CODE_PATTERN.test(code) && context.store.currencies.get(code)?.isActive === true;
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
