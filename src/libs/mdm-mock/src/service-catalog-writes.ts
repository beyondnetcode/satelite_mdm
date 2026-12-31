import {
  COUNTRY_CODE_PATTERN,
  OFFICIAL_TAX_CODE_PATTERN,
  SERVICE_CATALOG_CODE_PATTERN,
  SERVICE_CATALOG_NAME_MAX,
  UNIT_CODE_MAX,
  UNIT_CODE_PATTERN,
  normalizeOfficialTaxCode,
  normalizeServiceCatalogCode,
  normalizeUnitCode,
  type ConflictCode,
  type CountryTaxCode,
  type ServiceCatalogCreatedResponse,
  type ServiceCatalogEntry,
  type ServiceCategoryInput,
  type UnitOfMeasure,
  type UnitOfMeasureInput,
  type UnprocessableCode,
  type WriteResult,
} from '@mdm/contracts';
import { found, requireText, type MockContext } from './context.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';

/*
 * Mantenimiento de categorías de servicio (SC-06 a SC-10) y unidades de medida (SC-11 a SC-15), PROPUESTA del
 * 2026-11-04 que construye `mdm-api` en paralelo. Cada fila es su propio
 * agregado con su versión, el código es inmutable y no se reutiliza (ni frente a los inactivos), nada se borra y el
 * alta nace `Inactive`. Orden (§2.2): `400` → `404` → `412` → `422` → `409`. Desactivar no cambia los servicios que
 * la usan: conservan su código y ninguna alta ni edición nueva puede elegirla (`409` `service.category_inactive`…).
 */

/** Los `code` de error de cada catálogo: el prefijo es lo único que cambia. */
interface CatalogCodes {
  readonly notUnique: ConflictCode;
  readonly alreadyActive: ConflictCode;
  readonly alreadyInactive: ConflictCode;
  readonly invalid: UnprocessableCode;
  readonly immutable: UnprocessableCode;
}

const CATEGORY_CODES: CatalogCodes = {
  notUnique: 'service_category.code_not_unique',
  alreadyActive: 'service_category.already_active',
  alreadyInactive: 'service_category.already_inactive',
  invalid: 'service_category.code_invalid',
  immutable: 'service_category.code_immutable',
};

const UNIT_CODES: CatalogCodes = {
  notUnique: 'unit_of_measure.code_not_unique',
  alreadyActive: 'unit_of_measure.already_active',
  alreadyInactive: 'unit_of_measure.already_inactive',
  invalid: 'unit_of_measure.code_invalid',
  immutable: 'unit_of_measure.code_immutable',
};

/** Forma (`400`) del código y del nombre, comunes a los dos catálogos. */
function shapeBase(request: { readonly code: string; readonly name: string }): { readonly rawCode: string; readonly name: string } {
  return { rawCode: requireText('code', request.code, 100, 'code'), name: requireText('name', request.name, SERVICE_CATALOG_NAME_MAX, 'name') };
}

/** Código UN/ECE opcional: como `mdm-api`, `400` `validation.pattern_mismatch` en su campo si no son 2 o 3 letras o dígitos. */
function unEceCode(value: string | null): string | null {
  const clean = value === null ? null : normalizeUnitCode(value);
  if (clean === null) return null;
  return clean.length <= UNIT_CODE_MAX && UNIT_CODE_PATTERN.test(clean) ? clean : invalid('unEce20Code', 'validation.pattern_mismatch');
}

/** Códigos tributarios (G-730): uno por país, con el país en ISO 3166-1 alfa-2; se guardan por orden de país. */
function taxCodes(values: readonly CountryTaxCode[]): readonly CountryTaxCode[] {
  const clean = values.map((value, index) => {
    const countryCode = value.countryCode.trim().toUpperCase();
    const code = normalizeOfficialTaxCode(value.code);
    if (!COUNTRY_CODE_PATTERN.test(countryCode)) invalid(`taxCodes[${index}].countryCode`, 'validation.country_code_invalid');
    if (!OFFICIAL_TAX_CODE_PATTERN.test(code)) invalid(`taxCodes[${index}].code`, 'validation.pattern_mismatch');
    return { countryCode, code };
  });
  if (new Set(clean.map((value) => value.countryCode)).size !== clean.length) invalid('taxCodes', 'validation.tax_codes_duplicate');
  return clean.toSorted((a, b) => a.countryCode.localeCompare(b.countryCode));
}

/** Código nuevo normalizado: cumple el patrón (`422`) y no existe, ni inactivo (`409`). */
function newCode<T>(map: ReadonlyMap<string, T>, rawCode: string, codes: CatalogCodes): string {
  const code = normalizeServiceCatalogCode(rawCode);
  if (!SERVICE_CATALOG_CODE_PATTERN.test(code)) unprocessable(codes.invalid);
  if (map.has(code)) conflict(codes.notUnique);
  return code;
}

/** La fila de la ruta (`404`) con la versión esperada (`412`). */
function locate<T extends ServiceCatalogEntry>(map: ReadonlyMap<string, T>, code: string, ifMatch: number): T {
  const record = found(map.get(code));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

/** El código del cuerpo de un `PUT` debe ser el de la ruta (`422` `*.code_immutable`). */
function sameCode(rawCode: string, record: ServiceCatalogEntry, codes: CatalogCodes): void {
  if (normalizeServiceCatalogCode(rawCode) !== record.code) unprocessable(codes.immutable);
}

/** Sustituye la fila con la versión siguiente: las filas del almacén son inmutables. */
function replace<T extends ServiceCatalogEntry>(map: Map<string, T>, next: T): WriteResult {
  const updated = { ...next, version: next.version + 1 };
  map.set(updated.code, updated);
  return { version: updated.version };
}

/** Lo que activa o desactiva: la fila de la ruta, con su versión, y el estado al que pasa. */
interface StateChange {
  readonly code: string;
  readonly ifMatch: number;
  readonly active: boolean;
}

function setActive<T extends ServiceCatalogEntry>(map: Map<string, T>, { code, ifMatch, active }: StateChange, codes: CatalogCodes): WriteResult {
  const record = locate(map, code, ifMatch);
  if (record.isActive === active) conflict(active ? codes.alreadyActive : codes.alreadyInactive);
  return replace(map, { ...record, isActive: active });
}

// --- Categorías de servicio (SC-06 a SC-10) ---

/** SC-06. */
export function getServiceCategory(context: MockContext, code: string): ServiceCatalogEntry {
  return { ...found(context.store.serviceCategories.get(code)) };
}

/** SC-07: alta en `Inactive` con versión 1. */
export function createServiceCategory(context: MockContext, request: ServiceCategoryInput): ServiceCatalogCreatedResponse {
  const input = shapeBase(request);
  const code = newCode(context.store.serviceCategories, input.rawCode, CATEGORY_CODES);
  context.store.serviceCategories.set(code, { code, name: input.name, description: null, isActive: false, version: 1 });
  return { code, version: 1 };
}

/** SC-08: cambia el nombre; el código no cambia. */
export function changeServiceCategory(context: MockContext, code: string, request: ServiceCategoryInput, ifMatch: number): WriteResult {
  const input = shapeBase(request);
  const record = locate(context.store.serviceCategories, code, ifMatch);
  sameCode(input.rawCode, record, CATEGORY_CODES);
  return replace(context.store.serviceCategories, { ...record, name: input.name });
}

/** SC-09. */
export function activateServiceCategory(context: MockContext, code: string, ifMatch: number): WriteResult {
  return setActive(context.store.serviceCategories, { code, ifMatch, active: true }, CATEGORY_CODES);
}

/** SC-10: los servicios que la tienen la conservan. */
export function deactivateServiceCategory(context: MockContext, code: string, ifMatch: number): WriteResult {
  return setActive(context.store.serviceCategories, { code, ifMatch, active: false }, CATEGORY_CODES);
}

// --- Unidades de medida (SC-11 a SC-15) ---

/** SC-11. */
export function getUnitOfMeasure(context: MockContext, code: string): UnitOfMeasure {
  return { ...found(context.store.unitsOfMeasure.get(code)) };
}

function shapeUnit(request: UnitOfMeasureInput) {
  return { ...shapeBase(request), unEce20Code: unEceCode(request.unEce20Code), taxCodes: taxCodes(request.taxCodes) };
}

/** SC-12: alta en `Inactive` con versión 1. */
export function createUnitOfMeasure(context: MockContext, request: UnitOfMeasureInput): ServiceCatalogCreatedResponse {
  const input = shapeUnit(request);
  const code = newCode(context.store.unitsOfMeasure, input.rawCode, UNIT_CODES);
  context.store.unitsOfMeasure.set(code, { code, name: input.name, description: null, isActive: false, version: 1, unEce20Code: input.unEce20Code, taxCodes: input.taxCodes, dimension: null, measurementSystem: null, conversion: null });
  return { code, version: 1 };
}

/** SC-13: cambia el nombre y el código UN/ECE y los tributarios; el código no cambia. */
export function changeUnitOfMeasure(context: MockContext, code: string, request: UnitOfMeasureInput, ifMatch: number): WriteResult {
  const input = shapeUnit(request);
  const record = locate(context.store.unitsOfMeasure, code, ifMatch);
  sameCode(input.rawCode, record, UNIT_CODES);
  return replace(context.store.unitsOfMeasure, { ...record, name: input.name, unEce20Code: input.unEce20Code, taxCodes: input.taxCodes });
}

/** SC-14. */
export function activateUnitOfMeasure(context: MockContext, code: string, ifMatch: number): WriteResult {
  return setActive(context.store.unitsOfMeasure, { code, ifMatch, active: true }, UNIT_CODES);
}

/** SC-15: los servicios que la tienen la conservan. */
export function deactivateUnitOfMeasure(context: MockContext, code: string, ifMatch: number): WriteResult {
  return setActive(context.store.unitsOfMeasure, { code, ifMatch, active: false }, UNIT_CODES);
}
