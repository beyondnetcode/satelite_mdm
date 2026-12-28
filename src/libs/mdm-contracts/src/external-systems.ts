import { absentAs, absentAsNull, array, boolean, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { auditShape, catalogCode, version, type Audit } from './party.ts';
import { SYSTEM_ORIGINS, type SystemOrigin } from './vocabulary.ts';

/**
 * Objetos de MDM a los que se aplica un tipo de objeto de un sistema externo (0.13.0, G-763): los valores de `mdmObjectType`
 * más `SERVICE`, que se vincula por API-MDM-004. En orden alfabético, como los devuelve el servidor.
 */
export const EXTERNAL_OBJECT_KINDS = ['ESTABLISHMENT', 'PARTY', 'PARTY_ROLE', 'SERVICE'] as const;
export type ExternalObjectKind = (typeof EXTERNAL_OBJECT_KINDS)[number];

/**
 * Catálogo de sistemas externos (C-09 a C-13, API-MDM-002 §3.7, 0.6.0, G-564): sistema → instancias → tipos de objeto.
 * Es la única fuente de validación de la referencia externa (X-02 y S-23). Cada sistema es su propio agregado, con una
 * versión que cubre también sus instancias y tipos; el código es inmutable, no se reutiliza y no hay borrado.
 */

/**
 * Procedencia del sistema (`origin`, PROP-MDM-001 O-1 ampliada por PROP-MDM-006 DA-18, `organizacion_arch#ADR-0295` D4):
 * `INTERNAL` es un sistema de la suite (sigla `Ratificada` del catálogo de sistemas de `organizacion_arch`); `GROUP`, uno de
 * terceros que opera el grupo (el ERP corporativo); `CUSTOMER`, el de un cliente u otro tercero ajeno al grupo. Omitido en
 * el alta es `CUSTOMER` (falla cerrado: no se ofrece a una unidad de negocio hasta que alguien lo clasifique).
 */

/** Procedencia por omisión en el alta (C-10) y la que se lee si el servidor no la emite (lector tolerante). */
export const DEFAULT_SYSTEM_ORIGIN: SystemOrigin = 'CUSTOMER';

/** Procedencias que se ofrecen a una unidad de negocio (`INV-PTY-31`): la suite y el grupo; nunca un sistema de clientes. */
export const ASSIGNABLE_SYSTEM_ORIGINS: readonly SystemOrigin[] = ['INTERNAL', 'GROUP'];

/**
 * Siglas `Ratificada` del catálogo de sistemas de la suite (`organizacion_arch`, §4; PROP-MDM-001 O-2, opción A): las únicas que
 * admiten `origin: INTERNAL` (C-10 con otra es `422` `external_system.internal_code_unknown`). Lista cerrada que mantiene la
 * prueba de deriva.
 */
export const SUITE_SYSTEM_CODES = ['DT', 'CNS', 'TMS', 'WMS', 'MDM', 'CMS', 'YMS', 'SIL', 'UMS', 'XMS'] as const;

/** Nombre canónico de cada sigla de la suite (catálogo de sistemas de `organizacion_arch` §4). */
export const SUITE_SYSTEM_NAMES: Readonly<Record<(typeof SUITE_SYSTEM_CODES)[number], string>> = {
  DT: 'Sistema de Depósito Temporal',
  CNS: 'Sistema de Contenedores',
  TMS: 'Sistema de Transportes',
  WMS: 'Sistema de Almacenes',
  MDM: 'Sistema de Datos Maestros',
  CMS: 'Sistema de Gestión Comercial',
  YMS: 'Sistema de Patios',
  SIL: 'Sistema de Servicios Logísticos',
  UMS: 'Sistema de Usuarios',
  XMS: 'Sistema de Integraciones',
};

export function isSuiteSystemCode(code: string): boolean {
  return (SUITE_SYSTEM_CODES as readonly string[]).includes(code);
}

/**
 * Lector tolerante de `origin`: ausente o `EXTERNAL` (el valor binario de la propuesta anterior) se lee `CUSTOMER`, que falla
 * cerrado; un valor desconocido no cumple el contrato.
 */
const parseSystemOrigin: Parser<SystemOrigin> = (input, path) => {
  if (input === undefined || input === 'EXTERNAL') return { ok: true, value: DEFAULT_SYSTEM_ORIGIN };
  return oneOf(SYSTEM_ORIGINS)(input, path);
};

/** Instancia o tipo de objeto de un sistema: se desactiva, no se quita. */
export interface ExternalSystemEntry {
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
}

/**
 * Tipo de objeto del sistema (0.13.0, G-763): además de ser activo o no, declara a qué objetos de MDM se aplica
 * (`PARTY`, `ESTABLISHMENT`, `SERVICE`; nunca vacío). Una organización, una sede y un servicio no comparten tipos.
 */
export interface ExternalSystemObjectType extends ExternalSystemEntry {
  readonly appliesTo: readonly ExternalObjectKind[];
}

export interface ExternalSystem extends Audit {
  /**
   * 0.25.0 (`organizacion_arch#ADR-0296` D4): identificador acuñado por MDM, único e inmutable; el que viaja en los eventos que
   * nombran sistemas y el que UMS guarda como `MDMReferenceId`. `null` mientras `mdm-api` no lo publique (lector tolerante:
   * el contrato aún no lo pone en `required`). La sigla `code` sigue siendo la clave natural y la de la ruta.
   */
  readonly id: string | null;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  /** Procedencia (§3.4 de PROP-MDM-006): `INTERNAL` es inmutable; entre `GROUP` y `CUSTOMER` se corrige por C-11. */
  readonly origin: SystemOrigin;
  /**
   * ¿Se ofrece como destino de una referencia externa (PROP-MDM-001 O-3)? Con `false` puede no tener tipos de objeto, y X-02 y
   * S-23 responden `422` `external_reference.system_not_referenceable`.
   */
  readonly acceptsReferences: boolean;
  readonly instances: readonly ExternalSystemEntry[];
  readonly objectTypes: readonly ExternalSystemObjectType[];
  readonly isActive: boolean;
  /** Versión propia del sistema: es la que exige `If-Match` en C-11 a C-13. */
  readonly version: number;
}

/** Filtro de C-09. */
export interface ExternalSystemFilter {
  readonly includeInactive: boolean;
}

/** Entrada de C-10 y C-11: el código se normaliza en el servidor. */
export interface ExternalSystemEntryInput {
  readonly code: string;
  readonly name: string;
  /** Omitido en el contrato es `true`; la interfaz lo envía siempre. */
  readonly isActive: boolean;
}

/** Tipo de objeto de C-10 y C-11: `appliesTo` omitido o vacío es «todos los objetos» (como antes de 0.13.0). */
export interface ExternalSystemObjectTypeInput extends ExternalSystemEntryInput {
  readonly appliesTo?: readonly ExternalObjectKind[];
}

/**
 * C-11 (y base de C-10): reemplaza las listas completas. `origin` y `acceptsReferences` omitidos CONSERVAN el valor actual
 * (a diferencia de las listas). `origin` solo se corrige entre `GROUP` y `CUSTOMER`: `INTERNAL` es inmutable.
 */
export interface ExternalSystemInput {
  readonly name: string;
  readonly description: string | null;
  readonly instances: readonly ExternalSystemEntryInput[];
  readonly objectTypes: readonly ExternalSystemObjectTypeInput[];
  readonly origin?: SystemOrigin;
  readonly acceptsReferences?: boolean;
}

/** C-10. `origin` omitido es `CUSTOMER` (DA-18); `acceptsReferences` omitido es `true`. */
export interface CreateExternalSystemRequest extends ExternalSystemInput {
  readonly code: string;
}

/** `201` de C-10. */
export interface ExternalSystemCreatedResponse {
  readonly code: string;
  readonly version: number;
}

/** Códigos (§3.7): el del sistema empieza por letra; el de una instancia o un tipo admite guion y puede empezar por dígito. */
export const EXTERNAL_SYSTEM_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;
export const EXTERNAL_ENTRY_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,49}$/;

export const EXTERNAL_SYSTEM_NAME_MAX = 200;
export const EXTERNAL_SYSTEM_DESCRIPTION_MAX = 500;

/** Código del sistema normalizado: recorte, mayúsculas y cada tramo de espacios o guiones por `_`. */
export function normalizeExternalSystemCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

/** Código de una instancia o un tipo: recorte, mayúsculas y espacios por `_`; el guion se conserva (`PRD-100`). */
export function normalizeExternalEntryCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '_');
}

export function isValidExternalSystemCode(normalized: string): boolean {
  return EXTERNAL_SYSTEM_CODE_PATTERN.test(normalized);
}

export function isValidExternalEntryCode(normalized: string): boolean {
  return EXTERNAL_ENTRY_CODE_PATTERN.test(normalized);
}

const entryCode = text({ min: 1, max: 50, pattern: EXTERNAL_ENTRY_CODE_PATTERN });

export const parseExternalSystemEntry: Parser<ExternalSystemEntry> = object<ExternalSystemEntry>({
  code: entryCode,
  name: text({ min: 1, max: EXTERNAL_SYSTEM_NAME_MAX }),
  isActive: boolean,
});

export const parseExternalSystemObjectType: Parser<ExternalSystemObjectType> = object<ExternalSystemObjectType>({
  code: entryCode,
  name: text({ min: 1, max: EXTERNAL_SYSTEM_NAME_MAX }),
  isActive: boolean,
  appliesTo: array(oneOf(EXTERNAL_OBJECT_KINDS)),
});

export const parseExternalSystem: Parser<ExternalSystem> = object<ExternalSystem>({
  ...auditShape,
  // 0.25.0: ausente hasta que `mdm-api` lo publique; presente, un uuid.
  id: absentAsNull(uuid),
  code: catalogCode,
  name: text({ min: 1, max: EXTERNAL_SYSTEM_NAME_MAX }),
  description: nullable(text({ max: EXTERNAL_SYSTEM_DESCRIPTION_MAX })),
  origin: parseSystemOrigin,
  // Lector tolerante: un servidor que aún no lo emite admite referencias, como antes de O-3.
  acceptsReferences: absentAs(boolean, true),
  instances: array(parseExternalSystemEntry),
  objectTypes: array(parseExternalSystemObjectType),
  isActive: boolean,
  version,
});

export const parseExternalSystemCreatedResponse: Parser<ExternalSystemCreatedResponse> = object<ExternalSystemCreatedResponse>({
  code: catalogCode,
  version: integer(1),
});

/** El sistema, por código exacto, en una lista leída. */
export function findExternalSystem(systems: readonly ExternalSystem[], code: string): ExternalSystem | undefined {
  return systems.find((system) => system.code === code);
}

/** Sistemas que se ofrecen como destino de una referencia externa (O-3): los que la admiten. */
export function referenceableSystems(systems: readonly ExternalSystem[]): readonly ExternalSystem[] {
  return systems.filter((system) => system.acceptsReferences);
}

/** ¿Se puede ofrecer el sistema a una unidad de negocio (`INV-PTY-31`)? Activo y de la suite o del grupo. */
export function isAssignableToBusinessUnit(system: Pick<ExternalSystem, 'isActive' | 'origin'>): boolean {
  return system.isActive && ASSIGNABLE_SYSTEM_ORIGINS.includes(system.origin);
}

/** Instancias y tipos que se ofrecen al vincular: solo los activos. */
export function activeEntries<T extends ExternalSystemEntry>(entries: readonly T[]): readonly T[] {
  return entries.filter((entry) => entry.isActive);
}

/** Tipos de objeto que se ofrecen al vincular un objeto de MDM: activos y aplicables a él (0.13.0). */
export function applicableObjectTypes(system: ExternalSystem, target: ExternalObjectKind): readonly ExternalSystemObjectType[] {
  return system.objectTypes.filter((type) => type.isActive && type.appliesTo.includes(target));
}

/**
 * `appliesTo` tal como lo normaliza el servidor: omitido o vacío son todos los objetos; sin repetidos y en orden
 * alfabético. `null` si algún valor no es un objeto de MDM (`external_system.applies_to_invalid`).
 */
export function normalizeAppliesTo(raw: readonly string[] | undefined): readonly ExternalObjectKind[] | null {
  if (raw === undefined || raw.length === 0) return [...EXTERNAL_OBJECT_KINDS].toSorted();
  const kinds = new Set<ExternalObjectKind>();
  for (const value of raw) {
    const kind = EXTERNAL_OBJECT_KINDS.find((known) => known === value.trim());
    if (kind === undefined) return null;
    kinds.add(kind);
  }
  return [...kinds].toSorted();
}

/**
 * Regla única de la referencia externa (§3.7, X-02 y S-23) del lado de la interfaz: devuelve el código `422` que daría
 * el servidor, o `null` si el trío es admisible. El mock la aplica igual; la interfaz la usa para anticiparla.
 * `instance` vacía u omitida es `null`. Desde 0.13.0 el tipo de objeto lleva el objeto de MDM que se vincula (`target`).
 */
export type ExternalReferenceRuleCode =
  | 'external_reference.system_unknown'
  | 'external_reference.system_inactive'
  | 'external_reference.system_not_referenceable'
  | 'external_reference.instance_required'
  | 'external_reference.instance_unknown'
  | 'external_reference.instance_inactive'
  | 'external_reference.object_type_unknown'
  | 'external_reference.object_type_inactive'
  | 'external_reference.object_type_not_applicable';

function checkInstance(system: ExternalSystem, instance: string | null): ExternalReferenceRuleCode | null {
  if (system.instances.length === 0) return instance === null ? null : 'external_reference.instance_unknown';
  if (instance === null) return 'external_reference.instance_required';
  const found = system.instances.find((entry) => entry.code === instance);
  if (found === undefined) return 'external_reference.instance_unknown';
  return found.isActive ? null : 'external_reference.instance_inactive';
}

export function checkExternalReference(
  systems: readonly ExternalSystem[],
  systemCode: string,
  systemInstance: string | null,
  objectType: { readonly code: string; readonly target: ExternalObjectKind },
): ExternalReferenceRuleCode | null {
  const system = findExternalSystem(systems, systemCode);
  if (system === undefined) return 'external_reference.system_unknown';
  if (!system.isActive) return 'external_reference.system_inactive';
  // PROP-MDM-001 O-3: después de `system_inactive`.
  if (!system.acceptsReferences) return 'external_reference.system_not_referenceable';
  const instanceIssue = checkInstance(system, systemInstance === null || systemInstance === '' ? null : systemInstance);
  if (instanceIssue !== null) return instanceIssue;
  const type = system.objectTypes.find((entry) => entry.code === objectType.code);
  if (type === undefined) return 'external_reference.object_type_unknown';
  if (!type.isActive) return 'external_reference.object_type_inactive';
  return type.appliesTo.includes(objectType.target) ? null : 'external_reference.object_type_not_applicable';
}

/** ¿La referencia casa con el catálogo (comparación exacta; no exige que el sistema esté activo)? */
export function isReconciled(
  systems: readonly ExternalSystem[],
  systemCode: string,
  systemInstance: string | null,
  objectType: string,
): boolean {
  const system = findExternalSystem(systems, systemCode);
  if (system === undefined) return false;
  const instanceOk = system.instances.length === 0 ? systemInstance === null : system.instances.some((entry) => entry.code === systemInstance);
  return instanceOk && system.objectTypes.some((entry) => entry.code === objectType);
}
