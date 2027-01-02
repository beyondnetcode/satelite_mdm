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
import { found, optionalDate, requireCountry, requireDate, requireText, type MockContext } from './context.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';

/*
 * Mantenimiento de los catálogos tributarios por país (SC-16 a SC-27, API-MDM-004 0.10.0 §3.10), con el patrón de
 * categorías y unidades (`service-catalog-writes.ts`). La clave es (país, código); el código lleva el país como prefijo, es inmutable y no se reutiliza en ningún
 * país; país y código oficial quedan fijos. Nace `Inactive`; desactivar no toca los tratamientos de los servicios.
 * Orden (§2.2), el mismo de `mdm-api`: `400` → `404` → `412` → `422` → `409`. La tasa de detracción va por tramos sin solape.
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

/** Forma (`400`) del alta; las reglas (`422`) y el repetido (`409`) van después, en `checkKey` y `requireFree`. */
function shapeCreate(request: CreateTaxAffectationTypeInput): ShapedKey {
  const rawCode = requireText('code', request.code, 50, 'code');
  const countryCode = requireCountry('countryCode', request.countryCode);
  const rawOfficial = requireText('officialCode', request.officialCode, 10, 'official_code');
  const name = requireText('name', request.name, TAX_CATALOG_NAME_MAX, 'name');
  return { code: normalizeTaxCatalogCode(rawCode), countryCode, officialCode: normalizeOfficialTaxCode(rawOfficial), name };
}

function checkKey(prefix: Prefix, key: ShapedKey): void {
  if (!isTaxCatalogCodeOf(key.code, key.countryCode)) unprocessable(code422(prefix, 'code_invalid'));
  if (!OFFICIAL_TAX_CODE_PATTERN.test(key.officialCode)) unprocessable(code422(prefix, 'official_code_invalid'));
}

/** Ni el código ni, dentro del país, el código oficial se repiten, aunque el otro esté desactivado. */
function requireFree<T extends { readonly countryCode: string; readonly officialCode: string }>(rows: Rows<T>, key: ShapedKey): void {
  if (rows.map.has(key.code)) conflict(code409(rows.prefix, 'code_not_unique'));
  if ([...rows.map.values()].some((row) => row.countryCode === key.countryCode && row.officialCode === key.officialCode)) {
    conflict(code409(rows.prefix, 'official_code_not_unique'));
  }
}

/** Un cliente puede no enviar la tasa o el inicio, aunque el tipo los exija. */
type SentRate = { readonly [K in keyof DetractionRateInput]?: DetractionRateInput[K] | null } | null;

/** La forma de un tramo (`400`), con su posición. */
function shapeRate(rate: SentRate, index: number): DetractionRate {
  const ratePercent = rate?.ratePercent ?? invalid(`rates[${index}].ratePercent`, 'validation.required');
  const from = rate?.validFrom ?? invalid(`rates[${index}].validFrom`, 'validation.required');
  const validFrom = requireDate(`rates[${index}].validFrom`, from, from);
  const validTo = optionalDate(`rates[${index}].validTo`, rate?.validTo ?? null);
  if (validTo !== null && validTo < validFrom) invalid(`rates[${index}].validTo`, 'validation.valid_to_before_valid_from');
  return { ratePercent, validFrom, validTo };
}

/** La forma de los tramos (`400`), por fecha de inicio; la tasa y el solape (`422`) los mira `checkRates`. */
function shapeRates(rates: readonly DetractionRateInput[] | undefined, required: boolean): readonly DetractionRate[] {
  if (rates === undefined) return required ? invalid('rates', 'validation.required') : [];
  if (rates.length > DETRACTION_RATES_MAX) invalid('rates', 'validation.out_of_range');
  return rates.map(shapeRate).toSorted((a, b) => a.validFrom.localeCompare(b.validFrom));
}

/** Tasa de 0 a 100 con dos decimales, y sin solape (`422`). */
function checkRates(ordered: readonly DetractionRate[]): void {
  if (ordered.some((rate) => !(rate.ratePercent >= 0 && rate.ratePercent <= 100) || Number(rate.ratePercent.toFixed(2)) !== rate.ratePercent)) {
    unprocessable('detraction_code.rate_invalid');
  }
  if (ordered.some((rate, index) => index > 0 && (ordered[index - 1]?.validTo ?? '9999-12-31') >= rate.validFrom)) unprocessable('detraction_code.rates_overlap');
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

interface Activation {
  readonly firstActivatedAt: string | null;
  readonly firstActivatedBy: string | null;
}

/** El estado pedido. La primera activación se anota una vez, y no en uno que ya estaba activo. */
function withStatus(context: MockContext, row: Activation & { readonly isActive: boolean }, active: boolean): Activation & { readonly isActive: boolean } {
  const isFirst = active && !row.isActive && row.firstActivatedAt === null;
  return {
    isActive: active,
    firstActivatedAt: isFirst ? context.clock.now() : row.firstActivatedAt,
    firstActivatedBy: isFirst ? context.actor : row.firstActivatedBy,
  };
}

function newRecord(context: MockContext, key: ShapedKey, active: boolean) {
  return {
    code: key.code,
    name: key.name,
    description: null,
    version: 1,
    countryCode: key.countryCode,
    officialCode: key.officialCode,
    seeded: false,
    ...withStatus(context, { isActive: false, firstActivatedAt: null, firstActivatedBy: null }, active),
    verifiedAt: null,
    verifiedBy: null,
    createdAt: context.clock.now(),
    createdBy: context.actor,
  };
}

function setActive<T extends { readonly code: string; readonly countryCode: string; readonly version: number; readonly isActive: boolean } & Activation>(
  context: MockContext,
  rows: Rows<T>,
  request: { readonly key: TaxCatalogKey; readonly ifMatch: number; readonly active: boolean },
): WriteResult {
  const row = locate(rows, request.key, request.ifMatch);
  if (row.isActive === request.active) conflict(code409(rows.prefix, request.active ? 'already_active' : 'already_inactive'));
  return touch(context, rows.map, row, withStatus(context, row, request.active));
}

interface Verification {
  readonly verifiedAt: string | null;
  readonly verifiedBy: string | null;
}

/** La marca vale para lo que se contrastó: si el nombre o un tramo quedan distintos, se retira (D-135). */
function keptVerification(row: Verification, isSame: boolean): Verification {
  return isSame ? { verifiedAt: row.verifiedAt, verifiedBy: row.verifiedBy } : { verifiedAt: null, verifiedBy: null };
}

function verify<T extends Verification & { readonly code: string; readonly countryCode: string; readonly version: number }>(
  context: MockContext,
  rows: Rows<T>,
  request: { readonly key: TaxCatalogKey; readonly ifMatch: number },
): WriteResult {
  const row = locate(rows, request.key, request.ifMatch);
  if (row.verifiedAt !== null) conflict(code409(rows.prefix, 'already_verified'));
  return touch(context, rows.map, row, { verifiedAt: context.clock.now(), verifiedBy: context.actor });
}

// --- Tipos de afectación (SC-16 a SC-20 y SC-26) ---

const affectations = (context: MockContext): Rows<TaxAffectationType> => ({ map: context.store.taxAffectationTypes, prefix: 'tax_affectation_type' });

/** SC-17. */
export function getTaxAffectationType(context: MockContext, key: TaxCatalogKey): TaxAffectationType {
  return { ...locate(affectations(context), key, null) };
}

/** SC-16: alta con versión 1, en `Inactive` si no pide otro estado. */
export function createTaxAffectationType(context: MockContext, request: CreateTaxAffectationTypeInput): TaxCatalogCreatedResponse {
  const key = shapeCreate(request);
  checkKey('tax_affectation_type', key);
  requireFree(affectations(context), key);
  context.store.taxAffectationTypes.set(key.code, newRecord(context, key, request.active ?? false));
  return { countryCode: key.countryCode, code: key.code, version: 1 };
}

/** SC-18: el nombre; el código del cuerpo es el de la ruta. */
export function changeTaxAffectationType(context: MockContext, key: TaxCatalogKey, request: TaxAffectationTypeInput, ifMatch: number): WriteResult {
  const name = requireText('name', request.name, TAX_CATALOG_NAME_MAX, 'name');
  const row = locate(affectations(context), key, ifMatch);
  assertSameCode('tax_affectation_type', request.code, row.code);
  return touch(context, context.store.taxAffectationTypes, row, {
    name,
    ...withStatus(context, row, request.active ?? row.isActive),
    ...keptVerification(row, name === row.name),
  });
}

/** SC-19 y SC-20. */
export function setTaxAffectationTypeActive(context: MockContext, key: TaxCatalogKey, ifMatch: number, active: boolean): WriteResult {
  return setActive(context, affectations(context), { key, ifMatch, active });
}

/** SC-26. */
export function verifyTaxAffectationType(context: MockContext, key: TaxCatalogKey, ifMatch: number): WriteResult {
  return verify(context, affectations(context), { key, ifMatch });
}

// --- Códigos de detracción (SC-21 a SC-25 y SC-27) ---

const detractions = (context: MockContext): Rows<DetractionCode> => ({ map: context.store.detractionCodes, prefix: 'detraction_code' });

/** Lo que publica la lectura: `ratePercent` es la tasa de hoy según sus tramos. */
export function withTodayRate(context: MockContext, row: DetractionCode): DetractionCode {
  return { ...row, rates: row.rates.map((rate) => ({ ...rate })), ratePercent: detractionRateOn(row.rates, context.clock.today()) };
}

/** SC-22. */
export function getDetractionCode(context: MockContext, key: TaxCatalogKey): DetractionCode {
  return withTodayRate(context, locate(detractions(context), key, null));
}

/** SC-21: alta con versión 1 y sus tramos, en `Inactive` si no pide otro estado. */
export function createDetractionCode(context: MockContext, request: CreateDetractionCodeInput): TaxCatalogCreatedResponse {
  const key = shapeCreate(request);
  const rates = shapeRates(request.rates, false);
  checkKey('detraction_code', key);
  checkRates(rates);
  requireFree(detractions(context), key);
  context.store.detractionCodes.set(key.code, { ...newRecord(context, key, request.active ?? false), ratePercent: null, rates });
  return { countryCode: key.countryCode, code: key.code, version: 1 };
}

function sameRates(a: readonly DetractionRate[], b: readonly DetractionRate[]): boolean {
  return a.length === b.length && a.every((rate, index) => rate.ratePercent === b[index]?.ratePercent && rate.validFrom === b[index].validFrom && rate.validTo === b[index].validTo);
}

/** SC-23: el nombre y **todos** los tramos, que reemplazan a los guardados. */
export function changeDetractionCode(context: MockContext, key: TaxCatalogKey, request: DetractionCodeInput, ifMatch: number): WriteResult {
  const name = requireText('name', request.name, TAX_CATALOG_NAME_MAX, 'name');
  const shapedRates = (input: DetractionCodeInput) => shapeRates((input as { readonly rates?: readonly DetractionRateInput[] }).rates, true);
  const rates = shapedRates(request);
  const row = locate(detractions(context), key, ifMatch);
  assertSameCode('detraction_code', request.code, row.code);
  checkRates(rates);
  return touch(context, context.store.detractionCodes, row, {
    name,
    rates,
    ...withStatus(context, row, request.active ?? row.isActive),
    ...keptVerification(row, name === row.name && sameRates(rates, row.rates)),
  });
}

/** SC-24 y SC-25. */
export function setDetractionCodeActive(context: MockContext, key: TaxCatalogKey, ifMatch: number, active: boolean): WriteResult {
  return setActive(context, detractions(context), { key, ifMatch, active });
}

/** SC-27. */
export function verifyDetractionCode(context: MockContext, key: TaxCatalogKey, ifMatch: number): WriteResult {
  return verify(context, detractions(context), { key, ifMatch });
}
