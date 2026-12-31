import {
  CONTAINER_FEET_MAX,
  CONTAINER_FEET_MIN,
  LOGISTICS_CODE_PATTERN,
  CUSTOMS_CODE_MAX,
  isKnownRegimeAxis,
  isLogisticsCurrent,
  isLogisticsSelectable,
  normalizeLogisticsCode,
  SHIPMENT_MODALITIES,
  teuOf,
  type ContainerSize,
  type ContainerSizeInput,
  type ContainerTechnology,
  type ContainerTechnologyInput,
  type ContainerType,
  type ContainerTypeInput,
  type DangerousGoodsClass,
  type KnownRegimeAxis,
  type LogisticsCatalogItem,
  type OperationRegime,
  type OperationRegimeChange,
  type OperationRegimeInput,
  type OperationType,
  type OperationTypeInput,
  type ProductType,
  type ProductTypeInput,
  type ShipmentModality,
  type ShipmentType,
  type ShipmentTypeInput,
} from '@mdm/contracts';

/**
 * Catálogos de operación logística en la interfaz (UX-MDM-005 P-CEX-01 a P-CEX-03 y D-CEX-01 a D-CEX-06; API-MDM-005
 * 0.3.0 §3.1 a §3.5): tipos de operación, regímenes y los tres catálogos de contenedor; el estado visible de cada fila, la búsqueda local y los formularios de alta y corrección. Las reglas
 * anticipan las del contrato; el servidor decide igualmente. Devuelven el problema, no el texto.
 */

// --- Estado visible y filtros de la lista (RC-01, RC-04, RC-06) ---

export type CatalogStateView =
  | { readonly kind: 'unactivated'; readonly pendingValidation: boolean }
  | { readonly kind: 'active' }
  /** Activo fuera de su vigencia: aún no empieza o ya venció. */
  | { readonly kind: 'outOfValidity'; readonly when: 'starts' | 'ended'; readonly date: string }
  | { readonly kind: 'inactive' };

export function catalogState(item: LogisticsCatalogItem, today: string): CatalogStateView {
  if (item.status !== 'Active') return item.firstActivatedAt === null ? { kind: 'unactivated', pendingValidation: item.seeded } : { kind: 'inactive' };
  if (isLogisticsCurrent(item, today)) return { kind: 'active' };
  if (item.validFrom !== null && item.validFrom > today) return { kind: 'outOfValidity', when: 'starts', date: item.validFrom };
  return { kind: 'outOfValidity', when: 'ended', date: item.validTo ?? today };
}

/** RC-01: por defecto se ven los activos y los «Sin activar»; los desactivados, solo con «Mostrar inactivos». */
export function isShownByDefault(item: LogisticsCatalogItem): boolean {
  return item.status === 'Active' || item.firstActivatedAt === null;
}

/** RC-06: el sembrado que aún no se validó (su primera activación). */
export function isPendingValidation(item: LogisticsCatalogItem): boolean {
  return item.seeded && item.firstActivatedAt === null;
}

/**
 * Interruptor «Activo» del formulario de alta y edición (D-1062): qué llamada sigue al guardado. `null` si el estado
 * pedido es el actual; si no, OT-05/RG-05 (`activate`) u OT-06/RG-06 (`deactivate`) con el `ETag` nuevo.
 */
export type StatusChange = 'activate' | 'deactivate' | null;

export function statusChange(isActive: boolean, wantsActive: boolean): StatusChange {
  if (isActive === wantsActive) return null;
  return wantsActive ? 'activate' : 'deactivate';
}

/**
 * Qué hace el interruptor con un sembrado pendiente de validar (RC-06): encenderlo ES su validación, así que solo lo
 * enciende quien tiene `logistics.approve`; para el resto queda deshabilitado con su pista.
 */
export type ActiveSwitchMode = 'free' | 'validates' | 'locked';

export function activeSwitchMode(item: LogisticsCatalogItem | null, canValidate: boolean): ActiveSwitchMode {
  if (item === null || !isPendingValidation(item)) return 'free';
  return canValidate ? 'validates' : 'locked';
}

/** La acción de estado que corresponde: activar lo nunca activado, desactivar lo activo, reactivar lo desactivado. */
export type CatalogToggle = 'activate' | 'reactivate' | 'deactivate';

export function toggleOf(item: LogisticsCatalogItem): CatalogToggle {
  if (item.status === 'Active') return 'deactivate';
  return item.firstActivatedAt === null ? 'activate' : 'reactivate';
}

function fold(value: string): string {
  return value.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
}

/** «Buscar por código o nombre» (US-CEX-001): sobre lo cargado, sin mayúsculas ni tildes. Vacío, todo. */
export function matchesSearch(item: Pick<LogisticsCatalogItem, 'code' | 'name'>, search: string): boolean {
  const needle = fold(search);
  return needle === '' || fold(item.code).includes(needle) || fold(item.name).includes(needle);
}

/** Lo que ve la lista con sus filtros locales (RC-01, US-CEX-027): sin otra consulta al servidor. */
export interface ListFilter {
  readonly showInactive: boolean;
  readonly pendingOnly: boolean;
  readonly search: string;
}

export function visibleItems<T extends LogisticsCatalogItem>(items: readonly T[], filter: ListFilter): readonly T[] {
  return items.filter(
    (item) => (filter.pendingOnly ? isPendingValidation(item) : filter.showInactive || isShownByDefault(item)) && matchesSearch(item, filter.search),
  );
}

/** Eje del régimen tal como se rotula: un eje que la interfaz no conoce es «Otro eje» (enumeración abierta, 0292-D3.1). */
export function axisOf(axis: string): KnownRegimeAxis | 'other' {
  return isKnownRegimeAxis(axis) ? axis : 'other';
}

// --- Régimen del tipo de operación ---

/** Tipos de operación activos que usan un régimen (RG-06 responde `409` `logistics.regime_has_active_types` si hay alguno). */
export function activeTypesUsing(types: readonly OperationType[], regimeCode: string): readonly OperationType[] {
  return types.filter((type) => type.status === 'Active' && type.regimeCode === regimeCode);
}

/**
 * Los tipos activos que impiden desactivar un régimen (RG-06, `409` `logistics.regime_has_active_types`, D-1062), como
 * «CÓDIGO (Nombre)»: los que nombra el servidor en `activeTypes` y, si no los trae (la guarda de la transacción), los activos
 * de lo cargado.
 */
export function blockingTypeLabels(fromServer: readonly string[] | undefined, types: readonly OperationType[], regimeCode: string): readonly string[] {
  const codes = fromServer !== undefined && fromServer.length > 0 ? fromServer : activeTypesUsing(types, regimeCode).map((type) => type.code);
  return codes.map((code) => {
    const name = types.find((type) => type.code === code)?.name;
    return name === undefined ? code : `${code} (${name})`;
  });
}

/** Todos los tipos de operación de un régimen, activos o no, por código (columna «Tipos de operación» de P-CEX-02). */
export function typesOfRegime(types: readonly OperationType[], regimeCode: string): readonly OperationType[] {
  return types.filter((type) => type.regimeCode === regimeCode).toSorted((a, b) => a.code.localeCompare(b.code));
}

export interface RegimeChoice {
  readonly regime: OperationRegime;
  /** Activo: el tipo se podrá activar con él. Uno inactivo se asigna igual (D-1062), con la etiqueta «(inactivo)». */
  readonly active: boolean;
  /** `false`: es el régimen actual del tipo y ya está fuera de vigencia; se muestra hasta que se elija otro. */
  readonly current: boolean;
}

/**
 * Opciones de «Régimen» (US-CEX-002 y 003, D-1062): todos los vigentes, activos o no, por código —asignar un régimen
 * inactivo solo impide activar el tipo—; el actual del tipo, aunque ya no esté vigente, se conserva como opción marcada.
 */
export function regimeChoices(regimes: readonly OperationRegime[], today: string, current: string | null): readonly RegimeChoice[] {
  const sorted = regimes.toSorted((a, b) => a.code.localeCompare(b.code));
  const vigentes = sorted.filter((regime) => isLogisticsCurrent(regime, today)).map((regime) => ({ regime, active: regime.status === 'Active', current: true }));
  if (current === null || vigentes.some((choice) => choice.regime.code === current)) return vigentes;
  const known = regimes.find((regime) => regime.code === current);
  return known === undefined ? vigentes : [{ regime: known, active: known.status === 'Active', current: false }, ...vigentes];
}

/**
 * Un tipo ACTIVO no puede pasar a un régimen inactivo distinto del suyo (OT-04, `409` `logistics.regime_inactive`): el
 * formulario lo anticipa. Inactivo, se le asigna cualquiera.
 */
export function regimeBlocksActiveType(item: OperationType | null, regime: OperationRegime | undefined): boolean {
  return item?.status === 'Active' && regime !== undefined && regime.status !== 'Active' && regime.code !== item.regimeCode;
}

// --- Categoría del IMO (API-MDM-005 §3.8) ---

export interface ClassChoice {
  readonly cls: DangerousGoodsClass;
  /**
   * `false`: la categoría está inactiva o fuera de vigencia. El alta del IMO la admite (toda la siembra nace inactiva),
   * pero el IMO no se podrá activar hasta activar la categoría: la opción lo dice.
   */
  readonly selectable: boolean;
}

/**
 * Opciones de «Categoría» del alta de un IMO (análogo a `regimeChoices`): las nueve, por código, porque el contrato
 * admite el alta con la categoría inactiva; las que no se ofrecen hoy van marcadas.
 */
export function classChoices(classes: readonly DangerousGoodsClass[], today: string): readonly ClassChoice[] {
  return classes.toSorted((a, b) => a.code.localeCompare(b.code)).map((cls) => ({ cls, selectable: isLogisticsSelectable(cls, today) }));
}

// --- Formularios ---

export type CatalogIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long'; readonly max: number }
  /** No cumple el patrón de §2 (`logistics.code_invalid`). */
  | { readonly kind: 'code_format' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`logistics.code_not_unique`). */
  | { readonly kind: 'taken' }
  | { readonly kind: 'date_invalid' }
  /** «Vigente hasta» anterior a «Vigente desde». */
  | { readonly kind: 'before' }
  /** Los pies del tamaño no son un entero de 10 a 60 (§3.4). */
  | { readonly kind: 'feet_range' }
  /** El IMO no es una clase (1 a 9) ni una división n.m con m de 1 a 6 (API-MDM-005 §3.8, `logistics.code_invalid`). */
  | { readonly kind: 'imo_format' }
  /** El IMO no empieza por su categoría (`logistics.dangerous_goods_division.class_mismatch`). */
  | { readonly kind: 'class_mismatch'; readonly classCode: string }
  /** La forma no casa con la categoría (`logistics.dangerous_goods_division.shape_mismatch`): n.m con divisiones, la clase sin ellas. */
  | { readonly kind: 'shape_mismatch'; readonly classCode: string; readonly hasDivisions: boolean };

/** Longitud del nombre en la interfaz (SUPUESTO SU-CEX-04 de UX-MDM-005: 1 a 100). */
export const LOGISTICS_NAME_UI_MAX = 100;

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(value: string): boolean {
  return CIVIL_DATE.test(value) && Number.isFinite(Date.parse(value));
}

interface Rules {
  readonly creating: boolean;
  /** Códigos del catálogo cargado, activos e inactivos: un código no se reutiliza. */
  readonly takenCodes: readonly string[];
}

function codeIssue(code: string, rules: Rules): CatalogIssue | null {
  if (!rules.creating) return null;
  const normalized = normalizeLogisticsCode(code);
  if (normalized === '') return { kind: 'required' };
  if (!LOGISTICS_CODE_PATTERN.test(normalized)) return { kind: 'code_format' };
  return rules.takenCodes.includes(normalized) ? { kind: 'taken' } : null;
}

function nameIssue(name: string): CatalogIssue | null {
  const clean = name.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > LOGISTICS_NAME_UI_MAX ? { kind: 'too_long', max: LOGISTICS_NAME_UI_MAX } : null;
}

function requiredIssue(value: string): CatalogIssue | null {
  return value.trim() === '' ? { kind: 'required' } : null;
}

function validToIssue(validFrom: string, validTo: string): CatalogIssue | null {
  if (validTo === '') return null;
  if (!isDate(validTo)) return { kind: 'date_invalid' };
  return isDate(validFrom) && validTo < validFrom ? { kind: 'before' } : null;
}

function collect<F extends string>(issues: ReadonlyArray<readonly [F, CatalogIssue | null]>): Partial<Readonly<Record<F, CatalogIssue>>> {
  const found: Partial<Record<F, CatalogIssue>> = {};
  for (const [field, issue] of issues) if (issue !== null) found[field] = issue;
  return found;
}

const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

// Tipo de operación (D-CEX-01).

export interface OperationTypeDraft {
  /** Solo en el alta: después el código es inmutable. */
  readonly code: string;
  readonly name: string;
  /** `''` sin elegir (régimen por decidir en un sembrado). */
  readonly regimeCode: string;
  readonly customsCode: string;
  readonly validFrom: string;
  readonly validTo: string;
}

export type OperationTypeField = keyof OperationTypeDraft;
export type OperationTypeErrors = Partial<Readonly<Record<OperationTypeField, CatalogIssue>>>;

/** El periodo es opcional (D-1062): «Vigente desde» vacío es vigente desde siempre; «Vigente hasta» vacío, no caduca. */
export function emptyOperationTypeDraft(): OperationTypeDraft {
  return { code: '', name: '', regimeCode: '', customsCode: '', validFrom: '', validTo: '' };
}

export function draftFromOperationType(item: OperationType): OperationTypeDraft {
  return { code: item.code, name: item.name, regimeCode: item.regimeCode ?? '', customsCode: item.customsCode ?? '', validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

export function validateOperationTypeDraft(draft: OperationTypeDraft, rules: Rules): OperationTypeErrors {
  const customs = draft.customsCode.trim();
  return collect<OperationTypeField>([
    ['code', codeIssue(draft.code, rules)],
    ['name', nameIssue(draft.name)],
    ['regimeCode', requiredIssue(draft.regimeCode)],
    ['customsCode', customs.length > CUSTOMS_CODE_MAX ? { kind: 'too_long', max: CUSTOMS_CODE_MAX } : null],
    ['validFrom', optionalValidFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de OT-02 y OT-04: el `PUT` repite el código de la ruta. */
export function toOperationTypeInput(draft: OperationTypeDraft): OperationTypeInput {
  return {
    code: normalizeLogisticsCode(draft.code),
    name: draft.name.trim(),
    regimeCode: draft.regimeCode,
    customsCode: orNull(draft.customsCode),
    validFrom: orNull(draft.validFrom),
    validTo: orNull(draft.validTo),
  };
}

// Régimen (D-CEX-02).

export interface OperationRegimeDraft {
  /** Código y país, solo en el alta: después son fijos. */
  readonly code: string;
  readonly countryCode: string;
  readonly name: string;
  /** `''` sin elegir; un eje que la interfaz no conoce se conserva tal cual. */
  readonly axis: string;
  readonly validFrom: string;
  readonly validTo: string;
}

export type OperationRegimeField = keyof OperationRegimeDraft;
export type OperationRegimeErrors = Partial<Readonly<Record<OperationRegimeField, CatalogIssue>>>;

/** El país de Organización se propone en el alta (PROPUESTA: los cinco sembrados son del Perú). Periodo opcional (D-1062). */
export function emptyOperationRegimeDraft(countryCode: string): OperationRegimeDraft {
  return { code: '', countryCode, name: '', axis: '', validFrom: '', validTo: '' };
}

export function draftFromOperationRegime(item: OperationRegime): OperationRegimeDraft {
  return { code: item.code, countryCode: item.countryCode, name: item.name, axis: item.axis, validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

export function validateOperationRegimeDraft(draft: OperationRegimeDraft, rules: Rules): OperationRegimeErrors {
  return collect<OperationRegimeField>([
    ['code', codeIssue(draft.code, rules)],
    ['countryCode', rules.creating ? requiredIssue(draft.countryCode) : null],
    ['name', nameIssue(draft.name)],
    ['axis', requiredIssue(draft.axis)],
    ['validFrom', optionalValidFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de RG-02. */
export function toOperationRegimeInput(draft: OperationRegimeDraft): OperationRegimeInput {
  return { code: normalizeLogisticsCode(draft.code), name: draft.name.trim(), countryCode: draft.countryCode, axis: draft.axis, validFrom: orNull(draft.validFrom), validTo: orNull(draft.validTo) };
}

/** Cuerpo de RG-04: el país no viaja. */
export function toOperationRegimeChange(draft: OperationRegimeDraft): OperationRegimeChange {
  return { code: normalizeLogisticsCode(draft.code), name: draft.name.trim(), axis: draft.axis, validFrom: orNull(draft.validFrom), validTo: orNull(draft.validTo) };
}

/**
 * SU-CEX-07: cambiar el eje de un régimen que usan tipos de operación activos pide confirmación con su número. Devuelve
 * cuántos tipos activos lo usan si el eje cambia; `0`, si no hay que confirmar.
 */
export function axisChangeAffects(item: OperationRegime | null, draft: OperationRegimeDraft, types: readonly OperationType[]): number {
  if (item === null || draft.axis === item.axis) return 0;
  return activeTypesUsing(types, item.code).length;
}

export function isDraftDirty<T extends object>(initial: T, draft: T): boolean {
  return JSON.stringify(initial) !== JSON.stringify(draft);
}

// --- Catálogos de contenedor (P-CEX-03, D-CEX-03, D-CEX-05 y D-CEX-06) ---

/**
 * ¿Ya se activó alguna vez? Desde la primera activación «Refrigerado» (tipo) y los pies (tamaño) quedan fijos
 * (API-MDM-005 §3.3 y §3.4, _propuesta_; SU-CEX-10): el formulario los muestra como texto.
 */
export function isClassificationLocked(item: LogisticsCatalogItem): boolean {
  return item.firstActivatedAt !== null;
}

/** SU-CEX-11: ¿desactivar este tipo deja sin ningún tipo refrigerado activo? Se avisa, no se bloquea. */
export function isLastActiveReefer(types: readonly ContainerType[], item: ContainerType): boolean {
  return item.isReefer && item.status === 'Active' && !types.some((other) => other.code !== item.code && other.isReefer && other.status === 'Active');
}

/** SU-CEX-09: otros tamaños activos con los mismos pies. Se avisa sin impedir el alta. */
export function sizesWithSameFeet(sizes: readonly ContainerSize[], feet: number | null, exceptCode: string | null): readonly ContainerSize[] {
  if (feet === null) return [];
  return sizes.filter((size) => size.status === 'Active' && size.feet === feet && size.code !== exceptCode);
}

// Tipo de contenedor (D-CEX-03).

export interface ContainerTypeDraft {
  readonly code: string;
  readonly name: string;
  readonly isReefer: boolean;
  readonly validFrom: string;
  readonly validTo: string;
}

export type ContainerTypeField = keyof ContainerTypeDraft;
export type ContainerTypeErrors = Partial<Readonly<Record<Exclude<ContainerTypeField, 'isReefer'>, CatalogIssue>>>;

/** US-CEX-007: «Refrigerado» apagado por defecto. */
/** Sin periodo por omisión (D-1062): «Definir periodo de vigencia» apagado. */
export function emptyContainerTypeDraft(): ContainerTypeDraft {
  return { code: '', name: '', isReefer: false, validFrom: '', validTo: '' };
}

export function draftFromContainerType(item: ContainerType): ContainerTypeDraft {
  return { code: item.code, name: item.name, isReefer: item.isReefer, validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

/**
 * La carga inicial de contenedor no fija «Vigente desde» (migración `ContainerCatalogs` de `mdm-api`): al corregir, la
 * fecha de inicio es opcional y vacía viaja `null`. En el alta no se muestra (US-CEX-007) y vale hoy.
 */
function optionalValidFromIssue(value: string): CatalogIssue | null {
  return value === '' || isDate(value) ? null : { kind: 'date_invalid' };
}

export function validateContainerTypeDraft(draft: ContainerTypeDraft, rules: Rules): ContainerTypeErrors {
  return collect<Exclude<ContainerTypeField, 'isReefer'>>([
    ['code', codeIssue(draft.code, rules)],
    ['name', nameIssue(draft.name)],
    ['validFrom', optionalValidFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de CT-02 y CT-04: el `PUT` repite el código de la ruta. */
export function toContainerTypeInput(draft: ContainerTypeDraft): ContainerTypeInput {
  return { code: normalizeLogisticsCode(draft.code), name: draft.name.trim(), isReefer: draft.isReefer, validFrom: orNull(draft.validFrom), validTo: orNull(draft.validTo) };
}

// Tamaño de contenedor (D-CEX-05).

export interface ContainerSizeDraft {
  readonly code: string;
  readonly name: string;
  /** Tal como se escribe: se valida como entero de 10 a 60. */
  readonly feet: string;
  /** «Periodo (opcional)» de D-CEX-05 (D-1062). */
  readonly validFrom: string;
  readonly validTo: string;
}

export type ContainerSizeField = 'code' | 'name' | 'feet' | 'validFrom' | 'validTo';
export type ContainerSizeErrors = Partial<Readonly<Record<ContainerSizeField, CatalogIssue>>>;

export function emptyContainerSizeDraft(): ContainerSizeDraft {
  return { code: '', name: '', feet: '', validFrom: '', validTo: '' };
}

export function draftFromContainerSize(item: ContainerSize): ContainerSizeDraft {
  return { code: item.code, name: item.name, feet: String(item.feet), validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

/** Los pies escritos como entero de 10 a 60, o `null` si no lo son. */
export function feetOf(raw: string): number | null {
  const clean = raw.trim();
  if (!/^\d{1,3}$/.test(clean)) return null;
  const feet = Number(clean);
  return feet >= CONTAINER_FEET_MIN && feet <= CONTAINER_FEET_MAX ? feet : null;
}

/** TEU que mostrará el formulario (US-CEX-009): el del servidor manda al volver la lista. `null` sin pies válidos. */
export function previewTeu(raw: string): 1 | 2 | null {
  const feet = feetOf(raw);
  return feet === null ? null : teuOf(feet);
}

export function validateContainerSizeDraft(draft: ContainerSizeDraft, rules: Rules): ContainerSizeErrors {
  const feet = draft.feet.trim() === '' ? { kind: 'required' as const } : feetOf(draft.feet) === null ? { kind: 'feet_range' as const } : null;
  return collect<ContainerSizeField>([
    ['code', codeIssue(draft.code, rules)],
    ['name', nameIssue(draft.name)],
    ['feet', feet],
    ['validFrom', optionalValidFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de CZ-02 y CZ-04: sin TEU. Solo se llama con el borrador validado (pies enteros de 10 a 60). */
export function toContainerSizeInput(draft: ContainerSizeDraft): ContainerSizeInput {
  return { code: normalizeLogisticsCode(draft.code), name: draft.name.trim(), feet: feetOf(draft.feet) ?? Number(draft.feet.trim()), validFrom: orNull(draft.validFrom), validTo: orNull(draft.validTo) };
}

// Tecnología de contenedor (D-CEX-06).

export interface ContainerTechnologyDraft {
  readonly code: string;
  readonly name: string;
  /** «Periodo (opcional)» de D-CEX-06 (D-1062). */
  readonly validFrom: string;
  readonly validTo: string;
}

export type ContainerTechnologyField = 'code' | 'name' | 'validFrom' | 'validTo';
export type ContainerTechnologyErrors = Partial<Readonly<Record<ContainerTechnologyField, CatalogIssue>>>;

export function emptyContainerTechnologyDraft(): ContainerTechnologyDraft {
  return { code: '', name: '', validFrom: '', validTo: '' };
}

export function draftFromContainerTechnology(item: ContainerTechnology): ContainerTechnologyDraft {
  return { code: item.code, name: item.name, validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

export function validateContainerTechnologyDraft(draft: ContainerTechnologyDraft, rules: Rules): ContainerTechnologyErrors {
  return collect<ContainerTechnologyField>([
    ['code', codeIssue(draft.code, rules)],
    ['name', nameIssue(draft.name)],
    ['validFrom', optionalValidFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

export function toContainerTechnologyInput(draft: ContainerTechnologyDraft): ContainerTechnologyInput {
  return { code: normalizeLogisticsCode(draft.code), name: draft.name.trim(), validFrom: orNull(draft.validFrom), validTo: orNull(draft.validTo) };
}

// Tipo de producto (§3.10, propuesta 0.7.0): código, nombre y vigencia, como la tecnología de contenedor.

export type ProductTypeDraft = ContainerTechnologyDraft;
export type ProductTypeErrors = ContainerTechnologyErrors;
export const emptyProductTypeDraft = emptyContainerTechnologyDraft;
export const validateProductTypeDraft = validateContainerTechnologyDraft;

export function draftFromProductType(item: ProductType): ProductTypeDraft {
  return draftFromContainerTechnology(item);
}

export function toProductTypeInput(draft: ProductTypeDraft): ProductTypeInput {
  return toContainerTechnologyInput(draft);
}

// Tipo de embarque (§3.11, propuesta 0.7.0): añade la modalidad, una de las ocho.

export interface ShipmentTypeDraft {
  readonly code: string;
  readonly name: string;
  /** Vacía hasta que se elige: es obligatoria. */
  readonly modality: ShipmentModality | '';
  readonly validFrom: string;
  readonly validTo: string;
}

export type ShipmentTypeField = 'code' | 'name' | 'modality' | 'validFrom' | 'validTo';
export type ShipmentTypeErrors = Partial<Readonly<Record<ShipmentTypeField, CatalogIssue>>>;

export function emptyShipmentTypeDraft(): ShipmentTypeDraft {
  return { code: '', name: '', modality: '', validFrom: '', validTo: '' };
}

export function draftFromShipmentType(item: ShipmentType): ShipmentTypeDraft {
  return { code: item.code, name: item.name, modality: item.modality, validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

export function validateShipmentTypeDraft(draft: ShipmentTypeDraft, rules: Rules): ShipmentTypeErrors {
  return collect<ShipmentTypeField>([
    ['code', codeIssue(draft.code, rules)],
    ['name', nameIssue(draft.name)],
    ['modality', draft.modality === '' ? { kind: 'required' as const } : null],
    ['validFrom', optionalValidFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de ST-02 y ST-04. Solo se llama con el borrador validado (modalidad elegida). */
export function toShipmentTypeInput(draft: ShipmentTypeDraft): ShipmentTypeInput {
  return {
    code: normalizeLogisticsCode(draft.code),
    name: draft.name.trim(),
    modality: draft.modality === '' ? SHIPMENT_MODALITIES[0] : draft.modality,
    validFrom: orNull(draft.validFrom),
    validTo: orNull(draft.validTo),
  };
}
