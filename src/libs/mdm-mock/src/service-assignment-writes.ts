import {
  ASSIGNMENT_STATUS_FILTERS,
  deriveDisplayStatus,
  isWithinValidity,
  matchesBusinessUnitStatusFilter,
  type AddServiceUsageAssignmentRequest,
  type AssignmentStatusFilter,
  type CreatedResponse,
  type EndServiceUsageAssignmentRequest,
  type ServiceUsageAssignment,
  type ServiceUsageAssignmentList,
  type ServiceUsageAssignmentPage,
  type ServiceUsageAssignmentQuery,
  type ServiceUsageAssignmentSearchItem,
  type ServiceUsageAssignmentSearchQuery,
  type ServiceUsageAssignmentTarget,
  type UsageKind,
  type WriteResult,
} from '@mdm/contracts';
import { addDays, overlaps } from './clock.ts';
import { optionalDate, requireDate, withinBranch, type MockContext } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, filterRequired, invalid, notFound, unprocessable } from './errors.ts';
import { hasText } from './listing-rules.ts';
import { findService } from './service-queries.ts';
import { assertNotFrozen, assertNotTerminal, event, findUsage, optionalNote, writeService, type ServiceContext } from './service-rules.ts';
import type { ServiceRecord, ServiceUsageAssignmentRecord, ServiceUsageRecord } from './service-store.ts';

/*
 * Asociaciones del uso con una empresa del grupo y una de sus unidades de negocio (API-MDM-004 0.12.0, S-25 a S-28;
 * `organizacion_arch#ADR-0296` D1, D-976). Hijas del uso dentro del agregado `Service`: cada escritura sube la versión del servicio
 * (`If-Match`, `412`) y deja su evento en la bitácora. La validación D1.2 lee las asignaciones de unidad de la Party en la misma
 * operación, sin reacción entre contextos, como el puerto de lectura de `mdm-api`.
 */

/** Ruta de un uso: `/services/{serviceId}/usages/{usageKind}`. */
export interface UsageTarget {
  readonly serviceId: string;
  readonly usageKind: UsageKind;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function statusFilterOf(value: AssignmentStatusFilter | null): AssignmentStatusFilter {
  if (value === null) return 'all';
  return ASSIGNMENT_STATUS_FILTERS.find((item) => item === value) ?? invalid('status', 'validation.status_invalid');
}

function asOfOf(value: string | null, today: string): string {
  return value === null ? today : requireDate('asOf', value, today);
}

/** ¿Tiene la empresa la unidad asignada y vigente en la fecha (BU-01, D1.2)? Una anulada (hasta < desde) no cuenta. */
function isUnitAssignedOn(context: MockContext, partyId: string, businessUnitCode: string, date: string): boolean {
  return [...context.store.businessUnitAssignments.values()].some(
    (record) =>
      record.partyId === partyId &&
      record.businessUnitCode === businessUnitCode &&
      (record.validTo === null || record.validTo >= record.validFrom) &&
      isWithinValidity(record, date),
  );
}

/** La lectura: estado derivado, vigencia y efectividad contra `asOf`; el código de la Party, del maestro. */
/** Una asociación con su servicio y su uso, leída en una fecha. */
interface AssignmentRead {
  readonly service: ServiceRecord;
  readonly usage: ServiceUsageRecord;
  readonly record: ServiceUsageAssignmentRecord;
  readonly asOf: string;
}

/** Sin sedes, `null` como lo lee la web de `mdm-api` (que no las emite, G-1256); la semilla trae algunas como ejemplo. */
function establishmentsOf(context: MockContext, record: ServiceUsageAssignmentRecord): ServiceUsageAssignment['establishments'] {
  if (record.establishmentIds.length === 0) return null;
  const party = context.store.parties.get(record.partyId);
  return record.establishmentIds.flatMap((id) => {
    const site = party?.establishments.find((item) => item.id === id);
    return site === undefined ? [] : [{ id: site.id, code: site.code, name: site.name }];
  });
}

export function toAssignment(context: MockContext, { service, usage, record, asOf }: AssignmentRead): ServiceUsageAssignment {
  const displayStatus = deriveDisplayStatus(record, asOf);
  const isCurrent = displayStatus === 'Current';
  return {
    id: record.id,
    serviceId: service.id,
    serviceVersion: service.version,
    usageKind: usage.kind,
    partyId: record.partyId,
    partyCode: context.store.parties.get(record.partyId)?.code ?? record.partyId.slice(0, 8),
    businessUnitCode: record.businessUnitCode,
    establishments: establishmentsOf(context, record),
    status: record.status,
    displayStatus,
    validFrom: record.validFrom,
    validTo: record.validTo,
    asOf,
    isCurrent,
    isEffective: isCurrent && isUnitAssignedOn(context, record.partyId, record.businessUnitCode, asOf),
    endedAt: record.endedAt,
    endedBy: record.endedBy,
    endReason: record.endReason,
    createdAt: record.createdAt,
    createdBy: record.createdBy,
  };
}

/** Orden de S-25: (partyCode, businessUnitCode, validFrom, id). */
function byParty(a: ServiceUsageAssignment, b: ServiceUsageAssignment): number {
  return a.partyCode.localeCompare(b.partyCode) || a.businessUnitCode.localeCompare(b.businessUnitCode) || a.validFrom.localeCompare(b.validFrom) || a.id.localeCompare(b.id);
}

/** S-25: todas las del uso, sin filtro mínimo ni paginación (ficha acotada). `400` de forma antes que el `404`. */
export function listAssignments(context: MockContext, serviceId: string, usageKind: UsageKind, query: ServiceUsageAssignmentQuery): ServiceUsageAssignmentList {
  const status = statusFilterOf(query.status);
  const asOf = asOfOf(query.asOf, context.clock.today());
  const service = findService(context, serviceId);
  const usage = findUsage(service, usageKind);
  const items = usage.assignments
    // Alcance de la sesión: con una sede seleccionada, solo las asociaciones que cuentan en ella (`withinBranch`).
    .filter((record) => withinBranch(context, record.establishmentIds))
    .map((record) => toAssignment(context, { service, usage, record, asOf }))
    .filter((item) => matchesBusinessUnitStatusFilter(item.displayStatus, status))
    .toSorted(byParty);
  return { items };
}

/** Reglas de consulta de S-28 (`400` de forma y `422` sin filtro mínimo): no dependen de cuántas filas haya. */
export function checkAssignmentSearch(context: MockContext, query: ServiceUsageAssignmentSearchQuery): { readonly status: AssignmentStatusFilter; readonly asOf: string } {
  const status = statusFilterOf(query.status);
  const asOf = asOfOf(query.asOf, context.clock.today());
  if (!hasText(query.partyId) && !hasText(query.businessUnitCode)) filterRequired(['partyId', 'businessUnitCode']);
  return { status, asOf };
}

/** S-28: por empresa o por unidad (ADR-0283 D2), por cursor, ordenada por (serviceCode, usageKind, id). */
export function searchAssignments(context: MockContext, query: ServiceUsageAssignmentSearchQuery): ServiceUsageAssignmentPage {
  const { status, asOf } = checkAssignmentSearch(context, query);
  const items: ServiceUsageAssignmentSearchItem[] = [...context.store.services.values()]
    .flatMap((service) =>
      service.usages
        .filter((usage) => query.usageKind === null || usage.kind === query.usageKind)
        .flatMap((usage) =>
          usage.assignments
            .filter((record) => {
              const siteId = query.establishmentId;
              const site = siteId !== null && siteId.trim() !== '' ? siteId : null;
              return (
                (!hasText(query.partyId) || record.partyId === query.partyId) &&
                (!hasText(query.businessUnitCode) || record.businessUnitCode === query.businessUnitCode) &&
                // Sin sedes no se acota por sede (G-1256), como la web lee lo que emite `mdm-api`.
                (site === null || record.establishmentIds.length === 0 || record.establishmentIds.includes(site)) &&
                // Y la sede seleccionada en la sesión, que acota siempre (AND con la sede del filtro).
                withinBranch(context, record.establishmentIds)
              );
            })
            .map((record) => ({ ...toAssignment(context, { service, usage, record, asOf }), serviceCode: service.code, serviceStatus: service.status })),
        ),
    )
    .filter((item) => matchesBusinessUnitStatusFilter(item.displayStatus, status))
    .toSorted((a, b) => a.serviceCode.localeCompare(b.serviceCode) || a.usageKind.localeCompare(b.usageKind) || a.id.localeCompare(b.id));
  const { limit, cursor, ...filters } = query;
  return cursorPage(items, { limit, cursor }, filters);
}

/** Texto obligatorio del cuerpo de S-26 (`400`): el tipo no garantiza que llegue una cadena. */
function requiredField(field: 'partyId' | 'businessUnitCode', value: unknown, rule: string): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean === '' ? invalid(field, `validation.${rule}_required`) : clean;
}

/** Forma de S-26 (`400`): empresa (uuid), unidad (hasta 50), fechas y su orden. Sin sedes, como `mdm-api` (G-1827). */
function shapeAdd(
  context: MockContext,
  request: AddServiceUsageAssignmentRequest,
): { readonly partyId: string; readonly businessUnitCode: string; readonly validFrom: string; readonly validTo: string | null } {
  const partyId = requiredField('partyId', request.partyId, 'party_id');
  if (!UUID.test(partyId)) invalid('partyId', 'validation.party_id_invalid');
  const businessUnitCode = requiredField('businessUnitCode', request.businessUnitCode, 'business_unit_code');
  if (businessUnitCode.length > 50) invalid('businessUnitCode', 'validation.business_unit_code_too_long');
  const validFrom = requireDate('validFrom', request.validFrom ?? null, context.clock.today());
  const validTo = optionalDate('validTo', request.validTo ?? null);
  if (validTo !== null && validTo < validFrom) invalid('validTo', 'validation.valid_to_before_valid_from');
  return { partyId, businessUnitCode, validFrom, validTo };
}

/**
 * S-26: `400` → `404` (servicio o uso) → `403` → `412` → `422` (empresa, unidad, unidad asignada y vigente en «desde») → `409`
 * (servicio terminal o congelado, unidad desactivada, solape con otra de la misma empresa y unidad en el uso).
 */
export function addAssignment(context: ServiceContext, { serviceId, usageKind }: UsageTarget, request: AddServiceUsageAssignmentRequest, ifMatch: number): CreatedResponse {
  let input = { partyId: '', businessUnitCode: '', validFrom: context.clock.today(), validTo: null as string | null };
  const result = writeService(context, serviceId, ifMatch, {
    shape: () => {
      input = shapeAdd(context, request);
    },
    locate: (service) => findUsage(service, usageKind),
    validate: () => {
      if (!context.store.parties.has(input.partyId)) unprocessable('service.usage_assignment.party_unknown');
      if (!context.store.businessUnits.has(input.businessUnitCode)) unprocessable('service.usage_assignment.business_unit_unknown');
      if (!isUnitAssignedOn(context, input.partyId, input.businessUnitCode, input.validFrom)) unprocessable('service.usage_assignment.business_unit_not_assigned');
    },
    apply: (service) => {
      assertNotFrozen(service);
      if (context.store.businessUnits.get(input.businessUnitCode)?.isActive !== true) conflict('service.usage_assignment.business_unit_inactive');
      const usage = findUsage(service, usageKind);
      const period = { from: input.validFrom, to: input.validTo };
      const clash = usage.assignments.some(
        (other) =>
          other.partyId === input.partyId &&
          other.businessUnitCode === input.businessUnitCode &&
          (other.validTo === null || other.validTo >= other.validFrom) &&
          overlaps({ from: other.validFrom, to: other.validTo }, period),
      );
      if (clash) conflict('service.usage_assignment.overlap');
      const record: ServiceUsageAssignmentRecord = {
        id: context.store.newId(),
        partyId: input.partyId,
        businessUnitCode: input.businessUnitCode,
        // Sin sedes (G-1827): solo las asociaciones de la semilla las traen, como ejemplo de la propuesta de G-1256.
        establishmentIds: [],
        validFrom: input.validFrom,
        validTo: input.validTo,
        status: 'Active',
        endedAt: null,
        endedBy: null,
        endReason: null,
        createdAt: context.clock.now(),
        createdBy: context.actor,
      };
      usage.assignments.push(record);
      return { value: record.id, events: [event('ServiceUsageAssigned', { usageKind })] };
    },
  });
  return { id: result.value, version: result.version };
}

function findAssignment(usage: ServiceUsageRecord, assignmentId: string): ServiceUsageAssignmentRecord {
  return usage.assignments.find((item) => item.id === assignmentId) ?? notFound();
}

const earlier = (a: string, b: string): string => (a < b ? a : b);
const later = (a: string, b: string): string => (a > b ? a : b);

/**
 * S-27: termina (terminal). `validTo` omitido: el menor entre hoy y su «hasta», sin bajar de `validFrom − 1` (una programada
 * queda anulada). Se admite con el uso bloqueado o el servicio `Blocked`, no con el servicio terminal.
 */
export function endAssignment(context: ServiceContext, { serviceId, usageKind, assignmentId }: ServiceUsageAssignmentTarget, request: EndServiceUsageAssignmentRequest, ifMatch: number): WriteResult {
  const today = context.clock.today();
  const requested = optionalDate('validTo', request.validTo ?? null);
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = optionalNote('reason', request.reason);
    },
    locate: (service) => {
      const record = findAssignment(findUsage(service, usageKind), assignmentId);
      if (requested === null) return;
      if (requested < addDays(record.validFrom, -1)) invalid('validTo', 'validation.valid_to_before_valid_from');
      if (record.validTo !== null && requested > record.validTo) invalid('validTo', 'validation.valid_to_after_current_valid_to');
    },
    apply: (service) => {
      assertNotTerminal(service);
      const record = findAssignment(findUsage(service, usageKind), assignmentId);
      if (record.status === 'Ended') conflict('service.usage_assignment.already_ended');
      const fallback = later(addDays(record.validFrom, -1), record.validTo === null ? today : earlier(today, record.validTo));
      record.validTo = requested ?? fallback;
      record.status = 'Ended';
      record.endedAt = context.clock.now();
      record.endedBy = context.actor;
      record.endReason = reason;
      return { value: undefined, events: [event('ServiceUsageAssignmentEnded', { usageKind, reason })] };
    },
  });
}
