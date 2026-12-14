import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import { absentAsNull, array, boolean, civilDate, failure, instant, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { actor, catalogCode, version } from './party.ts';
import { SERVICE_STATUSES, USAGE_KINDS, type ServiceStatus, type UsageKind } from './services.ts';

/**
 * Asociación de un uso del servicio con una empresa del grupo y una de sus unidades de negocio (API-MDM-004 0.12.0, S-25 a
 * S-28; `organizacion_arch#ADR-0296` D1; D-976). Hija del uso: la versión que protege su escritura es la del servicio (`If-Match`,
 * `412`). Sin nombres: la empresa y la unidad se nombran con lo que la web ya lee de API-MDM-002.
 */

export const ASSIGNMENT_STATUSES = ['Active', 'Ended'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

/** Estado derivado contra `asOf`; nunca se guarda. */
export const ASSIGNMENT_DISPLAY_STATUSES = ['Scheduled', 'Current', 'Expired', 'Ended'] as const;
export type AssignmentDisplayStatus = (typeof ASSIGNMENT_DISPLAY_STATUSES)[number];

/** Filtro por estado derivado (S-25 y S-28); `history` son vencidas y terminadas. */
export const ASSIGNMENT_STATUS_FILTERS = ['current', 'scheduled', 'expired', 'ended', 'history', 'all'] as const;
export type AssignmentStatusFilter = (typeof ASSIGNMENT_STATUS_FILTERS)[number];

/** `limit` de S-28 (ADR-0261): de 1 a 200, 50 por omisión. */
export const SERVICE_USAGE_ASSIGNMENTS_LIMIT_MAX = 200;
export const SERVICE_USAGE_ASSIGNMENTS_LIMIT_DEFAULT = 50;

/** Sede de la empresa colgada de la asociación (propuesta ANL-MDM-001; enmienda pendiente de ADR-0296 D1). */
export interface ServiceUsageAssignmentEstablishment {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface ServiceUsageAssignment {
  readonly id: string;
  readonly serviceId: string;
  /** Versión del servicio: la del `If-Match` de la siguiente escritura. */
  readonly serviceVersion: number;
  readonly usageKind: UsageKind;
  readonly partyId: string;
  readonly partyCode: string;
  readonly businessUnitCode: string;
  /**
   * Sedes de esa misma empresa en las que el uso cuenta. Vacío: la asociación no se ofrece en ninguna sede
   * (no significa «todas»). `null`: la API no informa sede. La sede de la asociación es una propuesta (G-1256,
   * enmienda pendiente de ADR-0296 D1) que ni API-MDM-004 ni `mdm-api` tienen: hoy la asociación es empresa y unidad.
   */
  readonly establishments: readonly ServiceUsageAssignmentEstablishment[] | null;
  readonly status: AssignmentStatus;
  readonly displayStatus: AssignmentDisplayStatus;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly asOf: string;
  /** Solo el intervalo `[validFrom, validTo]` de la asociación, con `Active`. */
  readonly isCurrent: boolean;
  /** `isCurrent` y, además, la asignación de la unidad a la empresa cubre `asOf` (D1.2). */
  readonly isEffective: boolean;
  readonly endedAt: string | null;
  readonly endedBy: string | null;
  readonly endReason: string | null;
  readonly createdAt: string;
  readonly createdBy: string;
}

/** S-25: todas las asociaciones del uso, sin paginar. */
export interface ServiceUsageAssignmentList {
  readonly items: readonly ServiceUsageAssignment[];
}

/** Elemento de S-28: la asociación con los datos mínimos de su servicio. */
export interface ServiceUsageAssignmentSearchItem extends ServiceUsageAssignment {
  readonly serviceCode: string;
  readonly serviceStatus: ServiceStatus;
}

/** Página de S-28 (ADR-0261): sin total. */
export interface ServiceUsageAssignmentPage {
  readonly items: readonly ServiceUsageAssignmentSearchItem[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Filtros de S-25: ficha acotada, sin filtro mínimo (excepción de fichas, G-167). */
export interface ServiceUsageAssignmentQuery {
  /** `null` es `all`. */
  readonly status: AssignmentStatusFilter | null;
  /** `null` es hoy en Lima. */
  readonly asOf: string | null;
}

/**
 * S-28: exige `partyId` o `businessUnitCode` (`422` `validation.filter_required`, ADR-0283 D2).
 * `establishmentId`, si viene, deja solo las asociaciones que listan esa sede.
 */
export interface ServiceUsageAssignmentSearchQuery {
  readonly partyId: string | null;
  readonly businessUnitCode: string | null;
  readonly establishmentId: string | null;
  readonly usageKind: UsageKind | null;
  readonly status: AssignmentStatusFilter | null;
  readonly asOf: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** S-26. */
export interface AddServiceUsageAssignmentRequest {
  /** Empresa del grupo (Party con el rol que admite unidades). */
  readonly partyId: string;
  readonly businessUnitCode: string;
  // Sin sedes: S-26 de API-MDM-004 no las admite y `mdm-api` responde `400 validation.field_not_allowed`. La sede de la
  // asociación espera la decisión de G-1256 (G-1827).
  /** `null`: hoy en Lima. */
  readonly validFrom: string | null;
  /** `null`: indefinido. */
  readonly validTo: string | null;
}

/** S-27: cuerpo opcional. `validTo` nulo: el menor entre hoy y su «hasta», sin bajar de `validFrom − 1`. */
export interface EndServiceUsageAssignmentRequest {
  readonly validTo: string | null;
  readonly reason: string | null;
}

/** Ruta de una asociación: `/services/{serviceId}/usages/{usageKind}/assignments/{assignmentId}`. */
export interface ServiceUsageAssignmentTarget {
  readonly serviceId: string;
  readonly usageKind: UsageKind;
  readonly assignmentId: string;
}

// --- Analizadores (frontera validada, ADR-0109 P-FE-06) ---

const parseEstablishment = object<ServiceUsageAssignmentEstablishment>({
  id: uuid,
  code: text({ min: 1, max: 50 }),
  name: text({ min: 1, max: 200 }),
});

const assignmentShape = {
  id: uuid,
  serviceId: uuid,
  serviceVersion: version,
  usageKind: oneOf(USAGE_KINDS),
  partyId: uuid,
  partyCode: text({ min: 1, max: 50 }),
  businessUnitCode: catalogCode,
  // Tolerante: `mdm-api` no emite `establishments` (G-1256); exigirlo hacía fallar toda la respuesta.
  establishments: absentAsNull(array(parseEstablishment)),
  status: oneOf(ASSIGNMENT_STATUSES),
  displayStatus: oneOf(ASSIGNMENT_DISPLAY_STATUSES),
  validFrom: civilDate,
  validTo: nullable(civilDate),
  asOf: civilDate,
  isCurrent: boolean,
  isEffective: boolean,
  endedAt: nullable(instant),
  endedBy: nullable(actor),
  endReason: nullable(text({ max: 500 })),
  createdAt: instant,
  createdBy: actor,
} as const;

const parseFields = object<ServiceUsageAssignment>(assignmentShape);

/**
 * Además de la forma: `Ended` lleva su «hasta» y quién y cuándo la terminó (y `Active`, ninguno); `isEffective` implica
 * `isCurrent`, y este, `displayStatus` `Current`. Lo que no cuadra no se pinta a medias.
 */
export const parseServiceUsageAssignment: Parser<ServiceUsageAssignment> = (input, path) => {
  const result = parseFields(input, path);
  if (!result.ok) return result;
  const { status, validTo, endedAt, endedBy, isCurrent, isEffective, displayStatus } = result.value;
  const closed = status === 'Ended' ? validTo !== null && endedAt !== null && endedBy !== null : endedAt === null && endedBy === null;
  if (!closed) return failure(`${path}.endedAt`, 'endedAt, endedBy y validTo solo y siempre con Ended');
  if (isEffective && !isCurrent) return failure(`${path}.isEffective`, 'isEffective solo con isCurrent');
  if (isCurrent !== (displayStatus === 'Current')) return failure(`${path}.isCurrent`, 'isCurrent solo y siempre con displayStatus Current');
  return result;
};

/** S-25: además de la forma, que cada asociación sea del servicio y del uso de la ruta. */
export function parseServiceUsageAssignmentListOf(serviceId: string, usageKind: UsageKind): Parser<ServiceUsageAssignmentList> {
  const parser = object<ServiceUsageAssignmentList>({ items: array(parseServiceUsageAssignment) });
  return (input, path) => {
    const result = parser(input, path);
    if (!result.ok) return result;
    const foreign = result.value.items.findIndex((item) => item.serviceId !== serviceId || item.usageKind !== usageKind);
    return foreign === -1 ? result : failure(`${path}.items[${String(foreign)}]`, 'una asociación del servicio y el uso pedidos');
  };
}

const parseSearchItem: Parser<ServiceUsageAssignmentSearchItem> = (input, path) => {
  const base = parseServiceUsageAssignment(input, path);
  if (!base.ok) return base;
  const extra = object<Pick<ServiceUsageAssignmentSearchItem, 'serviceCode' | 'serviceStatus'>>({
    serviceCode: text({ min: 1, max: 20 }),
    serviceStatus: oneOf(SERVICE_STATUSES),
  })(input, path);
  return extra.ok ? { ok: true, value: { ...base.value, ...extra.value } } : extra;
};

export const parseServiceUsageAssignmentPage: Parser<ServiceUsageAssignmentPage> = object<ServiceUsageAssignmentPage>({
  items: array(parseSearchItem, SERVICE_USAGE_ASSIGNMENTS_LIMIT_MAX),
  nextCursor: nullable(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

// --- Puerto ---

/**
 * S-25 a S-28. Leer exige `service.read`; asociar y terminar, `service.approve` en todo estado del servicio (decisión del
 * propietario del 2026-11-06, D-976). Errores: `412` si el servicio cambió; `422`
 * `service.usage_assignment.party_unknown`, `business_unit_unknown` y `business_unit_not_assigned`; `409`
 * `service.usage_assignment.business_unit_inactive`, `overlap` y `already_ended`, además de los del servicio terminal o
 * congelado.
 */
export interface ServiceUsageAssignmentGateway {
  listServiceUsageAssignments(serviceId: string, usageKind: UsageKind, query: ServiceUsageAssignmentQuery, options?: ReadOptions): Promise<ServiceUsageAssignmentList>;
  addServiceUsageAssignment(serviceId: string, usageKind: UsageKind, request: AddServiceUsageAssignmentRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  endServiceUsageAssignment(target: ServiceUsageAssignmentTarget, request: EndServiceUsageAssignmentRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  searchServiceUsageAssignments(query: ServiceUsageAssignmentSearchQuery, options?: ReadOptions): Promise<ServiceUsageAssignmentPage>;
}
