import { isReconciled, type ExternalSystem, type Service, type ServiceExternalReference, type ServiceSummary, type ServiceUsage, type ServiceUsageSummary, type TaxTreatment } from '@mdm/contracts';
import { isWithin } from './clock.ts';
import { draftEditors, type ServiceRecord, type ServiceReferenceRecord, type ServiceUsageRecord, type TaxTreatmentRecord } from './service-store.ts';

/** Lecturas del maestro de servicios: copias nuevas con lo derivado de la fecha (`isCurrent`, §2). */

export function isServiceCurrent(service: ServiceRecord, asOf: string): boolean {
  return service.status === 'Active' && service.validFrom !== null && isWithin(service.validFrom, service.validTo, asOf);
}

export function isTreatmentCurrent(treatment: TaxTreatmentRecord, asOf: string): boolean {
  return isWithin(treatment.validFrom, treatment.validTo, asOf);
}

function toTreatment(treatment: TaxTreatmentRecord, asOf: string): TaxTreatment {
  return { ...treatment, isCurrent: isTreatmentCurrent(treatment, asOf) };
}

function toUsage(usage: ServiceUsageRecord, asOf: string): ServiceUsage {
  return {
    kind: usage.kind,
    status: usage.status,
    requiredSupplierRoleTypeCode: usage.requiredSupplierRoleTypeCode,
    everActivated: usage.everActivated,
    taxTreatments: usage.taxTreatments.map((treatment) => toTreatment(treatment, asOf)),
  };
}

export function toService(service: ServiceRecord, asOf: string): Service {
  return {
    id: service.id,
    code: service.code,
    name: service.name,
    invoiceDescription: service.invoiceDescription,
    categoryCode: service.categoryCode,
    unitOfMeasureCode: service.unitOfMeasureCode,
    additionalDataProfileCode: service.additionalDataProfileCode,
    isIntegratedLogisticsService: service.isIntegratedLogisticsService,
    validFrom: service.validFrom,
    validTo: service.validTo,
    isCurrent: isServiceCurrent(service, asOf),
    status: service.status,
    version: service.version,
    usages: service.usages.map((usage) => toUsage(usage, asOf)),
    activationRequest: service.activationRequest === null ? null : { ...service.activationRequest, editedBy: draftEditors(service) },
    firstActivatedAt: service.firstActivatedAt,
    activatedBy: service.activatedBy,
    activationRequestedBy: service.activationRequestedBy,
    createdAt: service.createdAt,
    createdBy: service.createdBy,
    updatedAt: service.updatedAt,
    updatedBy: service.updatedBy,
  };
}

function toUsageSummary(usage: ServiceUsageRecord, asOf: string, includeTaxTreatments: boolean): ServiceUsageSummary {
  return {
    kind: usage.kind,
    status: usage.status,
    requiredSupplierRoleTypeCode: usage.requiredSupplierRoleTypeCode,
    taxTreatments: includeTaxTreatments ? usage.taxTreatments.map((treatment) => toTreatment(treatment, asOf)) : null,
  };
}

export function toServiceSummary(service: ServiceRecord, asOf: string, includeTaxTreatments: boolean): ServiceSummary {
  return {
    id: service.id,
    code: service.code,
    name: service.name,
    status: service.status,
    categoryCode: service.categoryCode,
    unitOfMeasureCode: service.unitOfMeasureCode,
    additionalDataProfileCode: service.additionalDataProfileCode,
    isIntegratedLogisticsService: service.isIntegratedLogisticsService,
    validFrom: service.validFrom,
    validTo: service.validTo,
    isCurrent: isServiceCurrent(service, asOf),
    usages: service.usages.map((usage) => toUsageSummary(usage, asOf, includeTaxTreatments)),
    activationPending: service.activationRequest !== null,
    firstActivatedAt: service.firstActivatedAt,
    version: service.version,
    updatedAt: service.updatedAt,
  };
}

/** `reconciled` se calcula al leer contra el catálogo de sistemas externos (API-MDM-004 0.5.0, G-763). */
export function toServiceReference(reference: ServiceReferenceRecord, systems: readonly ExternalSystem[]): ServiceExternalReference {
  return {
    reconciled: isReconciled(systems, reference.systemCode, reference.systemInstance, reference.externalObjectType),
    id: reference.id,
    systemCode: reference.systemCode,
    systemInstance: reference.systemInstance,
    externalObjectType: reference.externalObjectType,
    externalKey: reference.externalKey,
    mdmObjectType: 'SERVICE',
    mdmObjectId: reference.serviceId,
    syncStatus: reference.syncStatus,
    lastSyncedVersion: reference.lastSyncedVersion,
    version: reference.version,
    createdAt: reference.createdAt,
    createdBy: reference.createdBy,
    updatedAt: reference.updatedAt,
    updatedBy: reference.updatedBy,
  };
}
