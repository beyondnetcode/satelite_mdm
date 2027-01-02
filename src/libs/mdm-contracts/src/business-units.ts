import type { CatalogPage } from './catalogs.ts';
import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import { absentAsNull, array, boolean, civilDate, failure, instant, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import type { Audit } from './party.ts';
import { PARTY_STATUSES, SYSTEM_ORIGINS, type PartyStatus, type SystemOrigin } from './vocabulary.ts';

/*
 * Unidades de negocio de las empresas del grupo (PROP-MDM-006 0.3.0, `organizacion_arch#ADR-0295`): el catálogo
 * `/catalogs/business-units` (C-27 a C-31), el subrecurso `/parties/{partyId}/business-units` (BU-01 a BU-05), la
 * consulta transversal `/business-unit-assignments` (BU-06) y `GET /parties?businessUnitCode=` (P-01).
 *
 * La asignación (`PartyBusinessUnit`) y sus sistemas son hijas DENTRO del agregado `Party` (DA-02): no tienen versión
 * propia; cada escritura lleva el `If-Match` FUERTE de la Party y la sube. El catálogo es su propio agregado por unidad,
 * con su versión (patrón de los tipos de contacto). Este módulo no importa valores de `party.ts`: `party.ts` lee las
 * asignaciones de la ficha (P-03) con los analizadores de aquí.
 */

// --- Constantes del contrato (§3.6) ---

/** Código de la unidad ya normalizado: como el de un tipo de rol (`^[A-Z][A-Z0-9_]{1,49}$`). */
export const BUSINESS_UNIT_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;
export const BUSINESS_UNIT_NAME_MAX = 200;
export const BUSINESS_UNIT_DESCRIPTION_MAX = 500;
export const BUSINESS_UNIT_OBSERVATIONS_MAX = 500;
export const BUSINESS_UNIT_REASON_MAX = 500;
/** DA-17: de 0 a 20 sistemas en uso a la vez (`400` `validation.failed` con `validation.too_many_systems`). */
export const BUSINESS_UNIT_SYSTEMS_MAX = 20;
/** BU-06 pagina por cursor (ADR-0261): `limit` de 1 a 200, 50 por omisión. */
export const BUSINESS_UNIT_ASSIGNMENTS_LIMIT_MAX = 200;
export const BUSINESS_UNIT_ASSIGNMENTS_LIMIT_DEFAULT = 50;
/** P-01 `businessUnitCode`: repetible, hasta 10 (`validation.business_unit_codes_too_many`). */
export const PARTY_BUSINESS_UNIT_FILTER_MAX = 10;

/** Código normalizado: recorte, mayúsculas y cada tramo de espacios o guiones por `_` («contenedores vacíos» → `CONTENEDORES_VACIOS`). */
export function normalizeBusinessUnitCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

/** ¿El código, ya normalizado, cumple el patrón (`422` `business_unit.code_invalid` si no)? */
export function isValidBusinessUnitCode(normalized: string): boolean {
  return BUSINESS_UNIT_CODE_PATTERN.test(normalized);
}

// --- Vocabulario (§3.6 y §3.9) ---

/** Estado GUARDADO de la asignación: `Ended` es terminal (`INV-PTY-32`). */
export const PARTY_BUSINESS_UNIT_STATUSES = ['Active', 'Ended'] as const;
export type PartyBusinessUnitStatus = (typeof PARTY_BUSINESS_UNIT_STATUSES)[number];

/** Estado DERIVADO contra `asOf` (§3.9): nunca se guarda. */
export const BUSINESS_UNIT_DISPLAY_STATUSES = ['Scheduled', 'Current', 'Expired', 'Ended'] as const;
export type BusinessUnitDisplayStatus = (typeof BUSINESS_UNIT_DISPLAY_STATUSES)[number];

/** Estado guardado del uso de un sistema: quitar no borra. */
export const BUSINESS_UNIT_SYSTEM_STATUSES = ['InUse', 'Removed'] as const;
export type BusinessUnitSystemStatus = (typeof BUSINESS_UNIT_SYSTEM_STATUSES)[number];

/**
 * `full` con `asOf` hoy; `intervals-only` con otra fecha: el estado de la Party y la suspensión del rol no tienen historia,
 * así que `isEffective` solo mira los intervalos (§3.9, R-06).
 */
export const BUSINESS_UNIT_EFFECTIVENESS = ['full', 'intervals-only'] as const;
export type BusinessUnitEffectiveness = (typeof BUSINESS_UNIT_EFFECTIVENESS)[number];

/** Filtro `status` de BU-01 y BU-06: `history` son vencidas y terminadas; por omisión, `all`. */
export const BUSINESS_UNIT_STATUS_FILTERS = ['current', 'scheduled', 'expired', 'ended', 'history', 'all'] as const;
export type BusinessUnitStatusFilter = (typeof BUSINESS_UNIT_STATUS_FILTERS)[number];

/** Vigencia de una asignación: intervalo cerrado `[validFrom, validTo]`; `validTo` nulo es indefinido. */
export interface BusinessUnitValidity {
  readonly status: PartyBusinessUnitStatus;
  readonly validFrom: string;
  readonly validTo: string | null;
}

/** Estado derivado de §3.9: `Ended` manda; si no, por el intervalo frente a `asOf`. */
export function deriveDisplayStatus(assignment: BusinessUnitValidity, asOf: string): BusinessUnitDisplayStatus {
  if (assignment.status === 'Ended') return 'Ended';
  if (assignment.validFrom > asOf) return 'Scheduled';
  return assignment.validTo !== null && assignment.validTo < asOf ? 'Expired' : 'Current';
}

/** `isCurrent` (§3.9): solo el intervalo, porque terminar ya fija el «hasta» final. */
export function isWithinValidity(assignment: Pick<BusinessUnitValidity, 'validFrom' | 'validTo'>, asOf: string): boolean {
  return assignment.validFrom <= asOf && (assignment.validTo === null || asOf <= assignment.validTo);
}

/** ¿El estado derivado pasa el filtro de BU-01 y BU-06? */
export function matchesBusinessUnitStatusFilter(display: BusinessUnitDisplayStatus, filter: BusinessUnitStatusFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'current':
      return display === 'Current';
    case 'scheduled':
      return display === 'Scheduled';
    case 'expired':
      return display === 'Expired';
    case 'ended':
      return display === 'Ended';
    case 'history':
      return display === 'Expired' || display === 'Ended';
  }
}

/** Uso de un sistema en una fecha: intervalo semiabierto `[addedOn, removedOn)` (§3.9). */
export function isSystemInUseOn(system: { readonly addedOn: string; readonly removedOn: string | null }, asOf: string): boolean {
  return system.addedOn <= asOf && (system.removedOn === null || asOf < system.removedOn);
}

// --- Catálogo (C-27 a C-31) ---

/** Unidad de negocio del catálogo: agregado propio con su versión; el código es inmutable y no se reutiliza. */
export interface BusinessUnit extends Audit {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  /** Desactivar no toca las asignaciones existentes; impide las nuevas (DA-09). */
  readonly isActive: boolean;
  /** Versión propia: la que exige `If-Match` en C-29 a C-31. */
  readonly version: number;
}

export interface BusinessUnitFilter {
  readonly includeInactive: boolean;
}

/** C-29 (y base de C-28): lo editable. */
export interface BusinessUnitInput {
  readonly name: string;
  readonly description: string | null;
}

/** C-28: el código se normaliza en el servidor; la unidad nace activa con versión 1. */
export interface CreateBusinessUnitRequest extends BusinessUnitInput {
  readonly code: string;
}

/** `201` de C-28. */
export interface BusinessUnitCreatedResponse {
  readonly code: string;
  readonly version: number;
}

// --- Asignaciones (BU-01 a BU-06) ---

/** Sistema que usa la unidad en esa empresa (`PartyBusinessUnitSystem`), con los nombres del catálogo para la lectura. */
export interface PartyBusinessUnitSystem {
  readonly id: string;
  readonly systemCode: string;
  readonly systemName: string;
  readonly systemOrigin: SystemOrigin;
  /** Actividad del sistema en el catálogo hoy: no entra en `isEffective` (no tiene historia). */
  readonly systemIsActive: boolean;
  readonly systemInstanceCode: string | null;
  readonly systemInstanceName: string | null;
  readonly status: BusinessUnitSystemStatus;
  /** Primer día de uso. */
  readonly addedOn: string;
  /** Primer día SIN uso (`[addedOn, removedOn)`); `removedOn = addedOn` es que nunca se usó. */
  readonly removedOn: string | null;
  readonly inUseOnAsOf: boolean;
}

/** Asignación de una unidad a una empresa del grupo (BU-01, BU-02 y cada elemento de `Party.businessUnits`, §5.2). */
export interface PartyBusinessUnit extends Audit {
  readonly id: string;
  readonly partyId: string;
  /** Versión de la Party: la del `If-Match` (fuerte) de la siguiente escritura. */
  readonly partyVersion: number;
  /** El rol habilitante de la misma Party; lo fija el servidor y es inmutable. */
  readonly partyRoleId: string;
  readonly businessUnitCode: string;
  readonly businessUnitName: string;
  readonly businessUnitIsActive: boolean;
  readonly status: PartyBusinessUnitStatus;
  readonly displayStatus: BusinessUnitDisplayStatus;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** Fecha de la consulta (por omisión, hoy en Lima). */
  readonly asOf: string;
  readonly isCurrent: boolean;
  readonly isEffective: boolean;
  readonly effectiveness: BusinessUnitEffectiveness;
  readonly observations: string | null;
  readonly systems: readonly PartyBusinessUnitSystem[];
  readonly endedAt: string | null;
  readonly endedBy: string | null;
}

/** Elemento de BU-06: la asignación con los datos mínimos de su empresa. */
export interface BusinessUnitAssignment extends PartyBusinessUnit {
  readonly partyCode: string;
  readonly partyLegalName: string;
  readonly partyStatus: PartyStatus;
}

/** Página de BU-06 (ADR-0261): sin total. */
export interface BusinessUnitAssignmentPage {
  readonly items: readonly BusinessUnitAssignment[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/**
 * Empresa que opera una unidad, con lo justo para asociarla a un servicio (BU-06, 0.39.0, D-133). Quien ve servicios pero no
 * organizaciones solo recibe esto, ya sin lo que no se puede asociar; `status` y `partyStatus` llegan `null`.
 */
export interface AssociableCompany {
  /** Id de la asignación de la unidad: una empresa puede tener dos periodos. */
  readonly id: string;
  readonly partyId: string;
  readonly partyCode: string;
  readonly partyLegalName: string;
  readonly businessUnitCode: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly status: PartyBusinessUnitStatus | null;
  readonly partyStatus: PartyStatus | null;
}

export interface AssociableCompanyPage {
  readonly items: readonly AssociableCompany[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Filtros de BU-01: ficha acotada de una Party, sin filtro mínimo (excepción de fichas, G-167). */
export interface PartyBusinessUnitQuery {
  /** `null` es `all`. */
  readonly status: BusinessUnitStatusFilter | null;
  /** `null` es hoy en Lima. Con fecha, los sistemas se filtran a los que estaban en uso ese día (§3.9). */
  readonly asOf: string | null;
}

/** BU-06: exige `partyId`, `businessUnitCode` o `systemCode` (`422` `validation.filter_required`, ADR-0283 D2). */
export interface BusinessUnitAssignmentQuery {
  readonly partyId: string | null;
  readonly businessUnitCode: string | null;
  readonly systemCode: string | null;
  /** Solo con `systemCode` (sin él, `400` `validation.failed` con `validation.filter_combination_invalid` en este campo). */
  readonly systemInstanceCode: string | null;
  readonly status: BusinessUnitStatusFilter | null;
  readonly effectiveOnly: boolean;
  readonly asOf: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** Sistema en el cuerpo de BU-03 y BU-04. */
export interface BusinessUnitSystemInput {
  readonly systemCode: string;
  /** Opcional (DA-05): si se informa, es del sistema y está activa. */
  readonly systemInstanceCode: string | null;
  /** Omitido: el mayor entre hoy y el «desde» de la asignación. */
  readonly addedOn: string | null;
}

/** BU-03. */
export interface AssignBusinessUnitRequest {
  readonly businessUnitCode: string;
  /** Omitido: hoy en Lima. */
  readonly validFrom: string | null;
  /** Obligatorio si el rol habilitante tiene «hasta»; si no, `null` es indefinido. */
  readonly validTo: string | null;
  readonly observations: string | null;
  /** Omitido: lista vacía (DA-17). */
  readonly systems: readonly BusinessUnitSystemInput[];
}

/**
 * BU-04: REEMPLAZA `validTo`, `observations` y la lista de sistemas en uso. Los que faltan pasan a `Removed` con `removedOn`
 * (omitido: el mayor entre hoy y su `addedOn`); los nuevos se añaden con su `addedOn`; uno cuya instancia cambia se quita y
 * se añade el mismo día. `businessUnitCode` y `validFrom` no se editan (`400` `validation.field_not_allowed`).
 */
export interface ChangeBusinessUnitAssignmentRequest {
  readonly validTo: string | null;
  readonly observations: string | null;
  readonly systems: readonly BusinessUnitSystemInput[];
  readonly removedOn: string | null;
}

/** BU-05: cuerpo opcional. `validTo` omitido: el menor entre hoy y su «hasta» (sin bajar de `validFrom − 1`). */
export interface EndBusinessUnitAssignmentRequest {
  readonly validTo: string | null;
  readonly reason: string | null;
}

// --- `ETag` de las lecturas (§5.2) ---

/** `ETag` de C-27: la suma de las versiones del catálogo (cambia con cualquier escritura). */
export function catalogVersionSum(items: ReadonlyArray<{ readonly version: number }>): number {
  return items.reduce((sum, item) => sum + item.version, 0);
}

/**
 * `ETag` DÉBIL y compuesto de BU-01 y BU-02 (§5.2): versión de la Party, `ETag` de C-27, `ETag` de C-09 y `asOf`
 * (`W/"p42.u7.s15.d20261105"`). Solo sirve para `If-None-Match`: para escribir, el `If-Match` es el fuerte de la Party.
 */
export function businessUnitsReadETag(parts: { readonly partyVersion: number; readonly businessUnitsVersion: number; readonly systemsVersion: number; readonly asOf: string }): string {
  return `W/"p${String(parts.partyVersion)}.u${String(parts.businessUnitsVersion)}.s${String(parts.systemsVersion)}.d${parts.asOf.replaceAll('-', '')}"`;
}

// --- Analizadores (frontera validada, ADR-0109 P-FE-06) ---

const code50 = text({ min: 1, max: 50, pattern: /^[A-Z0-9_-]+$/ });
const actorText = text({ max: 200 });
const auditFields = {
  createdAt: instant,
  createdBy: actorText,
  updatedAt: nullable(instant),
  updatedBy: nullable(actorText),
} as const;

export const parseBusinessUnit: Parser<BusinessUnit> = object<BusinessUnit>({
  ...auditFields,
  code: code50,
  name: text({ min: 1, max: BUSINESS_UNIT_NAME_MAX }),
  description: nullable(text({ max: BUSINESS_UNIT_DESCRIPTION_MAX })),
  isActive: boolean,
  version: integer(1),
});

export const parseBusinessUnitCreatedResponse: Parser<BusinessUnitCreatedResponse> = object<BusinessUnitCreatedResponse>({ code: code50, version: integer(1) });

export const parsePartyBusinessUnitSystem: Parser<PartyBusinessUnitSystem> = object<PartyBusinessUnitSystem>({
  id: uuid,
  systemCode: code50,
  systemName: text({ min: 1, max: 200 }),
  systemOrigin: oneOf(SYSTEM_ORIGINS),
  systemIsActive: boolean,
  systemInstanceCode: nullable(code50),
  systemInstanceName: nullable(text({ min: 1, max: 200 })),
  status: oneOf(BUSINESS_UNIT_SYSTEM_STATUSES),
  addedOn: civilDate,
  removedOn: nullable(civilDate),
  inUseOnAsOf: boolean,
});

const assignmentShape = {
  ...auditFields,
  id: uuid,
  partyId: uuid,
  partyVersion: integer(1),
  partyRoleId: uuid,
  businessUnitCode: code50,
  businessUnitName: text({ min: 1, max: BUSINESS_UNIT_NAME_MAX }),
  businessUnitIsActive: boolean,
  status: oneOf(PARTY_BUSINESS_UNIT_STATUSES),
  displayStatus: oneOf(BUSINESS_UNIT_DISPLAY_STATUSES),
  validFrom: civilDate,
  validTo: nullable(civilDate),
  asOf: civilDate,
  isCurrent: boolean,
  isEffective: boolean,
  effectiveness: oneOf(BUSINESS_UNIT_EFFECTIVENESS),
  observations: nullable(text({ max: BUSINESS_UNIT_OBSERVATIONS_MAX })),
  systems: array(parsePartyBusinessUnitSystem),
  endedAt: nullable(instant),
  endedBy: nullable(actorText),
} as const;

const parseAssignmentFields = object<PartyBusinessUnit>(assignmentShape);

/** Una asignación: además de la forma, `Ended` lleva su «hasta» final y quién la terminó (`CK_PartyBusinessUnits_Closure`). */
export const parsePartyBusinessUnit: Parser<PartyBusinessUnit> = (input, path) => {
  const result = parseAssignmentFields(input, path);
  if (!result.ok) return result;
  const { status, validTo, endedAt, endedBy } = result.value;
  const closed = status === 'Ended' ? validTo !== null && endedAt !== null && endedBy !== null : endedAt === null && endedBy === null;
  return closed ? result : failure(`${path}.endedAt`, 'endedAt, endedBy y validTo solo y siempre con Ended');
};

/** BU-01 de una Party: además de la forma, que cada asignación sea de esa Party. */
export function parsePartyBusinessUnitsOf(partyId: string): Parser<readonly PartyBusinessUnit[]> {
  return (input, path) => {
    const result = array(parsePartyBusinessUnit)(input, path);
    if (!result.ok) return result;
    const foreign = result.value.findIndex((item) => item.partyId !== partyId);
    return foreign === -1 ? result : failure(`${path}[${String(foreign)}].partyId`, 'el id de la Party');
  };
}

/** BU-02: la asignación pedida, de esa Party. */
export function parsePartyBusinessUnitOf(partyId: string, assignmentId: string): Parser<PartyBusinessUnit> {
  return (input, path) => {
    const result = parsePartyBusinessUnit(input, path);
    if (!result.ok) return result;
    if (result.value.partyId !== partyId) return failure(`${path}.partyId`, 'el id de la Party');
    return result.value.id === assignmentId ? result : failure(`${path}.id`, 'el id de la asignación pedida');
  };
}

const parseAssignmentItem: Parser<BusinessUnitAssignment> = (input, path) => {
  const base = parsePartyBusinessUnit(input, path);
  if (!base.ok) return base;
  const extra = object<Pick<BusinessUnitAssignment, 'partyCode' | 'partyLegalName' | 'partyStatus'>>({
    partyCode: text({ min: 1, max: 100 }),
    partyLegalName: text({ min: 1, max: 200 }),
    partyStatus: oneOf(PARTY_STATUSES),
  })(input, path);
  return extra.ok ? { ok: true, value: { ...base.value, ...extra.value } } : extra;
};

export const parseBusinessUnitAssignmentPage: Parser<BusinessUnitAssignmentPage> = object<BusinessUnitAssignmentPage>({
  items: array(parseAssignmentItem, BUSINESS_UNIT_ASSIGNMENTS_LIMIT_MAX),
  nextCursor: nullable(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

/** BU-06 leído solo por sus empresas: admite la fila entera y la reducida. */
export const parseAssociableCompanyPage: Parser<AssociableCompanyPage> = object<AssociableCompanyPage>({
  items: array(
    object<AssociableCompany>({
      id: uuid,
      partyId: uuid,
      partyCode: text({ min: 1, max: 100 }),
      partyLegalName: text({ min: 1, max: 200 }),
      businessUnitCode: assignmentShape.businessUnitCode,
      validFrom: civilDate,
      validTo: nullable(civilDate),
      status: absentAsNull(assignmentShape.status),
      partyStatus: absentAsNull(oneOf(PARTY_STATUSES)),
    }),
    BUSINESS_UNIT_ASSIGNMENTS_LIMIT_MAX,
  ),
  nextCursor: nullable(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

// --- Puerto ---

/**
 * Puerto de las unidades de negocio. Leer exige `party.read`; asignar, editar y terminar, `party.maintain` (DA-10);
 * administrar el catálogo, `party.catalog_admin` (§7, supuesto G-622). Ruta con un id que no es de la Party: `404`
 * `common.not_found` (el código interno `party_business_unit.not_found` se publica así, como todo `*.not_found`).
 */
export interface BusinessUnitGateway {
  /** C-27: el catálogo entero, sin paginar (exento de D-090 por DA-12). */
  listBusinessUnits(filter: BusinessUnitFilter, options?: ReadOptions): Promise<CatalogPage<BusinessUnit>>;
  /** C-36 (0.28.0): ficha por código exacto, activa o no; `404` si no existe. */
  getBusinessUnit(code: string, options?: ReadOptions): Promise<BusinessUnit>;
  /** C-28. */
  createBusinessUnit(request: CreateBusinessUnitRequest): Promise<BusinessUnitCreatedResponse>;
  /** C-29: nombre y descripción; `If-Match` con la versión de la unidad. */
  changeBusinessUnit(code: string, request: BusinessUnitInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** C-30: reversible; las asignaciones existentes se conservan (DA-09). Sin cuerpo. */
  deactivateBusinessUnit(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** C-31. Sin cuerpo. */
  activateBusinessUnit(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** BU-01. */
  listPartyBusinessUnits(partyId: string, query: PartyBusinessUnitQuery, options?: ReadOptions): Promise<readonly PartyBusinessUnit[]>;
  /** BU-02. */
  getPartyBusinessUnit(partyId: string, assignmentId: string, options?: ReadOptions): Promise<PartyBusinessUnit>;
  /** BU-03: `If-Match` con la versión de la Party; `201` con `{ id, version }`. */
  assignBusinessUnit(partyId: string, request: AssignBusinessUnitRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  /** BU-04: reemplaza el «hasta», las observaciones y los sistemas en uso. */
  changeBusinessUnitAssignment(partyId: string, assignmentId: string, request: ChangeBusinessUnitAssignmentRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** BU-05: termina (terminal). */
  endBusinessUnitAssignment(partyId: string, assignmentId: string, request: EndBusinessUnitAssignmentRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** BU-06: consulta transversal por cursor; exige `partyId`, `businessUnitCode` o `systemCode`. */
  searchBusinessUnitAssignments(query: BusinessUnitAssignmentQuery, options?: ReadOptions): Promise<BusinessUnitAssignmentPage>;
  /** BU-06 por la unidad, para elegir la empresa que se asocia a un servicio: basta ver servicios (D-133). */
  listAssociableCompanies(businessUnitCode: string, options?: ReadOptions): Promise<AssociableCompanyPage>;
}
