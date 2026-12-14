import {
  DETRACTION_RATES_MAX,
  OFFICIAL_TAX_CODE_PATTERN,
  TAX_CATALOG_NAME_MAX,
  detractionRateOn,
  isTaxCatalogCodeOf,
  normalizeOfficialTaxCode,
  normalizeTaxCatalogCode,
  type ConflictCode,
  type CreateDetractionCodeInput,
  type CreateTaxAffectationTypeInput,
  type DetractionCode,
  type DetractionCodeInput,
  type DetractionRate,
  type DetractionRateInput,
  type TaxAffectationType,
  type TaxAffectationTypeInput,
  type TaxCatalogCreatedResponse,
  type TaxCatalogKey,
  type UnprocessableCode,
  type WriteResult,
} from '@mdm/contracts';
import { found, requireCountry, requireDate, requireText, type MockContext } from './context.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';

/*
 * Mantenimiento de los catálogos tributarios por país (SC-16 a SC-25, API-MDM-004 0.10.0 §3.10), con el patrón de
 * categorías y unidades (`service-catalog-writes.ts`). La clave es (país, código); el código lleva el país como prefijo, es inmutable y no se reutiliza en ningún
 * país; país y código oficial quedan fijos. Nace `Inactive`; desactivar no toca los tratamientos de los servicios.
 * Orden (§2.2): `400` → `404` → `412` → `422` → `409`. La tasa de detracción va por tramos sin solape.
 */

type Prefix = 'tax_affectation_type' | 'detraction_code';

interface Rows<T> {
  readonly map: Map<string, T>;
  readonly prefix: Prefix;
}

const code422 = (prefix: Prefix, rule: string) => `${prefix}.${rule}` as UnprocessableCode;
const code409 = (prefix: Prefix, rule: string) => `${prefix}.${rule}` as ConflictCode;

/** Una fila del país con ese código exacto; otro país o capitalización, `404`. */
function locate<T extends { readonly countryCode: string; readonly version: number }>(rows: Rows<T>, key: TaxCatalogKey, ifMatch: number | null): T {
  const row = found(rows.map.get(key.code));
  if (row.countryCode !== key.countryCode) found(undefined);
  if (ifMatch !== null && row.version !== ifMatch) preconditionFailed();
  return row;
}

interface ShapedKey {
  readonly code: string;
  readonly countryCode: string;
  readonly officialCode: string;
  readonly name: string;
}

/** Forma (`400`) y reglas sin estado (`422`) del alta; el repetido (`409`) va después. */
function shapeCreate(prefix: Prefix, request: CreateTaxAffectationTypeInput): ShapedKey {
  const rawCode = requireText('code', request.code, 50, 'code');
  const countryCode = requireCountry('countryCode', request.countryCode);
  const rawOfficial = requireText('officialCode', request.officialCode, 10, 'official_code');
  const name = requireText('name', request.name, TAX_CATALOG_NAME_MAX, 'name');
  const code = normalizeTaxCatalogCode(rawCode);
  const officialCode = normalizeOfficialTaxCode(rawOfficial);
  if (!isTaxCatalogCodeOf(code, countryCode)) unprocessable(code422(prefix, 'code_invalid'));
  if (!OFFICIAL_TAX_CODE_PATTERN.test(officialCode)) unprocessable(code422(prefix, 'official_code_invalid'));
  return { code, countryCode, officialCode, name };
}

/** Tramos: forma (`400`), y tasa de 0 a 100 con dos decimales y sin solape (`422`). */
function shapeRates(rates: readonly DetractionRateInput[] | undefined, required: boolean): readonly DetractionRate[] {
  if (rates === undefined) return required ? invalid('rates', 'validation.required') : [];
  if (rates.length > DETRACTION_RATES_MAX) invalid('rates', 'validation.out_of_range');
  const shaped = rates.map((rate, index) => {
    const validFrom = requireDate(`rates[${index}].validFrom`, rate.validFrom, rate.validFrom);
    const validTo = rate.validTo === null ? null : requireDate(`rates[${index}].validTo`, rate.validTo, rate.validTo);
    if (validTo !== null && validTo < validFrom) invalid(`rates[${index}].validTo`, 'validation.valid_to_before_valid_from');
    return { ratePercent: rate.ratePercent, validFrom, validTo };
  });
  if (shaped.some((rate) => !(rate.ratePercent >= 0 && rate.ratePercent <= 100) || Math.round(rate.ratePercent * 100) !== rate.ratePercent * 100)) {
    unprocessable('detraction_code.rate_invalid');
  }
  const ordered = shaped.toSorted((a, b) => a.validFrom.localeCompare(b.validFrom));
  if (ordered.some((rate, index) => index > 0 && (ordered[index - 1]?.validTo ?? '9999-12-31') >= rate.validFrom)) unprocessable('detraction_code.rates_overlap');
  return ordered;
}

/** El `code` del cuerpo del `PUT`, normalizado, debe ser el de la ruta. */
function assertSameCode(prefix: Prefix, requested: string, code: string): void {
  if (normalizeTaxCatalogCode(requested) !== code) unprocessable(code422(prefix, 'code_immutable'));
}

/**
 * Nueva versión de la fila con los cambios y la auditoría. Los cambios son campos del propio tipo (nombre, estado,
 * primera activación, tramos); el resultado conserva el tipo de la fila.
 */
function touch<T extends { readonly code: string; readonly version: number }>(context: MockContext, map: Map<string, T>, row: T, changes: object): WriteResult {
  const version = row.version + 1;
  const next: T = { ...row, ...changes, version, updatedAt: context.clock.now(), updatedBy: context.actor };
  map.set(row.code, next);
  return { version };
}

function newRecord(context: MockContext, key: ShapedKey) {
  return {
    code: key.code,
    name: key.name,
    description: null,
    isActive: false,
    version: 1,
    countryCode: key.countryCode,
    officialCode: key.officialCode,
    seeded: false,
    firstActivatedAt: null,
    firstActivatedBy: null,
    createdAt: context.clock.now(),
    createdBy: context.actor,
  };
}

function setActive<T extends { readonly code: string; readonly countryCode: string; readonly version: number; readonly isActive: boolean; readonly firstActivatedAt: string | null }>(
  context: MockContext,
  rows: Rows<T>,
  request: { readonly key: TaxCatalogKey; readonly ifMatch: number; readonly active: boolean },
): WriteResult {
  const row = locate(rows, request.key, request.ifMatch);
  if (row.isActive === request.active) conflict(code409(rows.prefix, request.active ? 'already_active' : 'already_inactive'));
  const first = request.active && row.firstActivatedAt === null ? { firstActivatedAt: context.clock.now(), firstActivatedBy: context.actor } : {};
  return touch(context, rows.map, row, { isActive: request.active, ...first });
}

// --- Tipos de afectación (SC-16 a SC-20) ---

const affectations = (context: MockContext): Rows<TaxAffectationType> => ({ map: context.store.taxAffectationTypes, prefix: 'tax_affectation_type' });

/** SC-17. */
export function getTaxAffectationType(context: MockContext, key: TaxCatalogKey): TaxAffectationType {
  return { ...locate(affectations(context), key, null) };
}

/** SC-16: alta en `Inactive` con versión 1. */
export function createTaxAffectationType(context: MockContext, request: CreateTaxAffectationTypeInput): TaxCatalogCreatedResponse {
  const key = shapeCreate('tax_affectation_type', request);
  if (context.store.taxAffectationTypes.has(key.code)) conflict('tax_affectation_type.code_not_unique');
  context.store.taxAffectationTypes.set(key.code, newRecord(context, key));
  return { countryCode: key.countryCode, code: key.code, version: 1 };
}

/** SC-18: el nombre; el código del cuerpo es el de la ruta. */
export function changeTaxAffectationType(context: MockContext, key: TaxCatalogKey, request: TaxAffectationTypeInput, ifMatch: number): WriteResult {
  const name = requireText('name', request.name, TAX_CATALOG_NAME_MAX, 'name');
  const row = locate(affectations(context), key, ifMatch);
  assertSameCode('tax_affectation_type', request.code, row.code);
  return touch(context, context.store.taxAffectationTypes, row, { name });
}

/** SC-19 y SC-20. */
export function setTaxAffectationTypeActive(context: MockContext, key: TaxCatalogKey, ifMatch: number, active: boolean): WriteResult {
  return setActive(context, affectations(context), { key, ifMatch, active });
}

// --- Códigos de detracción (SC-21 a SC-25) ---

const detractions = (context: MockContext): Rows<DetractionCode> => ({ map: context.store.detractionCodes, prefix: 'detraction_code' });

/** Lo que publica la lectura: `ratePercent` es la tasa de hoy según sus tramos. */
export function withTodayRate(context: MockContext, row: DetractionCode): DetractionCode {
  return { ...row, rates: row.rates.map((rate) => ({ ...rate })), ratePercent: detractionRateOn(row.rates, context.clock.today()) };
}

/** SC-22. */
export function getDetractionCode(context: MockContext, key: TaxCatalogKey): DetractionCode {
  return withTodayRate(context, locate(detractions(context), key, null));
}

/** SC-21: alta en `Inactive` con versión 1 y sus tramos. */
export function createDetractionCode(context: MockContext, request: CreateDetractionCodeInput): TaxCatalogCreatedResponse {
  const key = shapeCreate('detraction_code', request);
  const rates = shapeRates(request.rates, false);
  if (context.store.detractionCodes.has(key.code)) conflict('detraction_code.code_not_unique');
  context.store.detractionCodes.set(key.code, { ...newRecord(context, key), ratePercent: null, rates });
  return { countryCode: key.countryCode, code: key.code, version: 1 };
}

/** SC-23: el nombre y **todos** los tramos, que reemplazan a los guardados. */
export function changeDetractionCode(context: MockContext, key: TaxCatalogKey, request: DetractionCodeInput, ifMatch: number): WriteResult {
  const name = requireText('name', request.name, TAX_CATALOG_NAME_MAX, 'name');
  const shapedRates = (input: DetractionCodeInput) => shapeRates((input as { readonly rates?: readonly DetractionRateInput[] }).rates, true);
  const rates = shapedRates(request);
  const row = locate(detractions(context), key, ifMatch);
  assertSameCode('detraction_code', request.code, row.code);
  return touch(context, context.store.detractionCodes, row, { name, rates });
}

/** SC-24 y SC-25. */
export function setDetractionCodeActive(context: MockContext, key: TaxCatalogKey, ifMatch: number, active: boolean): WriteResult {
  return setActive(context, detractions(context), { key, ifMatch, active });
}
