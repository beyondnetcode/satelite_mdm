import {
  CONTAINER_FEET_MAX,
  CONTAINER_FEET_MIN,
  LOGISTICS_CODE_PATTERN,
  LOGISTICS_NAME_MAX,
  CUSTOMS_CODE_MAX,
  isKnownRegimeAxis,
  isLogisticsCurrent,
  normalizeLogisticsCode,
  teuOf,
  type ContainerCatalogFilter,
  type ContainerSize,
  type ContainerSizeInput,
  type ContainerSizeList,
  type ContainerTechnology,
  type ContainerTechnologyInput,
  type ContainerTechnologyList,
  type ProductType,
  type ProductTypeInput,
  type ProductTypeList,
  SHIPMENT_MODALITIES,
  type ShipmentModality,
  type ShipmentType,
  type ShipmentTypeInput,
  type ShipmentTypeList,
  type ContainerType,
  type ContainerTypeInput,
  type ContainerTypeList,
  type LogisticsCreatedResponse,
  type LogisticsDeactivateRequest,
  type OperationRegime,
  type OperationRegimeChange,
  type OperationRegimeFilter,
  type OperationRegimeInput,
  type OperationRegimeList,
  type OperationType,
  type OperationTypeFilter,
  type OperationTypeInput,
  type OperationTypeList,
  type WriteResult,
} from '@mdm/contracts';
import { checkReason, found, optionalDate, optionalText, requireText, type MockContext } from './context.ts';
import { conflict, forbidden, invalid, outOfRange, preconditionFailed, regimeHasActiveTypes, unprocessable } from './errors.ts';
import type {
  ContainerSizeRecord,
  ContainerTechnologyRecord,
  ContainerTypeRecord,
  LogisticsRecord,
  OperationRegimeRecord,
  OperationTypeRecord,
  ProductTypeRecord,
  ShipmentTypeRecord,
} from './logistics-catalogs.ts';
import { requireOrdered } from './service-rules.ts';

/*
 * Catálogos de operación logística (API-MDM-005 0.3.0 §3.1 a §3.5). Cada registro es su propio agregado, con su versión
 * y el código como clave inmutable y no reutilizable (también frente a los inactivos). Nace `Inactive`; la primera
 * activación de un sembrado es su validación. Orden de evaluación (§2): `400` → `404` → `412` → `422` → `409`.
 */

type CatalogRecord = LogisticsRecord;

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

function common(record: CatalogRecord) {
  return {
    code: record.code,
    name: record.name,
    validFrom: record.validFrom,
    validTo: record.validTo,
    status: record.status,
    seeded: record.seeded,
    firstActivatedAt: record.firstActivatedAt,
    firstActivatedBy: record.firstActivatedBy,
    version: record.version,
  };
}

function toOperationType(record: OperationTypeRecord): OperationType {
  return { ...common(record), regimeCode: record.regimeCode, customsCode: record.customsCode };
}

function toOperationRegime(record: OperationRegimeRecord): OperationRegime {
  return { ...common(record), countryCode: record.countryCode, axis: record.axis };
}

const byCode = (a: CatalogRecord, b: CatalogRecord): number => a.code.localeCompare(b.code);

function checkAsOf(asOf: string | null): void {
  if (asOf !== null && !(CIVIL_DATE.test(asOf) && Number.isFinite(Date.parse(asOf)))) invalid('asOf', 'validation.date_invalid');
}

/** OT-01: lista completa por código (exenta del filtro mínimo, D-090); con `asOf`, solo lo vigente ese día. */
export function listOperationTypes(context: MockContext, filter: OperationTypeFilter): OperationTypeList {
  checkAsOf(filter.asOf);
  const items = [...context.store.operationTypes.values()]
    .filter((record) => filter.includeInactive || record.status === 'Active')
    .filter((record) => filter.asOf === null || isLogisticsCurrent(record, filter.asOf))
    .toSorted(byCode)
    .map(toOperationType);
  return { items };
}

/** OT-03. */
export function getOperationType(context: MockContext, code: string): OperationType {
  return toOperationType(found(context.store.operationTypes.get(code)));
}

/** RG-01: por país; sin país, todos. */
export function listOperationRegimes(context: MockContext, filter: OperationRegimeFilter): OperationRegimeList {
  if (filter.countryCode !== null && !/^[A-Z]{2}$/.test(filter.countryCode)) invalid('countryCode', 'validation.country_code_invalid');
  const items = [...context.store.operationRegimes.values()]
    .filter((record) => filter.includeInactive || record.status === 'Active')
    .filter((record) => filter.countryCode === null || record.countryCode === filter.countryCode)
    .toSorted(byCode)
    .map(toOperationRegime);
  return { items };
}

/** RG-03. */
export function getOperationRegime(context: MockContext, code: string): OperationRegime {
  return toOperationRegime(found(context.store.operationRegimes.get(code)));
}

interface Shaped {
  readonly rawCode: string;
  readonly name: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado pedido en el mismo cuerpo (D-1062); `undefined` no lo cambia. */
  readonly active: boolean | undefined;
}

/** Forma (`400`) común: código presente, nombre y vigencia ordenada. */
function shape(request: { readonly code: string; readonly name: string; readonly validFrom: string | null; readonly validTo: string | null; readonly active?: boolean }): Shaped {
  const rawCode = requireText('code', request.code, 100, 'code');
  const name = requireText('name', request.name, LOGISTICS_NAME_MAX, 'name');
  const validFrom = optionalDate('validFrom', request.validFrom);
  const validTo = optionalDate('validTo', request.validTo);
  requireOrdered(validFrom, validTo);
  return { rawCode, name, validFrom, validTo, active: request.active };
}

/** Código del alta normalizado: `422` `logistics.code_invalid` si no cumple el patrón de §2. */
function newCode(raw: string): string {
  const code = normalizeLogisticsCode(raw);
  if (!LOGISTICS_CODE_PATTERN.test(code)) unprocessable('logistics.code_invalid');
  return code;
}

function audit(context: MockContext) {
  return {
    status: 'Inactive' as const,
    seeded: false,
    firstActivatedAt: null,
    firstActivatedBy: null,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
}

function locate<T extends CatalogRecord>(record: T | undefined, ifMatch: number): T {
  const located = found(record);
  if (located.version !== ifMatch) preconditionFailed();
  return located;
}

function touch(context: MockContext, record: CatalogRecord): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

function activate(context: StatusContext, record: CatalogRecord): WriteResult {
  if (record.status === 'Active') conflict('logistics.already_active');
  if (context.canValidateSeeded === false) requireSeedValidator({ ...context, canValidateSeeded: false }, record);
  record.status = 'Active';
  if (record.firstActivatedAt === null) {
    record.firstActivatedAt = context.clock.now();
    record.firstActivatedBy = context.actor;
  }
  return touch(context, record);
}

function deactivate(context: MockContext, record: CatalogRecord): WriteResult {
  if (record.status === 'Inactive') conflict('logistics.already_inactive');
  record.status = 'Inactive';
  return touch(context, record);
}

// --- Tipo de operación ---

interface ShapedType extends Shaped {
  readonly regimeCode: string;
  readonly customsCode: string | null;
}

function shapeType(request: OperationTypeInput): ShapedType {
  const base = shape(request);
  const regimeCode = requireText('regimeCode', request.regimeCode, 50, 'regime_code');
  const customsCode = optionalText('customsCode', request.customsCode, CUSTOMS_CODE_MAX, 'customs_code');
  return { ...base, regimeCode, customsCode };
}

/** `409` si el régimen está inactivo o por decidir: solo cuando el tipo queda activo (D-1062, §3.1). */
function requireActiveRegime(context: MockContext, regimeCode: string | null): void {
  if (regimeCode === null || context.store.operationRegimes.get(regimeCode)?.status !== 'Active') conflict('logistics.regime_inactive');
}

/** Contexto de las escrituras del tipo y del régimen: además, si el portador valida sembrados (`logistics.approve`). */
export interface LogisticsWriteContext extends MockContext {
  readonly canValidateSeeded: boolean;
}

/** Contexto de cualquier escritura de estado: sin el dato del permiso (pruebas directas), no se comprueba. */
type StatusContext = MockContext & { readonly canValidateSeeded?: boolean };

/** Activar un sembrado que nunca se activó es validarlo (§2, D-1062): sin `logistics.approve`, `403`. */
function requireSeedValidator(context: LogisticsWriteContext, record: CatalogRecord): void {
  if (record.seeded && record.firstActivatedAt === null && !context.canValidateSeeded) forbidden();
}

/**
 * Estado pedido en el mismo cuerpo (D-1062, atómico): se aplica solo tras pasar todas las reglas, con la misma subida de
 * versión que los datos. Antes de llamarla no se ha escrito nada.
 */
function applyActive(context: MockContext, record: CatalogRecord, active: boolean | undefined): void {
  if (active === undefined || (active ? record.status === 'Active' : record.status === 'Inactive')) return;
  record.status = active ? 'Active' : 'Inactive';
  if (active && record.firstActivatedAt === null) {
    record.firstActivatedAt = context.clock.now();
    record.firstActivatedBy = context.actor;
  }
}

/** Los tipos activos de un régimen, por código (RG-06 y RG-04 con `active: false`). */
function activeTypesOf(context: MockContext, regimeCode: string): readonly string[] {
  return [...context.store.operationTypes.values()].filter((type) => type.status === 'Active' && type.regimeCode === regimeCode).map((type) => type.code).toSorted();
}

/**
 * OT-02: alta con versión 1; `validFrom` nulo es «vigente desde siempre», como en `mdm-api`. Nace inactiva y admite un
 * régimen inactivo; con `active: true` nace activa en la misma escritura, y con el régimen inactivo es `409` sin crear nada
 * (D-1062).
 */
export function createOperationType(context: LogisticsWriteContext, request: OperationTypeInput): LogisticsCreatedResponse {
  const input = shapeType(request);
  const code = newCode(input.rawCode);
  if (!context.store.operationRegimes.has(input.regimeCode)) unprocessable('logistics.regime_unknown');
  if (context.store.operationTypes.has(code)) conflict('logistics.code_not_unique');
  if (request.active === true) requireActiveRegime(context, input.regimeCode);
  const record = {
    ...audit(context),
    code,
    name: input.name,
    validFrom: input.validFrom,
    validTo: input.validTo,
    regimeCode: input.regimeCode,
    customsCode: input.customsCode,
  };
  applyActive(context, record, request.active);
  context.store.operationTypes.set(code, record);
  return { code, version: 1 };
}

/**
 * OT-04: nombre, régimen, código aduanero y vigencia. El código del cuerpo debe ser el de la ruta. A un tipo inactivo se le
 * asigna cualquier régimen del catálogo, también inactivo (D-1062); a uno activo, cambiarlo a otro inactivo es `409`
 * (conservar el suyo, aunque se haya desactivado, no lo es), como `mdm-api`.
 */
export function changeOperationType(context: LogisticsWriteContext, code: string, request: OperationTypeInput, ifMatch: number): WriteResult {
  const input = shapeType(request);
  const record = locate(context.store.operationTypes.get(code), ifMatch);
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  if (!context.store.operationRegimes.has(input.regimeCode)) unprocessable('logistics.regime_unknown');
  const wasActive = record.status === 'Active';
  if (request.active === true && !wasActive) requireSeedValidator(context, record);
  // D-1062: si el tipo queda activo, el régimen debe estarlo, salvo que ya lo estuviera y conserve el suyo.
  if ((request.active ?? wasActive) && !(wasActive && input.regimeCode === record.regimeCode)) requireActiveRegime(context, input.regimeCode);
  applyActive(context, record, request.active);
  record.name = input.name;
  record.regimeCode = input.regimeCode;
  record.customsCode = input.customsCode;
  record.validFrom = input.validFrom;
  record.validTo = input.validTo;
  return touch(context, record);
}

/**
 * OT-05: exige un régimen activo. Un régimen por decidir (`null`) también es `409` `logistics.regime_inactive`
 * (PROPUESTA: el contrato no tiene código propio; UX-MDM-005 US-CEX-027 pide `409`).
 */
export function activateOperationType(context: LogisticsWriteContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context.store.operationTypes.get(code), ifMatch);
  if (record.status === 'Active') conflict('logistics.already_active');
  requireSeedValidator(context, record);
  const regime = record.regimeCode === null ? undefined : context.store.operationRegimes.get(record.regimeCode);
  if (regime?.status !== 'Active') conflict('logistics.regime_inactive');
  return activate(context, record);
}

/** OT-06: desactiva; lo que SIL ya registró con el código no cambia (RC-10). */
export function deactivateOperationType(context: MockContext, code: string, request: LogisticsDeactivateRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  return deactivate(context, locate(context.store.operationTypes.get(code), ifMatch));
}

// --- Régimen ---

/** La lectura trata el eje como enumeración abierta; la escritura solo admite los conocidos (400, como `mdm-api`). */
function requireAxis(axis: string): string {
  const clean = requireText('axis', axis, 50, 'axis');
  return isKnownRegimeAxis(clean) ? clean : invalid('axis', 'validation.value_invalid');
}

/** RG-02: el país debe existir en Geografía (`422` `logistics.country_unknown`) y queda fijo; periodo opcional (D-1062). */
export function createOperationRegime(context: LogisticsWriteContext, request: OperationRegimeInput): LogisticsCreatedResponse {
  const input = shape(request);
  const axis = requireAxis(request.axis);
  const countryCode = requireText('countryCode', request.countryCode, 2, 'country_code');
  const code = newCode(input.rawCode);
  if (!context.store.geoCountries.has(countryCode)) unprocessable('logistics.country_unknown');
  if (context.store.operationRegimes.has(code)) conflict('logistics.code_not_unique');
  const record = { ...audit(context), code, name: input.name, validFrom: input.validFrom, validTo: input.validTo, countryCode, axis };
  applyActive(context, record, request.active);
  context.store.operationRegimes.set(code, record);
  return { code, version: 1 };
}

/** RG-04: nombre, eje y vigencia; con `active`, el estado en la misma escritura (D-1062): o todo o nada. */
export function changeOperationRegime(context: LogisticsWriteContext, code: string, request: OperationRegimeChange, ifMatch: number): WriteResult {
  const input = shape(request);
  const axis = requireAxis(request.axis);
  const record = locate(context.store.operationRegimes.get(code), ifMatch);
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  if (request.active === true && record.status !== 'Active') requireSeedValidator(context, record);
  if (request.active === false && record.status === 'Active') {
    const activeTypes = activeTypesOf(context, code);
    if (activeTypes.length > 0) regimeHasActiveTypes(activeTypes);
  }
  applyActive(context, record, request.active);
  record.name = input.name;
  record.axis = axis;
  record.validFrom = input.validFrom;
  record.validTo = input.validTo;
  return touch(context, record);
}

/** RG-05: la primera activación de un sembrado es su validación (`403` sin `logistics.approve`). */
export function activateOperationRegime(context: LogisticsWriteContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context.store.operationRegimes.get(code), ifMatch);
  if (record.status !== 'Active') requireSeedValidator(context, record);
  return activate(context, record);
}

/** RG-06: con tipos de operación activos que lo usan, `409` `logistics.regime_has_active_types` con su lista (D-1062). */
export function deactivateOperationRegime(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context.store.operationRegimes.get(code), ifMatch);
  if (record.status === 'Inactive') conflict('logistics.already_inactive');
  const activeTypes = activeTypesOf(context, code);
  if (activeTypes.length > 0) regimeHasActiveTypes(activeTypes);
  return deactivate(context, record);
}

// --- Catálogos de contenedor (§3.3 a §3.5) ---

function toContainerType(record: ContainerTypeRecord): ContainerType {
  return { ...common(record), isReefer: record.isReefer };
}

/** El TEU no se guarda: se calcula al responder, como en `mdm-api` (§3.4). */
function toContainerSize(record: ContainerSizeRecord): ContainerSize {
  return { ...common(record), feet: record.feet, teu: teuOf(record.feet) };
}

function toContainerTechnology(record: ContainerTechnologyRecord): ContainerTechnology {
  return common(record);
}

function listed<R extends CatalogRecord, T>(records: Iterable<R>, filter: ContainerCatalogFilter, map: (record: R) => T): { readonly items: readonly T[] } {
  return { items: [...records].filter((record) => filter.includeInactive || record.status === 'Active').toSorted(byCode).map(map) };
}

/**
 * Alta común: código normalizado y único en su catálogo, también frente a los inactivos; `validFrom` nulo es «vigente desde
 * siempre» (D-1062). Con `active: true` nace activa en la misma escritura.
 */
function created<R extends CatalogRecord>(
  context: MockContext,
  catalog: Map<string, R>,
  input: Shaped & { readonly code: string },
  record: (base: ReturnType<typeof audit> & Pick<CatalogRecord, 'code' | 'name' | 'validFrom' | 'validTo'>) => R,
): LogisticsCreatedResponse {
  const { code } = input;
  if (catalog.has(code)) conflict('logistics.code_not_unique');
  const row = record({ ...audit(context), code, name: input.name, validFrom: input.validFrom, validTo: input.validTo });
  applyActive(context, row, input.active);
  catalog.set(code, row);
  return { code, version: 1 };
}

/**
 * Corrección común: el código del cuerpo debe ser el de la ruta; nombre, vigencia y, con `active`, el estado en la misma
 * escritura (D-1062). Se llama tras comprobar las reglas propias del catálogo: si una falló, no se llega aquí.
 */
function corrected(context: StatusContext, record: CatalogRecord, input: Shaped): void {
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  if (input.active === true && record.status !== 'Active' && context.canValidateSeeded === false) requireSeedValidator({ ...context, canValidateSeeded: false }, record);
  applyActive(context, record, input.active);
  record.name = input.name;
  record.validFrom = input.validFrom;
  record.validTo = input.validTo;
}

/** ¿Se activó alguna vez? Desde entonces la marca «Refrigerado» y los pies quedan fijos (§3.3 y §3.4, _propuesta_). */
const everActivated = (record: CatalogRecord): boolean => record.firstActivatedAt !== null;

// Tipo de contenedor.

function requireReefer(value: unknown): boolean {
  return typeof value === 'boolean' ? value : invalid('isReefer', 'validation.is_reefer_required');
}

/** CT-01. */
export function listContainerTypes(context: MockContext, filter: ContainerCatalogFilter): ContainerTypeList {
  return listed(context.store.containerTypes.values(), filter, toContainerType);
}

/** CT-03. */
export function getContainerType(context: MockContext, code: string): ContainerType {
  return toContainerType(found(context.store.containerTypes.get(code)));
}

/** CT-02: alta en `Inactive`. */
export function createContainerType(context: MockContext, request: ContainerTypeInput): LogisticsCreatedResponse {
  const input = shape(request);
  const isReefer = requireReefer(request.isReefer);
  const code = newCode(input.rawCode);
  return created(context, context.store.containerTypes, { ...input, code }, (base) => ({ ...base, isReefer }));
}

/** CT-04: con el tipo ya activado alguna vez, otro valor de `isReefer` es `409` `logistics.container_type.reefer_locked`. */
export function changeContainerType(context: MockContext, code: string, request: ContainerTypeInput, ifMatch: number): WriteResult {
  const input = shape(request);
  const isReefer = requireReefer(request.isReefer);
  const record = locate(context.store.containerTypes.get(code), ifMatch);
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  if (isReefer !== record.isReefer && everActivated(record)) conflict('logistics.container_type.reefer_locked');
  corrected(context, record, input);
  record.isReefer = isReefer;
  return touch(context, record);
}

/** CT-05. */
export function activateContainerType(context: MockContext, code: string, ifMatch: number): WriteResult {
  return activate(context, locate(context.store.containerTypes.get(code), ifMatch));
}

/** CT-06. */
export function deactivateContainerType(context: MockContext, code: string, ifMatch: number): WriteResult {
  return deactivate(context, locate(context.store.containerTypes.get(code), ifMatch));
}

// Tamaño de contenedor.

/** Forma de los pies (`400`): un entero. */
function feetShape(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : invalid('feet', 'validation.feet_invalid');
}

/** Rango de los pies (`422` `validation.out_of_range`, §3.4): de 10 a 60. */
function feetInRange(feet: number): number {
  return feet < CONTAINER_FEET_MIN || feet > CONTAINER_FEET_MAX ? outOfRange('feet') : feet;
}

/** CZ-01. */
export function listContainerSizes(context: MockContext, filter: ContainerCatalogFilter): ContainerSizeList {
  return listed(context.store.containerSizes.values(), filter, toContainerSize);
}

/** CZ-03. */
export function getContainerSize(context: MockContext, code: string): ContainerSize {
  return toContainerSize(found(context.store.containerSizes.get(code)));
}

/** CZ-02: alta en `Inactive`; el orden de §2 pone el `422` de los pies antes del `409` del código. */
export function createContainerSize(context: MockContext, request: ContainerSizeInput): LogisticsCreatedResponse {
  const input = shape(request);
  const raw = feetShape(request.feet);
  const code = newCode(input.rawCode);
  const feet = feetInRange(raw);
  return created(context, context.store.containerSizes, { ...input, code }, (base) => ({ ...base, feet }));
}

/** CZ-04: con el tamaño ya activado alguna vez, otros pies son `409` `logistics.container_size.feet_locked`. */
export function changeContainerSize(context: MockContext, code: string, request: ContainerSizeInput, ifMatch: number): WriteResult {
  const input = shape(request);
  const raw = feetShape(request.feet);
  const record = locate(context.store.containerSizes.get(code), ifMatch);
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  const feet = feetInRange(raw);
  if (feet !== record.feet && everActivated(record)) conflict('logistics.container_size.feet_locked');
  corrected(context, record, input);
  record.feet = feet;
  return touch(context, record);
}

/** CZ-05. */
export function activateContainerSize(context: MockContext, code: string, ifMatch: number): WriteResult {
  return activate(context, locate(context.store.containerSizes.get(code), ifMatch));
}

/** CZ-06. */
export function deactivateContainerSize(context: MockContext, code: string, ifMatch: number): WriteResult {
  return deactivate(context, locate(context.store.containerSizes.get(code), ifMatch));
}

// Tecnología de contenedor.

/** CX-01. */
export function listContainerTechnologies(context: MockContext, filter: ContainerCatalogFilter): ContainerTechnologyList {
  return listed(context.store.containerTechnologies.values(), filter, toContainerTechnology);
}

/** CX-03. */
export function getContainerTechnology(context: MockContext, code: string): ContainerTechnology {
  return toContainerTechnology(found(context.store.containerTechnologies.get(code)));
}

/** CX-02: alta en `Inactive`. */
export function createContainerTechnology(context: MockContext, request: ContainerTechnologyInput): LogisticsCreatedResponse {
  const input = shape(request);
  return created(context, context.store.containerTechnologies, { ...input, code: newCode(input.rawCode) }, (base) => base);
}

/** CX-04: nombre y vigencia. */
export function changeContainerTechnology(context: MockContext, code: string, request: ContainerTechnologyInput, ifMatch: number): WriteResult {
  const input = shape(request);
  const record = locate(context.store.containerTechnologies.get(code), ifMatch);
  corrected(context, record, input);
  return touch(context, record);
}

/** CX-05. */
export function activateContainerTechnology(context: MockContext, code: string, ifMatch: number): WriteResult {
  return activate(context, locate(context.store.containerTechnologies.get(code), ifMatch));
}

/** CX-06. */
export function deactivateContainerTechnology(context: MockContext, code: string, ifMatch: number): WriteResult {
  return deactivate(context, locate(context.store.containerTechnologies.get(code), ifMatch));
}

// --- Tipo de producto y tipo de embarque (§3.10 y §3.11, propuesta 0.7.0) ---

function toProductType(record: ProductTypeRecord): ProductType {
  return common(record);
}

function toShipmentType(record: ShipmentTypeRecord): ShipmentType {
  return { ...common(record), modality: record.modality };
}

/** Modalidad obligatoria (`400`) y una de las ocho (`422` `logistics.shipment_type.modality_invalid`), como `mdm-api`. */
function modalityOf(raw: unknown): ShipmentModality {
  const text = requireText('modality', typeof raw === 'string' ? raw : '', 20, 'modality');
  return (SHIPMENT_MODALITIES as readonly string[]).includes(text) ? (text as ShipmentModality) : unprocessable('logistics.shipment_type.modality_invalid');
}

/** PT-01. */
export function listProductTypes(context: MockContext, filter: ContainerCatalogFilter): ProductTypeList {
  return listed(context.store.productTypes.values(), filter, toProductType);
}

/** PT-03. */
export function getProductType(context: MockContext, code: string): ProductType {
  return toProductType(found(context.store.productTypes.get(code)));
}

/** PT-02: alta en `Inactive`. */
export function createProductType(context: MockContext, request: ProductTypeInput): LogisticsCreatedResponse {
  const input = shape(request);
  return created(context, context.store.productTypes, { ...input, code: newCode(input.rawCode) }, (base) => base);
}

/** PT-04: nombre y vigencia. */
export function changeProductType(context: MockContext, code: string, request: ProductTypeInput, ifMatch: number): WriteResult {
  const input = shape(request);
  const record = locate(context.store.productTypes.get(code), ifMatch);
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  corrected(context, record, input);
  return touch(context, record);
}

/** PT-05. */
export function activateProductType(context: MockContext, code: string, ifMatch: number): WriteResult {
  return activate(context, locate(context.store.productTypes.get(code), ifMatch));
}

/** PT-06. */
export function deactivateProductType(context: MockContext, code: string, ifMatch: number): WriteResult {
  return deactivate(context, locate(context.store.productTypes.get(code), ifMatch));
}

/** ST-01. */
export function listShipmentTypes(context: MockContext, filter: ContainerCatalogFilter): ShipmentTypeList {
  return listed(context.store.shipmentTypes.values(), filter, toShipmentType);
}

/** ST-03. */
export function getShipmentType(context: MockContext, code: string): ShipmentType {
  return toShipmentType(found(context.store.shipmentTypes.get(code)));
}

/** ST-02: alta en `Inactive`; el `422` de la modalidad va antes del `409` del código (§2). */
export function createShipmentType(context: MockContext, request: ShipmentTypeInput): LogisticsCreatedResponse {
  const input = shape(request);
  const code = newCode(input.rawCode);
  const modality = modalityOf(request.modality);
  return created(context, context.store.shipmentTypes, { ...input, code }, (base) => ({ ...base, modality }));
}

/** ST-04: nombre, modalidad y vigencia; la modalidad se puede cambiar también tras activarse. */
export function changeShipmentType(context: MockContext, code: string, request: ShipmentTypeInput, ifMatch: number): WriteResult {
  const input = shape(request);
  const record = locate(context.store.shipmentTypes.get(code), ifMatch);
  if (normalizeLogisticsCode(input.rawCode) !== record.code) unprocessable('logistics.code_immutable');
  const modality = modalityOf(request.modality);
  corrected(context, record, input);
  record.modality = modality;
  return touch(context, record);
}

/** ST-05. */
export function activateShipmentType(context: MockContext, code: string, ifMatch: number): WriteResult {
  return activate(context, locate(context.store.shipmentTypes.get(code), ifMatch));
}

/** ST-06. */
export function deactivateShipmentType(context: MockContext, code: string, ifMatch: number): WriteResult {
  return deactivate(context, locate(context.store.shipmentTypes.get(code), ifMatch));
}
