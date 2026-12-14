import {
  EXTERNAL_SYSTEM_DESCRIPTION_MAX,
  EXTERNAL_SYSTEM_NAME_MAX,
  checkExternalReference,
  isValidExternalEntryCode,
  isValidExternalSystemCode,
  isSuiteSystemCode,
  DEFAULT_SYSTEM_ORIGIN,
  SYSTEM_ORIGINS,
  normalizeAppliesTo,
  normalizeExternalEntryCode,
  normalizeExternalSystemCode,
  type CreateExternalSystemRequest,
  type ExternalSystem,
  type ExternalSystemCreatedResponse,
  type ExternalSystemEntry,
  type ExternalSystemFilter,
  type ExternalObjectKind,
  type ExternalSystemInput,
  type ExternalSystemObjectType,
  type ExternalSystemObjectTypeInput,
  type SystemOrigin,
  type WriteResult,
} from '@mdm/contracts';
import { found, optionalText, requireText, type MockContext } from './context.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';
import type { ExternalSystemRecord } from './store.ts';

/*
 * Catálogo de sistemas externos (C-09 a C-13, §3.7, G-564). Cada sistema es su propio agregado, con una versión que
 * cubre también sus instancias y tipos. El código es inmutable y no se reutiliza; no hay borrado; C-11 reemplaza las
 * listas pero nada se quita. Orden del contrato (§2.2): `400` → `404` → `412` → `422` → `409`.
 *
 * Procedencia y referencias (PROP-MDM-001 O-1 a O-3, ampliadas por PROP-MDM-006 DA-18): `origin` de tres valores
 * (`CUSTOMER` por omisión), `INTERNAL` solo con una sigla de la suite e inmutable, y `acceptsReferences` (por omisión `true`;
 * omitido en C-11 conserva el valor). La regla de G-770 solo vale para los sistemas que admiten referencias.
 */

/** `origin` de un cuerpo: omitido, `null`; fuera del enum, `400` con `validation.origin_invalid` en su campo. */
function originOf(raw: unknown): SystemOrigin | null {
  if (raw === undefined) return null;
  const origin = SYSTEM_ORIGINS.find((value) => value === raw);
  return origin ?? invalid('origin', 'validation.origin_invalid');
}

/** `acceptsReferences` de un cuerpo: omitido, `null`; si no es booleano, `400`. */
function acceptsReferencesOf(raw: unknown): boolean | null {
  if (raw === undefined) return null;
  return typeof raw === 'boolean' ? raw : invalid('acceptsReferences', 'validation.accepts_references_invalid');
}

interface CheckedInput {
  readonly name: string;
  readonly description: string | null;
  readonly instances: readonly ExternalSystemEntry[];
  readonly objectTypes: readonly ShapedObjectType[];
}

/** Tipo de objeto con su `appliesTo` tal como llegó (la normalización y su `422` van con las reglas). */
interface ShapedObjectType extends ExternalSystemEntry {
  readonly appliesTo: readonly string[] | undefined;
}

/** Forma (`400`) de una lista de entradas; la normalización del código queda para las reglas (`422`). */
function entriesShape(field: 'instances' | 'objectTypes', entries: readonly ExternalSystemObjectTypeInput[]): readonly ShapedObjectType[] {
  return entries.map((entry, index) => ({
    code: requireText(`${field}[${index}].code`, entry.code, 100, 'code'),
    name: requireText(`${field}[${index}].name`, entry.name, EXTERNAL_SYSTEM_NAME_MAX, 'name'),
    isActive: entry.isActive,
    appliesTo: field === 'objectTypes' ? entry.appliesTo : undefined,
  }));
}

function checkInputShape(request: ExternalSystemInput): CheckedInput {
  const name = requireText('name', request.name, EXTERNAL_SYSTEM_NAME_MAX, 'name');
  const description = optionalText('description', request.description, EXTERNAL_SYSTEM_DESCRIPTION_MAX, 'description');
  if (!Array.isArray(request.instances)) invalid('instances', 'required');
  if (!Array.isArray(request.objectTypes)) invalid('objectTypes', 'required');
  return { name, description, instances: entriesShape('instances', request.instances), objectTypes: entriesShape('objectTypes', request.objectTypes) };
}

/** Códigos de entrada normalizados y válidos (`422`) y sin repetir (`409` desde API-MDM-002 0.29.0, G-1467). */
function normalizeEntries(
  entries: readonly ExternalSystemEntry[],
  invalidCode: 'external_system.instance_code_invalid' | 'external_system.object_type_code_invalid',
  duplicateCode: 'external_system.instance_duplicate' | 'external_system.object_type_duplicate',
): readonly ExternalSystemEntry[] {
  const seen = new Set<string>();
  return entries.map((entry) => {
    const code = normalizeExternalEntryCode(entry.code);
    if (!isValidExternalEntryCode(code)) unprocessable(invalidCode);
    if (seen.has(code)) conflict(duplicateCode);
    seen.add(code);
    return { code, name: entry.name, isActive: entry.isActive };
  });
}

/** Tipos de objeto: como las entradas, más `appliesTo` normalizado (omitido o vacío son todos; desconocido, `422`). */
function normalizeObjectTypes(entries: readonly ShapedObjectType[]): readonly ExternalSystemObjectType[] {
  const normalized = normalizeEntries(entries, 'external_system.object_type_code_invalid', 'external_system.object_type_duplicate');
  return normalized.map((entry, index) => {
    const appliesTo: readonly ExternalObjectKind[] | null = normalizeAppliesTo(entries[index]?.appliesTo);
    if (appliesTo === null) unprocessable('external_system.applies_to_invalid');
    return { ...entry, appliesTo };
  });
}

interface NormalizedInput {
  readonly name: string;
  readonly description: string | null;
  readonly instances: readonly ExternalSystemEntry[];
  readonly objectTypes: readonly ExternalSystemObjectType[];
}

function normalizeInput(input: CheckedInput): NormalizedInput {
  return {
    ...input,
    instances: normalizeEntries(input.instances, 'external_system.instance_code_invalid', 'external_system.instance_duplicate'),
    objectTypes: normalizeObjectTypes(input.objectTypes),
  };
}

/**
 * G-770: un sistema activo que ADMITE referencias exige al menos un tipo de objeto activo (`422`
 * `external_system.object_type_required`). Uno que no las admite puede no tener tipos ni instancias (O-3).
 */
function requireActiveObjectType(objectTypes: readonly ExternalSystemObjectType[], acceptsReferences: boolean): void {
  if (acceptsReferences && !objectTypes.some((type) => type.isActive)) unprocessable('external_system.object_type_required');
}

export function toExternalSystem(record: ExternalSystemRecord): ExternalSystem {
  return {
    ...record,
    instances: record.instances.map((item) => ({ ...item })),
    objectTypes: record.objectTypes.map((item) => ({ ...item, appliesTo: [...item.appliesTo] })),
  };
}

/** C-09: el catálogo completo, por código. */
export function listExternalSystems(context: MockContext, filter: ExternalSystemFilter): readonly ExternalSystem[] {
  return [...context.store.externalSystems.values()]
    .filter((system) => filter.includeInactive || system.isActive)
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .map(toExternalSystem);
}

/** C-35 (0.28.0): la ficha de un sistema por su código exacto, con todas sus instancias y tipos; `404` si no existe. */
export function getExternalSystem(context: MockContext, code: string): ExternalSystem {
  return toExternalSystem(found(context.store.externalSystems.get(code)));
}

/**
 * C-10: alta. Nace activo y con versión 1; `origin` omitido es `CUSTOMER` (DA-18) y `acceptsReferences`, `true`. `INTERNAL`
 * con un código que no es sigla de la suite es `422` `external_system.internal_code_unknown`, entre `code_invalid` y
 * `code_duplicate` (PROP-MDM-001 §3.2.3, opción A).
 */
export function createExternalSystem(context: MockContext, request: CreateExternalSystemRequest): ExternalSystemCreatedResponse {
  const code = normalizeExternalSystemCode(requireText('code', request.code, 100, 'code'));
  const shaped = checkInputShape(request);
  const origin = originOf(request.origin) ?? DEFAULT_SYSTEM_ORIGIN;
  const acceptsReferences = acceptsReferencesOf(request.acceptsReferences) ?? true;
  if (!isValidExternalSystemCode(code)) unprocessable('external_system.code_invalid');
  if (origin === 'INTERNAL' && !isSuiteSystemCode(code)) unprocessable('external_system.internal_code_unknown');
  const input = normalizeInput(shaped);
  requireActiveObjectType(input.objectTypes, acceptsReferences);
  if (context.store.externalSystems.has(code)) conflict('external_system.code_duplicate');
  context.store.externalSystems.set(code, {
    id: context.store.newId(),
    code,
    origin,
    acceptsReferences,
    ...input,
    isActive: true,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { code, version: 1 };
}

function locate(context: MockContext, code: string, ifMatch: number): ExternalSystemRecord {
  const record = found(context.store.externalSystems.get(code));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

function touch(record: ExternalSystemRecord, context: MockContext): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/**
 * `INTERNAL` es inmutable (PROP-MDM-006 §3.4): ni deja de serlo ni se vuelve `INTERNAL` por C-11; entre `GROUP` y `CUSTOMER` sí
 * se corrige. `400` con `validation.origin_immutable` en el campo, como el resto de la forma del cuerpo.
 */
function checkOriginChange(current: SystemOrigin, next: SystemOrigin | null): SystemOrigin {
  if (next === null || next === current) return current;
  if (current === 'INTERNAL' || next === 'INTERNAL') invalid('origin', 'validation.origin_immutable');
  return next;
}

/**
 * C-11: reemplaza nombre, descripción, instancias y tipos; nada se quita. Se admite sobre un sistema desactivado. `origin` y
 * `acceptsReferences` omitidos conservan su valor; pasar a `CUSTOMER` un sistema que usa alguna unidad se admite y conserva
 * los usos (la web avisa).
 */
export function changeExternalSystem(context: MockContext, code: string, request: ExternalSystemInput, ifMatch: number): WriteResult {
  const shaped = checkInputShape(request);
  const requestedOrigin = originOf(request.origin);
  const requestedReferences = acceptsReferencesOf(request.acceptsReferences);
  const record = locate(context, code, ifMatch);
  const origin = checkOriginChange(record.origin, requestedOrigin);
  const acceptsReferences = requestedReferences ?? record.acceptsReferences;
  const input = normalizeInput(shaped);
  const kept = (before: readonly ExternalSystemEntry[], after: readonly ExternalSystemEntry[]) => before.every((entry) => after.some((item) => item.code === entry.code));
  if (!kept(record.instances, input.instances) || !kept(record.objectTypes, input.objectTypes)) unprocessable('external_system.entry_removed');
  if (record.isActive) requireActiveObjectType(input.objectTypes, acceptsReferences);
  Object.assign(record, input, { origin, acceptsReferences });
  return touch(record, context);
}

/** C-12: desactiva. Las referencias existentes se conservan. */
export function deactivateExternalSystem(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context, code, ifMatch);
  if (!record.isActive) conflict('external_system.already_inactive');
  record.isActive = false;
  return touch(record, context);
}

/** C-13: reactiva. */
export function activateExternalSystem(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context, code, ifMatch);
  if (record.isActive) conflict('external_system.already_active');
  requireActiveObjectType(record.objectTypes, record.acceptsReferences);
  record.isActive = true;
  return touch(record, context);
}

/**
 * Regla única de la referencia externa (§3.7, X-02 y S-23): el sistema, la instancia y el tipo deben existir y estar
 * activos; la instancia es obligatoria solo si el sistema declara instancias. Devuelve la instancia normalizada
 * (`null` si el sistema no las declara). El tipo debe además aplicarse al objeto que se vincula (0.13.0). Todo fallo es `422`.
 */
export function checkExternalReferenceKey(
  context: MockContext,
  key: { readonly systemCode: string; readonly systemInstance: string | null },
  objectType: { readonly code: string; readonly target: ExternalObjectKind },
): string | null {
  const instance = key.systemInstance === null || key.systemInstance === '' ? null : key.systemInstance;
  const code = checkExternalReference([...context.store.externalSystems.values()].map(toExternalSystem), key.systemCode, instance, objectType);
  if (code !== null) unprocessable(code);
  return instance;
}
