import { checkExternalReferenceKey } from './external-system-writes.ts';
import type {
  CreatedResponse,
  EndValidityRequest,
  LinkServiceExternalReferenceRequest,
  ReasonRequest,
  TaxTreatmentInput,
  UpdateUsageRequest,
  UsageCreatedResponse,
  UsageInput,
  UsageKind,
  WriteResult,
} from '@mdm/contracts';
import { isWithin } from './clock.ts';
import { requireDate, requireText } from './context.ts';
import { conflict, invalid, notFound, preconditionFailed, requirementsUnmet } from './errors.ts';
import { findService } from './service-queries.ts';
import {
  admitSupplierRole,
  admitTreatment,
  assertNotFrozen,
  assertNotTerminal,
  event,
  findUsage,
  hasTreatmentOn,
  newTreatment,
  optionalNote,
  requireApproverOnceActivated,
  requireOrdered,
  shapeTreatment,
  validateSupplierRole,
  validateTreatment,
  writeService,
  type ServiceContext,
} from './service-rules.ts';
import type { ServiceRecord, ServiceReferenceRecord, ServiceUsageRecord, TaxTreatmentRecord } from './service-store.ts';

/** Escrituras de usos, tratamientos tributarios y referencias externas (S-13 a S-20, S-23 y S-24). */

/** Ruta de un uso: `/services/{serviceId}/usages/{kind}`. */
export interface UsageTarget {
  readonly serviceId: string;
  readonly kind: UsageKind;
}

/** Ruta de un tratamiento del uso. */
export interface TreatmentTarget extends UsageTarget {
  readonly taxTreatmentId: string;
}

/** Ruta de una referencia del servicio. */
export interface ReferenceTarget {
  readonly serviceId: string;
  readonly externalReferenceId: string;
}

/** ¿Se activó alguna vez y sigue vivo? Un uso añadido entonces nace activado y publicado. */
function isLive(service: ServiceRecord): boolean {
  return service.status === 'Active' || service.status === 'Blocked';
}

/** El día en que un servicio publicado necesita tributación: hoy, o su inicio si aún no empezó (G-785). */
function taxDay(service: ServiceRecord, today: string): string {
  return service.validFrom !== null && service.validFrom > today ? service.validFrom : today;
}

/** Nunca un uso abierto sin tributación en un servicio publicado (§3.4): `409` con el uso que la necesita. */
function requireTaxed(context: ServiceContext, service: ServiceRecord, usage: ServiceUsageRecord): void {
  if (isLive(service) && !hasTreatmentOn(usage, taxDay(service, context.clock.today()))) requirementsUnmet(['usage_tax_treatment_missing'], [usage.kind]);
}

/** S-13: añade el uso que falta; en un servicio publicado, con su tratamiento, del país que sea, en el mismo cuerpo. */
export function addUsage(context: ServiceContext, serviceId: string, request: UsageInput, ifMatch: number): UsageCreatedResponse {
  let periods: ReadonlyArray<{ readonly validFrom: string; readonly validTo: string | null }> = [];
  const result = writeService(context, serviceId, ifMatch, {
    shape: () => {
      if (request.taxTreatments.length > 10) invalid('taxTreatments', 'validation.too_many_items');
      periods = request.taxTreatments.map((treatment, index) => shapeTreatment(context, treatment, `taxTreatments[${index}].`));
    },
    authorize: (service) => requireApproverOnceActivated(context, service),
    validate: () => {
      validateSupplierRole(context, request.kind, request.requiredSupplierRoleTypeCode);
      for (const treatment of request.taxTreatments) validateTreatment(context, treatment);
    },
    apply: (service) => {
      assertNotFrozen(service);
      if (service.usages.some((usage) => usage.kind === request.kind)) conflict('service.usage.duplicate');
      admitSupplierRole(context, request.requiredSupplierRoleTypeCode);
      const usage: ServiceUsageRecord = { kind: request.kind, status: 'Open', requiredSupplierRoleTypeCode: request.requiredSupplierRoleTypeCode, everActivated: isLive(service), taxTreatments: [], assignments: [] };
      request.taxTreatments.forEach((treatment, index) => {
        const period = periods[index] ?? { validFrom: context.clock.today(), validTo: null };
        admitTreatment(context, treatment, period, usage.taxTreatments);
        usage.taxTreatments.push(newTreatment(context, treatment, period));
      });
      requireTaxed(context, service, usage);
      service.usages.push(usage);
      return {
        value: undefined,
        events: [event('ServiceUsageEnabled', { usageKind: usage.kind }), ...usage.taxTreatments.map((item) => event('ServiceTaxTreatmentSet', { usageKind: usage.kind, taxTreatmentId: item.id }))],
      };
    },
  });
  return { kind: request.kind, version: result.version };
}

/** S-14: cambia el tipo de rol exigido al proveedor (solo compra). */
export function updateUsage(context: ServiceContext, { serviceId, kind }: UsageTarget, request: UpdateUsageRequest, ifMatch: number): WriteResult {
  return writeService(context, serviceId, ifMatch, {
    locate: (service) => findUsage(service, kind),
    authorize: (service) => requireApproverOnceActivated(context, service),
    validate: () => validateSupplierRole(context, kind, request.requiredSupplierRoleTypeCode),
    apply: (service) => {
      assertNotFrozen(service);
      admitSupplierRole(context, request.requiredSupplierRoleTypeCode);
      const usage = findUsage(service, kind);
      if (usage.requiredSupplierRoleTypeCode === request.requiredSupplierRoleTypeCode) return { value: undefined, events: [] };
      usage.requiredSupplierRoleTypeCode = request.requiredSupplierRoleTypeCode;
      return { value: undefined, events: [event('ServiceUsageChanged', { usageKind: kind })] };
    },
  });
}

/** S-15: retira un uso que nunca estuvo activo; uno activado se bloquea. */
export function removeUsage(context: ServiceContext, serviceId: string, kind: UsageKind, ifMatch: number): WriteResult {
  return writeService(context, serviceId, ifMatch, {
    locate: (service) => findUsage(service, kind),
    authorize: (service) => requireApproverOnceActivated(context, service),
    apply: (service) => {
      assertNotFrozen(service);
      const usage = findUsage(service, kind);
      if (usage.everActivated) conflict('service.usage.was_activated');
      if (service.usages.length === 1) conflict('service.usage.last_one');
      service.usages.splice(service.usages.indexOf(usage), 1);
      return { value: undefined, events: [event('ServiceUsageRemoved', { usageKind: kind })] };
    },
  });
}

/** S-16 y S-17: bloquea o desbloquea un uso sin tocar el otro (ADR-0267 D2). Abrirlo en un servicio publicado pide su tributación. */
export function setUsageBlocked(context: ServiceContext, { serviceId, kind, blocked }: UsageTarget & { readonly blocked: boolean }, request: ReasonRequest, ifMatch: number): WriteResult {
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = optionalNote('reason', request.reason);
    },
    locate: (service) => findUsage(service, kind),
    apply: (service) => {
      assertNotFrozen(service);
      const usage = findUsage(service, kind);
      if (blocked && usage.status === 'Blocked') conflict('service.usage.already_blocked');
      if (!blocked && usage.status === 'Open') conflict('service.usage.not_blocked');
      if (!blocked) {
        requireTaxed(context, service, usage);
        usage.everActivated ||= isLive(service);
      }
      usage.status = blocked ? 'Blocked' : 'Open';
      return { value: undefined, events: [event(blocked ? 'ServiceUsageBlocked' : 'ServiceUsageUnblocked', { usageKind: kind, reason })] };
    },
  });
}

/** S-18: añade un tratamiento con vigencia. */
export function addTaxTreatment(context: ServiceContext, { serviceId, kind }: UsageTarget, request: TaxTreatmentInput, ifMatch: number): CreatedResponse {
  let period = { validFrom: context.clock.today(), validTo: null as string | null };
  const result = writeService(context, serviceId, ifMatch, {
    shape: () => {
      period = shapeTreatment(context, request, '');
    },
    locate: (service) => findUsage(service, kind),
    authorize: (service) => requireApproverOnceActivated(context, service),
    validate: () => validateTreatment(context, request),
    apply: (service) => {
      assertNotFrozen(service);
      const usage = findUsage(service, kind);
      admitTreatment(context, request, period, usage.taxTreatments);
      const treatment = newTreatment(context, request, period);
      usage.taxTreatments.push(treatment);
      return { value: treatment.id, events: [event('ServiceTaxTreatmentSet', { usageKind: kind, taxTreatmentId: treatment.id })] };
    },
  });
  return { id: result.value, version: result.version };
}

function findTreatment(usage: ServiceUsageRecord, taxTreatmentId: string): TaxTreatmentRecord {
  return usage.taxTreatments.find((item) => item.id === taxTreatmentId) ?? notFound();
}

/** S-19: vence un tratamiento (por defecto, hoy). No se edita: se vence y se añade otro (§3.5). */
export function endTaxTreatment(context: ServiceContext, { serviceId, kind, taxTreatmentId }: TreatmentTarget, request: EndValidityRequest, ifMatch: number): WriteResult {
  const today = context.clock.today();
  let validTo = today;
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      validTo = requireDate('validTo', request.validTo, today);
      reason = optionalNote('reason', request.reason);
    },
    locate: (service) => findTreatment(findUsage(service, kind), taxTreatmentId),
    authorize: (service) => requireApproverOnceActivated(context, service),
    apply: (service) => {
      assertNotFrozen(service);
      const usage = findUsage(service, kind);
      const treatment = findTreatment(usage, taxTreatmentId);
      requireOrdered(treatment.validFrom, validTo);
      if (treatment.validTo !== null && treatment.validTo < today) conflict('service.tax_treatment.already_ended');
      if (treatment.validTo !== null && validTo > treatment.validTo) invalid('validTo', 'validation.valid_to_after_current_valid_to');
      const day = taxDay(service, today);
      const endsBefore = !isWithin(treatment.validFrom, validTo, day);
      const others = usage.taxTreatments.some((item) => item !== treatment && isWithin(item.validFrom, item.validTo, day));
      if (isLive(service) && usage.status === 'Open' && endsBefore && !others) conflict('service.tax_treatment.last_current');
      treatment.validTo = validTo;
      return { value: undefined, events: [event('ServiceTaxTreatmentEnded', { usageKind: kind, taxTreatmentId, reason })] };
    },
  });
}

/** S-20: borra un tratamiento; solo en `Draft`, porque nunca se publicó. */
export function removeTaxTreatment(context: ServiceContext, { serviceId, kind, taxTreatmentId }: TreatmentTarget, ifMatch: number): WriteResult {
  return writeService(context, serviceId, ifMatch, {
    locate: (service) => findTreatment(findUsage(service, kind), taxTreatmentId),
    apply: (service) => {
      assertNotTerminal(service);
      if (service.status !== 'Draft') conflict('service.not_draft');
      assertNotFrozen(service);
      const usage = findUsage(service, kind);
      usage.taxTreatments.splice(usage.taxTreatments.indexOf(findTreatment(usage, taxTreatmentId)), 1);
      return { value: undefined, events: [event('ServiceTaxTreatmentRemoved', { usageKind: kind, taxTreatmentId })] };
    },
  });
}

/** S-23: vincula con un objeto del ERP. Crea el agregado `ExternalReference`: sin `If-Match`. */
export function linkReference(context: ServiceContext, serviceId: string, request: LinkServiceExternalReferenceRequest): CreatedResponse {
  const systemCode = requireText('systemCode', request.systemCode, 50, 'system_code');
  const systemInstance = request.systemInstance === null || request.systemInstance.trim() === '' ? null : requireText('systemInstance', request.systemInstance, 50, 'system_instance');
  const externalObjectType = requireText('externalObjectType', request.externalObjectType, 50, 'external_object_type');
  const externalKey = requireText('externalKey', request.externalKey, 100, 'external_key');
  checkExternalReferenceKey(context, { systemCode, systemInstance }, { code: externalObjectType, target: 'SERVICE' });
  const service = findService(context, serviceId);
  if (service.status === 'Discarded' || service.status === 'Discontinued') conflict('external_reference.target_not_active');
  // `INV-SRV-11` = `INV-PTY-13`: una clave del ERP apunta a un solo objeto, aunque esté desvinculada.
  const sameKey = (other: { readonly systemCode: string; readonly systemInstance: string | null; readonly externalObjectType: string; readonly externalKey: string }) =>
    other.systemCode === systemCode && other.systemInstance === systemInstance && other.externalObjectType === externalObjectType && other.externalKey === externalKey;
  if ([...context.store.serviceReferences.values()].some(sameKey) || [...context.store.externalReferences.values()].some(sameKey)) conflict('external_reference.key_duplicate');
  const reference: ServiceReferenceRecord = {
    id: context.store.newId(),
    serviceId,
    systemCode,
    systemInstance,
    externalObjectType,
    externalKey,
    syncStatus: 'Linked',
    lastSyncedVersion: null,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
  context.store.serviceReferences.set(reference.id, reference);
  return { id: reference.id, version: 1 };
}

/** S-24: desvincula (terminal). `If-Match` con la versión de la referencia; una de otro servicio es `404`. */
export function unlinkReference(context: ServiceContext, { serviceId, externalReferenceId }: ReferenceTarget, request: ReasonRequest, ifMatch: number): WriteResult {
  optionalNote('reason', request.reason);
  findService(context, serviceId);
  const reference = context.store.serviceReferences.get(externalReferenceId);
  if (reference?.serviceId !== serviceId) return notFound();
  if (reference.version !== ifMatch) preconditionFailed();
  if (reference.syncStatus === 'Unlinked') conflict('external_reference.already_unlinked');
  reference.syncStatus = 'Unlinked';
  reference.version += 1;
  reference.updatedAt = context.clock.now();
  reference.updatedBy = context.actor;
  return { version: reference.version };
}
