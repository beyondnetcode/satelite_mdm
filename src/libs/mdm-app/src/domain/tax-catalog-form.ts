import {
  DETRACTION_RATES_MAX,
  OFFICIAL_TAX_CODE_PATTERN,
  isTaxCatalogCodeOf,
  normalizeOfficialTaxCode,
  normalizeTaxCatalogCode,
  type CreateDetractionCodeInput,
  type CreateTaxAffectationTypeInput,
  type DetractionCode,
  type DetractionCodeInput,
  type DetractionRateInput,
  type TaxAffectationType,
  type TaxAffectationTypeInput,
} from '@mdm/contracts';

/**
 * Catálogos tributarios por país en la interfaz (API-MDM-004 0.10.0 §3.10; UI-MDM-003 §7): tipos de afectación del IGV y
 * códigos de detracción, con el patrón de «Categorías de servicio». El estado visible de cada fila y el formulario de alta y
 * corrección, con los tramos de la tasa de detracción. Las reglas anticipan las del contrato; el servidor decide igual.
 * Devuelven el problema, no el texto.
 */

export type TaxCatalogKind = 'affectation' | 'detraction';

/** Una fila de cualquiera de los dos catálogos. */
export type TaxCatalogRow = TaxAffectationType | DetractionCode;

export function isDetraction(row: TaxCatalogRow): row is DetractionCode {
  return 'rates' in row;
}

/**
 * Estado visible: activo (con «Sin verificar» si es de la carga inicial y nadie lo contrastó con la fuente, o cambió después, D-135), sin activar
 * nunca o desactivado. A diferencia de categorías y unidades, la carga inicial tributaria nace **activa** (los servicios ya la usan): una
 * fila sembrada e inactiva fue desactivada, no está pendiente de una primera activación.
 */
export type TaxCatalogStateView = { readonly kind: 'active'; readonly unverified: boolean } | { readonly kind: 'unactivated' } | { readonly kind: 'inactive' };

function neverActivated(row: TaxCatalogRow): boolean {
  return row.firstActivatedAt === null && !row.seeded;
}

/** ¿Consta quién contrastó con la fuente oficial lo que hay guardado? */
export function isVerified(row: TaxCatalogRow): boolean {
  return row.verifiedAt !== null;
}

export function taxCatalogState(row: TaxCatalogRow): TaxCatalogStateView {
  if (row.isActive) return { kind: 'active', unverified: row.seeded && !isVerified(row) };
  return neverActivated(row) ? { kind: 'unactivated' } : { kind: 'inactive' };
}

/** Por defecto se ven los activos y los «Sin activar»; los desactivados, solo con «Incluir inactivos». */
export function isShownByDefault(row: TaxCatalogRow): boolean {
  return row.isActive || neverActivated(row);
}

/** La acción de estado que corresponde: activar lo nunca activado, desactivar lo activo, reactivar lo desactivado. */
export type TaxCatalogToggle = 'activate' | 'reactivate' | 'deactivate';

export function toggleOf(row: TaxCatalogRow): TaxCatalogToggle {
  if (row.isActive) return 'deactivate';
  return neverActivated(row) ? 'activate' : 'reactivate';
}

/** Un tramo tal como se escribe: texto, para no perder lo que la persona teclea. */
export interface RateDraft {
  readonly ratePercent: string;
  readonly validFrom: string;
  readonly validTo: string;
}

export interface TaxCatalogDraft {
  /** Solo en el alta: después código, país y código oficial son inmutables. */
  readonly code: string;
  readonly countryCode: string;
  readonly officialCode: string;
  readonly name: string;
  /** Solo en la detracción. */
  readonly rates: readonly RateDraft[];
}

export type TaxCatalogField = 'code' | 'countryCode' | 'officialCode' | 'name' | 'rates';
export type RateField = keyof RateDraft;

export type TaxCatalogIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long'; readonly max: number }
  /** No empieza por el país o no cumple el patrón (`*.code_invalid`). */
  | { readonly kind: 'code_format' }
  /** No cumple `^[A-Z0-9]{1,10}$` (`*.official_code_invalid`). */
  | { readonly kind: 'official_format' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`*.code_not_unique`). */
  | { readonly kind: 'taken' }
  /** Tasa fuera de 0 a 100 o con más de dos decimales (`detraction_code.rate_invalid`). */
  | { readonly kind: 'rate_format' }
  | { readonly kind: 'date_invalid' }
  /** «Hasta» anterior a «Desde». */
  | { readonly kind: 'before' }
  /** Dos tramos se solapan (`detraction_code.rates_overlap`). */
  | { readonly kind: 'overlap' }
  | { readonly kind: 'too_many'; readonly max: number };

export interface TaxCatalogErrors {
  readonly fields: Partial<Readonly<Record<TaxCatalogField, TaxCatalogIssue>>>;
  /** Por tramo (índice) y campo. */
  readonly rates: ReadonlyMap<number, Partial<Readonly<Record<RateField, TaxCatalogIssue>>>>;
}

/** Longitud del nombre en la interfaz (la del contrato, 200: es la descripción oficial de SUNAT). */
export const TAX_CATALOG_NAME_UI_MAX = 200;

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RATE = /^\d{1,3}(?:[.,]\d{1,2})?$/;

function isDate(value: string): boolean {
  return CIVIL_DATE.test(value) && Number.isFinite(Date.parse(value));
}

/** El número de la tasa escrita (admite coma decimal), o `null` si no es una tasa de 0 a 100 con dos decimales. */
export function parseRate(text: string): number | null {
  const clean = text.trim();
  if (!RATE.test(clean)) return null;
  const value = Number(clean.replace(',', '.'));
  return value >= 0 && value <= 100 ? value : null;
}

export function emptyTaxCatalogDraft(countryCode: string): TaxCatalogDraft {
  return { code: countryCode === '' ? '' : `${countryCode}-`, countryCode, officialCode: '', name: '', rates: [] };
}

export function draftFromRow(row: TaxCatalogRow): TaxCatalogDraft {
  const rates = isDetraction(row)
    ? row.rates.map((rate) => ({ ratePercent: String(rate.ratePercent), validFrom: rate.validFrom, validTo: rate.validTo ?? '' }))
    : [];
  return { code: row.code, countryCode: row.countryCode, officialCode: row.officialCode, name: row.name, rates };
}

export function emptyRate(today: string): RateDraft {
  return { ratePercent: '', validFrom: today, validTo: '' };
}

interface Rules {
  readonly creating: boolean;
  readonly kind: TaxCatalogKind;
  /** Códigos del catálogo cargado, activos e inactivos: un código no se reutiliza. */
  readonly takenCodes: readonly string[];
}

function keyIssues(draft: TaxCatalogDraft, rules: Rules): Partial<Record<TaxCatalogField, TaxCatalogIssue>> {
  if (!rules.creating) return {};
  const issues: Partial<Record<TaxCatalogField, TaxCatalogIssue>> = {};
  const code = normalizeTaxCatalogCode(draft.code);
  if (draft.countryCode === '') issues.countryCode = { kind: 'required' };
  if (code === '' || code === `${draft.countryCode}-`) issues.code = { kind: 'required' };
  else if (draft.countryCode !== '' && !isTaxCatalogCodeOf(code, draft.countryCode)) issues.code = { kind: 'code_format' };
  else if (rules.takenCodes.includes(code)) issues.code = { kind: 'taken' };
  const official = normalizeOfficialTaxCode(draft.officialCode);
  if (official === '') issues.officialCode = { kind: 'required' };
  else if (!OFFICIAL_TAX_CODE_PATTERN.test(official)) issues.officialCode = { kind: 'official_format' };
  return issues;
}

function rateIssues(rate: RateDraft): Partial<Record<RateField, TaxCatalogIssue>> {
  const issues: Partial<Record<RateField, TaxCatalogIssue>> = {};
  if (rate.ratePercent.trim() === '') issues.ratePercent = { kind: 'required' };
  else if (parseRate(rate.ratePercent) === null) issues.ratePercent = { kind: 'rate_format' };
  if (rate.validFrom === '') issues.validFrom = { kind: 'required' };
  else if (!isDate(rate.validFrom)) issues.validFrom = { kind: 'date_invalid' };
  if (rate.validTo !== '') {
    if (!isDate(rate.validTo)) issues.validTo = { kind: 'date_invalid' };
    else if (isDate(rate.validFrom) && rate.validTo < rate.validFrom) issues.validTo = { kind: 'before' };
  }
  return issues;
}

/** ¿Se solapan dos tramos bien formados? Un día rige como mucho una tasa. */
export function ratesOverlap(rates: readonly RateDraft[]): boolean {
  const ordered = rates.filter((rate) => isDate(rate.validFrom)).toSorted((a, b) => a.validFrom.localeCompare(b.validFrom));
  return ordered.some((rate, index) => {
    const previous = ordered[index - 1];
    return previous !== undefined && (previous.validTo === '' || previous.validTo >= rate.validFrom);
  });
}

export function validateTaxCatalogDraft(draft: TaxCatalogDraft, rules: Rules): TaxCatalogErrors {
  const fields = keyIssues(draft, rules);
  const name = draft.name.trim();
  if (name === '') fields.name = { kind: 'required' };
  else if (name.length > TAX_CATALOG_NAME_UI_MAX) fields.name = { kind: 'too_long', max: TAX_CATALOG_NAME_UI_MAX };
  const rates = new Map<number, Partial<Record<RateField, TaxCatalogIssue>>>();
  if (rules.kind === 'detraction') {
    draft.rates.forEach((rate, index) => {
      const issues = rateIssues(rate);
      if (Object.keys(issues).length > 0) rates.set(index, issues);
    });
    if (draft.rates.length > DETRACTION_RATES_MAX) fields.rates = { kind: 'too_many', max: DETRACTION_RATES_MAX };
    else if (rates.size === 0 && ratesOverlap(draft.rates)) fields.rates = { kind: 'overlap' };
  }
  return { fields, rates };
}

export function hasErrors(errors: TaxCatalogErrors): boolean {
  return Object.keys(errors.fields).length > 0 || errors.rates.size > 0;
}

function toRates(rates: readonly RateDraft[]): readonly DetractionRateInput[] {
  return rates
    .map((rate) => ({ ratePercent: parseRate(rate.ratePercent) ?? 0, validFrom: rate.validFrom, validTo: rate.validTo === '' ? null : rate.validTo }))
    .toSorted((a, b) => a.validFrom.localeCompare(b.validFrom));
}

/** Cuerpo de SC-16. */
export function toCreateAffectation(draft: TaxCatalogDraft): CreateTaxAffectationTypeInput {
  return {
    code: normalizeTaxCatalogCode(draft.code),
    countryCode: draft.countryCode,
    officialCode: normalizeOfficialTaxCode(draft.officialCode),
    name: draft.name.trim(),
  };
}

/** Cuerpo de SC-21: lo del alta y los tramos. */
export function toCreateDetraction(draft: TaxCatalogDraft): CreateDetractionCodeInput {
  return { ...toCreateAffectation(draft), rates: toRates(draft.rates) };
}

/** Cuerpo de SC-18: el `PUT` repite el código de la ruta. */
export function toChangeAffectation(code: string, draft: TaxCatalogDraft): TaxAffectationTypeInput {
  return { code, name: draft.name.trim() };
}

/** Cuerpo de SC-23: los tramos reemplazan a los guardados. */
export function toChangeDetraction(code: string, draft: TaxCatalogDraft): DetractionCodeInput {
  return { code, name: draft.name.trim(), rates: toRates(draft.rates) };
}

export function isTaxCatalogDraftDirty(initial: TaxCatalogDraft, draft: TaxCatalogDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(draft);
}
