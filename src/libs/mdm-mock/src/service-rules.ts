import type { ActivationRequirement, ServiceHistoryEntry, TaxTreatmentInput, UsageKind, WriteResult } from '@mdm/contracts';
import { isWithin, overlaps } from './clock.ts';
import { invalid, notFound, preconditionFailed, conflict, unprocessable, requirementsUnmet, forbidden, badRequest } from './errors.ts';
import type { MockContext } from './context.ts';
import { requireCountry, requireDate } from './context.ts';
import { findService } from './service-queries.ts';
import type { ServiceRecord, ServiceUsageRecord, TaxTreatmentRecord } from './service-store.ts';

/*
 * Reglas comunes de las escrituras del maestro de servicios (API-MDM-004 §2 y §3): el orden de evaluación, las
 * invariantes que cruzan entidades y la bitácora. Una escritura sube la versión del servicio una vez por evento de
 * dominio que emite; cada evento lleva su versión (la `sequence` de DOM-MDM-003 §8).
 */

/** Lo que una escritura del servicio necesita además del contexto: si el portador tiene `service.approve`. */
export interface ServiceContext extends MockContext {
  readonly canApprove: boolean;
}

/** Evento de la bitácora antes de numerarlo. */
export type ServiceEvent = Omit<ServiceHistoryEntry, 'version' | 'occurredAt' | 'actor' | 'reason' | 'comment' | 'usageKind' | 'taxTreatmentId'> &
  Partial<Pick<ServiceHistoryEntry, 'reason' | 'comment' | 'usageKind' | 'taxTreatmentId'>>;

export function event(eventType: string, extra: Partial<Pick<ServiceHistoryEntry, 'reason' | 'comment' | 'usageKind' | 'taxTreatmentId'>> = {}): ServiceEvent {
  return { eventType, ...extra };
}

/** Anota los eventos en la bitácora, sube la versión una vez por evento y la auditoría. */
export function record(context: MockContext, service: ServiceRecord, events: readonly ServiceEvent[]): WriteResult {
  const occurredAt = context.clock.now();
  for (const item of events) {
    service.version += 1;
    service.history.push({
      eventType: item.eventType,
      version: service.version,
      occurredAt,
      actor: context.actor,
      reason: item.reason ?? null,
      comment: item.comment ?? null,
      usageKind: item.usageKind ?? null,
      taxTreatmentId: item.taxTreatmentId ?? null,
    });
  }
  if (events.length > 0) {
    service.updatedAt = occurredAt;
    service.updatedBy = context.actor;
  }
  return { version: service.version };
}

/** Pasos de una escritura sobre el servicio, en el orden de §2.2. */
export interface ServiceWrite<T> {
  /** `400` de forma, antes de leer el servicio. */
  readonly shape?: () => void;
  /** `404` del subrecurso de la ruta (uso, tratamiento). */
  readonly locate?: (service: ServiceRecord) => void;
  /** `403` que depende del estado: M/A tras la activación y la regla del segundo usuario. */
  readonly authorize?: (service: ServiceRecord) => void;
  /** `422`: lo que un catálogo o una regla sin estado no admite. */
  readonly validate?: (service: ServiceRecord) => void;
  /** `409` y la mutación; devuelve el valor y los eventos. */
  readonly apply: (service: ServiceRecord) => { readonly value: T; readonly events: readonly ServiceEvent[] };
}

/** `400` → `404` → `403` → `412` → `422` → `409` (§2.2). */
export function writeService<T>(context: MockContext, serviceId: string, ifMatch: number, write: ServiceWrite<T>): { readonly value: T } & WriteResult {
  write.shape?.();
  const service = findService(context, serviceId);
  write.locate?.(service);
  write.authorize?.(service);
  if (service.version !== ifMatch) preconditionFailed();
  write.validate?.(service);
  const { value, events } = write.apply(service);
  return { value, ...record(context, service, events) };
}

/** Operaciones M/A (§8): desde la primera activación exigen `service.approve`. */
export function requireApproverOnceActivated(context: ServiceContext, service: ServiceRecord): void {
  if (service.firstActivatedAt !== null && !context.canApprove) forbidden();
}

/** `INV-SRV-08`: un servicio terminal no se modifica. */
export function assertNotTerminal(service: ServiceRecord): void {
  if (service.status === 'Discontinued') conflict('service.discontinued');
  if (service.status === 'Discarded') conflict('service.discarded');
}

/** §3.2 regla 2: con solicitud pendiente, el borrador está congelado. */
export function assertNotFrozen(service: ServiceRecord): void {
  assertNotTerminal(service);
  if (service.activationRequest !== null) conflict('service.activation.pending');
}

/** El uso de la ruta, o `404`. */
export function findUsage(service: ServiceRecord, kind: UsageKind): ServiceUsageRecord {
  return service.usages.find((usage) => usage.kind === kind) ?? notFound();
}

/** Motivo obligatorio (S-09, S-12): `400` `validation.reason_required`. */
export function requireReason(reason: string | null | undefined): string {
  const clean = reason?.trim() ?? '';
  if (clean === '') return badRequest('validation.reason_required');
  if (clean.length > 500) return invalid('reason', 'validation.reason_too_long');
  return clean;
}

export function optionalNote(field: 'reason' | 'comment', value: string | null | undefined): string | null {
  const clean = value?.trim() ?? '';
  if (clean.length > 500) return invalid(field, `validation.${field}_too_long`);
  return clean === '' ? null : clean;
}

/** `INV-SRV-09`: «hasta» ≥ «desde». */
export function requireOrdered(from: string | null, to: string | null): void {
  if (from !== null && to !== null && to < from) badRequest('validation.valid_to_before_valid_from');
}

// --- Catálogos ---

type Catalog = ReadonlyMap<string, { readonly isActive: boolean }>;

/** `422` si el código no existe; `409` si está desactivado y `checkActive`. */
export function requireCatalog(catalog: Catalog, code: string, unknown: Parameters<typeof unprocessable>[0]): boolean {
  const item = catalog.get(code);
  if (item === undefined) return unprocessable(unknown);
  return item.isActive;
}

/** Forma (`400`) de un tratamiento de entrada; `validFrom` nulo es hoy. */
export function shapeTreatment(context: MockContext, input: TaxTreatmentInput, prefix: string): { readonly validFrom: string; readonly validTo: string | null } {
  requireCountry(`${prefix}countryCode`, input.countryCode);
  if (input.taxAffectationTypeCode.trim() === '') invalid(`${prefix}taxAffectationTypeCode`, 'validation.tax_affectation_required');
  const validFrom = requireDate(`${prefix}validFrom`, input.validFrom, context.clock.today());
  const validTo = input.validTo === null ? null : requireDate(`${prefix}validTo`, input.validTo, input.validTo);
  requireOrdered(validFrom, validTo);
  return { validFrom, validTo };
}

/** `422` del tratamiento (`INV-SRV-05`): país con catálogo, afectación y detracción de ese país. */
export function validateTreatment(context: MockContext, input: TaxTreatmentInput): void {
  const { taxAffectationTypes, detractionCodes } = context.store;
  if (![...taxAffectationTypes.values()].some((item) => item.countryCode === input.countryCode)) unprocessable('service.tax_treatment.country_unsupported');
  if (taxAffectationTypes.get(input.taxAffectationTypeCode)?.countryCode !== input.countryCode) unprocessable('service.tax_treatment.affectation_unknown');
  if (input.detractionCode !== null && detractionCodes.get(input.detractionCode)?.countryCode !== input.countryCode) unprocessable('service.tax_treatment.detraction_unknown');
}

/** `409` del tratamiento: códigos activos y sin solape con los del mismo país en el uso (`INV-SRV-04`). */
export function admitTreatment(context: MockContext, input: TaxTreatmentInput, period: { readonly validFrom: string; readonly validTo: string | null }, existing: readonly TaxTreatmentRecord[]): void {
  if (context.store.taxAffectationTypes.get(input.taxAffectationTypeCode)?.isActive !== true) conflict('service.tax_treatment.affectation_inactive');
  if (input.detractionCode !== null && context.store.detractionCodes.get(input.detractionCode)?.isActive !== true) conflict('service.tax_treatment.detraction_inactive');
  const clash = existing.some(
    (other) => other.countryCode === input.countryCode && overlaps({ from: other.validFrom, to: other.validTo }, { from: period.validFrom, to: period.validTo }),
  );
  if (clash) conflict('service.tax_treatment.overlap');
}

export function newTreatment(context: MockContext, input: TaxTreatmentInput, period: { readonly validFrom: string; readonly validTo: string | null }): TaxTreatmentRecord {
  return {
    id: context.store.newId(),
    countryCode: input.countryCode,
    taxAffectationTypeCode: input.taxAffectationTypeCode,
    detractionCode: input.detractionCode,
    validFrom: period.validFrom,
    validTo: period.validTo,
  };
}

/** `INV-SRV-06`: tipo de rol exigido al proveedor, solo en compra, existente (`422`) y activo (`409`). */
export function validateSupplierRole(context: MockContext, kind: UsageKind, code: string | null): void {
  if (code === null) return;
  if (kind !== 'PURCHASE') unprocessable('service.usage.supplier_role_only_purchase');
  if (!context.store.roleTypes.has(code)) unprocessable('service.usage.supplier_role_type_unknown');
}

export function admitSupplierRole(context: MockContext, code: string | null): void {
  if (code !== null && context.store.roleTypes.get(code)?.isActive !== true) conflict('service.usage.supplier_role_type_inactive');
}

/** ¿Tiene el uso un tratamiento vigente en la fecha, de cualquier país? */
export function hasTreatmentOn(usage: { readonly taxTreatments: readonly TaxTreatmentRecord[] }, date: string): boolean {
  return usage.taxTreatments.some((item) => isWithin(item.validFrom, item.validTo, date));
}

/** El día en que un servicio necesita tributación: hoy, o su inicio si aún no empezó (G-785, G-790). */
export function taxDay(service: ServiceRecord, today: string): string {
  return service.validFrom !== null && service.validFrom > today ? service.validFrom : today;
}

/** ¿Usa el tratamiento, desde la fecha, una afectación o una detracción desactivada? */
export function usesInactiveCode(context: MockContext, item: TaxTreatmentRecord, date: string): boolean {
  if (item.validTo !== null && item.validTo < date) return false;
  const { taxAffectationTypes, detractionCodes } = context.store;
  if (taxAffectationTypes.get(item.taxAffectationTypeCode)?.isActive !== true) return true;
  return item.detractionCode !== null && detractionCodes.get(item.detractionCode)?.isActive !== true;
}

/** Requisitos de los datos del servicio: inicio, categoría y unidad activas. */
function descriptiveRequirements(context: MockContext, service: ServiceRecord): ActivationRequirement[] {
  const { store } = context;
  const requirements: ActivationRequirement[] = [];
  if (service.validFrom === null) requirements.push('valid_from_missing');
  if (store.serviceCategories.get(service.categoryCode)?.isActive !== true) requirements.push('category_inactive');
  if (store.unitsOfMeasure.get(service.unitOfMeasureCode)?.isActive !== true) requirements.push('unit_of_measure_inactive');
  return requirements;
}

/**
 * `INV-SRV-03` (§3.2 regla 4): nombre; categoría y unidad activas; `validFrom`; un uso `Open` y, por cada uno, un
 * tratamiento vigente en `taxDay`, del país que sea (D-097); ningún código tributario desactivado.
 */
export function unmetRequirements(context: MockContext, service: ServiceRecord): { readonly requirements: ActivationRequirement[]; readonly kinds: UsageKind[] } {
  const requirements = descriptiveRequirements(context, service);
  const open = service.usages.filter((usage) => usage.status === 'Open');
  if (open.length === 0) requirements.push('no_open_usage');
  const date = taxDay(service, context.clock.today());
  const kinds = open.filter((usage) => !hasTreatmentOn(usage, date)).map((usage) => usage.kind);
  if (kinds.length > 0) requirements.push('usage_tax_treatment_missing');
  if (service.usages.some((usage) => usage.taxTreatments.some((item) => usesInactiveCode(context, item, date)))) requirements.push('tax_code_inactive');
  return { requirements, kinds };
}

export function assertActivationRequirements(context: MockContext, service: ServiceRecord): void {
  const { requirements, kinds } = unmetRequirements(context, service);
  if (requirements.length > 0) requirementsUnmet(requirements, kinds);
}
