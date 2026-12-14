import {
  DANGEROUS_GOODS_CLASS_CODE_PATTERN,
  DANGEROUS_GOODS_DESCRIPTION_MAX,
  DANGEROUS_GOODS_DIVISION_CODE_PATTERN,
  DANGEROUS_GOODS_NAME_MAX,
  normalizeDangerousGoodsCode,
  type DangerousGoodsClass,
  type DangerousGoodsClassChange,
  type DangerousGoodsClassFilter,
  type DangerousGoodsClassList,
  type DangerousGoodsDivision,
  type DangerousGoodsDivisionFilter,
  type DangerousGoodsDivisionInput,
  type DangerousGoodsDivisionList,
  type LogisticsCreatedResponse,
  type LogisticsDeactivateRequest,
  type WriteResult,
} from '@mdm/contracts';
import { checkReason, found, optionalDate, optionalText, requireText, type MockContext } from './context.ts';
import type { DangerousGoodsClassRecord, DangerousGoodsDivisionRecord } from './dangerous-goods-catalogs.ts';
import { conflict, forbidden, invalid, preconditionFailed, unprocessable } from './errors.ts';
import { requireOrdered } from './service-rules.ts';

/*
 * Clases IMO (API-MDM-005 0.6.0 §3.7 y §3.8): categorías (DG-01 a DG-05, sin alta a mano) e IMO (DD-01 a DD-06). Cada
 * registro es su propio agregado, con su versión; el código es la clave, inmutable y no reutilizable. Ninguna escritura
 * va en cascada. Orden de evaluación (§2): `400` → `404` → `412` → `422` → `409`; las reglas del alta del IMO, en el
 * orden de §3.8.
 */

type CatalogRecord = DangerousGoodsClassRecord | DangerousGoodsDivisionRecord;

const byCode = (a: { readonly code: string }, b: { readonly code: string }): number => a.code.localeCompare(b.code);

function audit(record: CatalogRecord) {
  return {
    code: record.code,
    name: record.name,
    description: record.description,
    validFrom: record.validFrom,
    validTo: record.validTo,
    status: record.status,
    seeded: record.seeded,
    firstActivatedAt: record.firstActivatedAt,
    firstActivatedBy: record.firstActivatedBy,
    version: record.version,
    deactivationReason: record.deactivationReason,
    createdAt: record.createdAt,
    createdBy: record.createdBy,
    updatedAt: record.updatedAt,
    updatedBy: record.updatedBy,
  };
}

function divisionsOf(context: MockContext, classCode: string): readonly DangerousGoodsDivisionRecord[] {
  return [...context.store.dangerousGoodsDivisions.values()].filter((division) => division.classCode === classCode);
}

function toClass(context: MockContext, record: DangerousGoodsClassRecord): DangerousGoodsClass {
  const divisions = divisionsOf(context, record.code);
  return {
    ...audit(record),
    hasDivisions: record.hasDivisions,
    divisionCount: divisions.length,
    activeDivisionCount: divisions.filter((division) => division.status === 'Active').length,
  };
}

function toDivision(record: DangerousGoodsDivisionRecord): DangerousGoodsDivision {
  return { ...audit(record), classCode: record.classCode };
}

interface Shaped {
  readonly rawCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado pedido en el mismo cuerpo (D-1062); `undefined` no lo cambia. */
  readonly active: boolean | undefined;
}

/** Forma (`400`) común: código presente, nombre de 1 a 200, descripción hasta 500 y vigencia ordenada (§3.7). */
function shape(request: DangerousGoodsClassChange): Shaped {
  const rawCode = requireText('code', request.code, 20, 'code');
  const name = requireText('name', request.name, DANGEROUS_GOODS_NAME_MAX, 'name');
  const description = optionalText('description', request.description, DANGEROUS_GOODS_DESCRIPTION_MAX, 'description');
  const validFrom = optionalDate('validFrom', request.validFrom);
  const validTo = optionalDate('validTo', request.validTo);
  requireOrdered(validFrom, validTo);
  return { rawCode, name, description, validFrom, validTo, active: request.active };
}

function locate<T extends CatalogRecord>(record: T | undefined, ifMatch: number): T {
  const located = found(record);
  if (located.version !== ifMatch) preconditionFailed();
  return located;
}

function touch(context: MockContext, record: CatalogRecord): WriteResult {
  context.store.dangerousGoodsCatalogVersion += 1;
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** Contexto de las escrituras: si el portador valida sembrados (D-1062); sin el dato (pruebas directas), no se comprueba. */
type StatusContext = MockContext & { readonly canValidateSeeded?: boolean };

/** Activar un sembrado que nunca se activó es validarlo (§2, D-1062): sin `logistics.approve`, `403`. */
function requireSeedValidator(context: StatusContext, record: CatalogRecord): void {
  if (context.canValidateSeeded === false && record.seeded && record.firstActivatedAt === null) forbidden();
}

/** Nombre, descripción, vigencia y, con `active`, el estado en la misma escritura (D-1062): las reglas ya pasaron. */
function corrected(context: StatusContext, record: CatalogRecord, input: Shaped): WriteResult {
  if (input.active === true && record.status !== 'Active') requireSeedValidator(context, record);
  if (input.active !== undefined && input.active !== (record.status === 'Active')) {
    record.status = input.active ? 'Active' : 'Inactive';
    if (input.active) {
      record.deactivationReason = null;
      if (record.firstActivatedAt === null) {
        record.firstActivatedAt = context.clock.now();
        record.firstActivatedBy = context.actor;
      }
    }
  }
  record.name = input.name;
  record.description = input.description;
  record.validFrom = input.validFrom;
  record.validTo = input.validTo;
  return touch(context, record);
}

/** La primera activación de un sembrado es su validación (§2): queda quién y cuándo. */
function activate(context: MockContext, record: CatalogRecord): WriteResult {
  record.status = 'Active';
  // El motivo se devuelve mientras siga desactivado (OpenAPI 0.4.0 de API-MDM-005).
  record.deactivationReason = null;
  if (record.firstActivatedAt === null) {
    record.firstActivatedAt = context.clock.now();
    record.firstActivatedBy = context.actor;
  }
  return touch(context, record);
}

/** Guarda el motivo de la desactivación (opcional, hasta 500); reactivar lo limpia. */
function deactivate(context: MockContext, record: CatalogRecord, reason: string | null): WriteResult {
  record.status = 'Inactive';
  const clean = reason?.trim() ?? '';
  record.deactivationReason = clean === '' ? null : clean;
  return touch(context, record);
}

// --- Categoría IMO (§3.7) ---

/** DG-01: las nueve categorías por código. */
export function listDangerousGoodsClasses(context: MockContext, filter: DangerousGoodsClassFilter): DangerousGoodsClassList {
  const items = [...context.store.dangerousGoodsClasses.values()]
    .filter((record) => filter.includeInactive || record.status === 'Active')
    .toSorted(byCode)
    .map((record) => toClass(context, record));
  return { items };
}

/** DG-02. */
export function getDangerousGoodsClass(context: MockContext, code: string): DangerousGoodsClass {
  return toClass(context, found(context.store.dangerousGoodsClasses.get(code)));
}

/** DG-03: nombre, descripción y vigencia; el código del cuerpo debe ser el de la ruta. */
export function changeDangerousGoodsClass(context: StatusContext, code: string, request: DangerousGoodsClassChange, ifMatch: number): WriteResult {
  const input = shape(request);
  const record = locate(context.store.dangerousGoodsClasses.get(code), ifMatch);
  if (normalizeDangerousGoodsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  // D-1062: desactivarla en el mismo cuerpo con IMO activos es 409 y no cambia nada.
  if (input.active === false && record.status === 'Active' && divisionsOf(context, code).some((division) => division.status === 'Active')) conflict('logistics.dangerous_goods_class_in_use');
  return corrected(context, record, input);
}

/** DG-04. */
export function activateDangerousGoodsClass(context: StatusContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context.store.dangerousGoodsClasses.get(code), ifMatch);
  if (record.status === 'Active') conflict('logistics.already_active');
  requireSeedValidator(context, record);
  return activate(context, record);
}

/** DG-05: con algún IMO activo, `409` `logistics.dangerous_goods_class_in_use` (sin cascada, §3.8). */
export function deactivateDangerousGoodsClass(context: MockContext, code: string, request: LogisticsDeactivateRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const record = locate(context.store.dangerousGoodsClasses.get(code), ifMatch);
  if (record.status === 'Inactive') conflict('logistics.already_inactive');
  if (divisionsOf(context, code).some((division) => division.status === 'Active')) conflict('logistics.dangerous_goods_class_in_use');
  return deactivate(context, record, request.reason);
}

// --- IMO (§3.8) ---

/** DD-01: por código; con `classCode`, solo los de esa categoría. */
export function listDangerousGoodsDivisions(context: MockContext, filter: DangerousGoodsDivisionFilter): DangerousGoodsDivisionList {
  if (filter.classCode !== null && !DANGEROUS_GOODS_CLASS_CODE_PATTERN.test(filter.classCode)) invalid('classCode', 'validation.class_code_invalid');
  const items = [...context.store.dangerousGoodsDivisions.values()]
    .filter((record) => filter.includeInactive || record.status === 'Active')
    .filter((record) => filter.classCode === null || record.classCode === filter.classCode)
    .toSorted(byCode)
    .map(toDivision);
  return { items };
}

/** DD-03. */
export function getDangerousGoodsDivision(context: MockContext, code: string): DangerousGoodsDivision {
  return toDivision(found(context.store.dangerousGoodsDivisions.get(code)));
}

/** Reglas 1 a 4 de §3.8 (`422`): patrón, categoría existente, prefijo y forma según `hasDivisions`. */
function checkDivisionCode(context: MockContext, code: string, classCode: string): void {
  if (!DANGEROUS_GOODS_DIVISION_CODE_PATTERN.test(code)) unprocessable('logistics.code_invalid');
  const owner = context.store.dangerousGoodsClasses.get(classCode);
  if (owner === undefined) unprocessable('logistics.dangerous_goods_class_unknown');
  if (code.slice(0, 1) !== classCode) unprocessable('logistics.dangerous_goods_division.class_mismatch');
  if (owner.hasDivisions !== code.includes('.')) unprocessable('logistics.dangerous_goods_division.shape_mismatch');
}

/**
 * DD-02: alta en `Inactive` con `seeded: false`, también con la categoría inactiva (toda la siembra nace inactiva).
 * `validFrom` nulo se guarda nulo (sin fecha de inicio), como la siembra oficial.
 */
export function createDangerousGoodsDivision(context: MockContext, request: DangerousGoodsDivisionInput): LogisticsCreatedResponse {
  const input = shape(request);
  const code = normalizeDangerousGoodsCode(input.rawCode);
  const classCode = normalizeDangerousGoodsCode(request.classCode);
  checkDivisionCode(context, code, classCode);
  if (context.store.dangerousGoodsDivisions.has(code)) conflict('logistics.code_not_unique');
  const active = request.active === true;
  // D-1062: con `active` nace activo en la misma escritura; con la categoría inactiva, 409 y no se crea.
  if (active && context.store.dangerousGoodsClasses.get(classCode)?.status !== 'Active') conflict('logistics.dangerous_goods_class_inactive');
  context.store.dangerousGoodsCatalogVersion += 1;
  const now = context.clock.now();
  context.store.dangerousGoodsDivisions.set(code, {
    code,
    classCode,
    name: input.name,
    description: input.description,
    validFrom: input.validFrom,
    validTo: input.validTo,
    status: active ? 'Active' : 'Inactive',
    seeded: false,
    firstActivatedAt: active ? now : null,
    firstActivatedBy: active ? context.actor : null,
    version: 1,
    deactivationReason: null,
    createdAt: now,
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { code, version: 1 };
}

/** DD-04: `code` y `classCode` inmutables (`422` `logistics.code_immutable`); nombre, descripción y vigencia. */
export function changeDangerousGoodsDivision(context: StatusContext, code: string, request: DangerousGoodsDivisionInput, ifMatch: number): WriteResult {
  const input = shape(request);
  const record = locate(context.store.dangerousGoodsDivisions.get(code), ifMatch);
  const classCode = normalizeDangerousGoodsCode(request.classCode);
  if (normalizeDangerousGoodsCode(input.rawCode) !== record.code || classCode !== record.classCode) unprocessable('logistics.code_immutable');
  // D-1062: activarlo en el mismo cuerpo exige su categoría activa; si no, 409 y no cambia nada.
  if (input.active === true && record.status !== 'Active' && context.store.dangerousGoodsClasses.get(record.classCode)?.status !== 'Active') conflict('logistics.dangerous_goods_class_inactive');
  return corrected(context, record, input);
}

/** DD-05: exige su categoría activa (`409` `logistics.dangerous_goods_class_inactive`). */
export function activateDangerousGoodsDivision(context: StatusContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context.store.dangerousGoodsDivisions.get(code), ifMatch);
  if (record.status === 'Active') conflict('logistics.already_active');
  requireSeedValidator(context, record);
  if (context.store.dangerousGoodsClasses.get(record.classCode)?.status !== 'Active') conflict('logistics.dangerous_goods_class_inactive');
  return activate(context, record);
}

/** DD-06: con motivo opcional. */
export function deactivateDangerousGoodsDivision(context: MockContext, code: string, request: LogisticsDeactivateRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const record = locate(context.store.dangerousGoodsDivisions.get(code), ifMatch);
  if (record.status === 'Inactive') conflict('logistics.already_inactive');
  return deactivate(context, record, request.reason);
}
