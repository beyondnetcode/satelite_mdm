import type { ActivationRequest, AssignmentStatus, ServiceHistoryEntry, ServiceStatus, SyncStatus, UsageKind, UsageStatus } from '@mdm/contracts';
import type { AuditRecord } from './store.ts';

/*
 * Registros internos del maestro de servicios en el mock: lo que guardaría `mdm-api`, sin los campos que la lectura
 * deriva con la fecha de hoy (`isCurrent`). Mutables a propósito; nunca salen del mock (`service-views.ts`).
 */

export interface TaxTreatmentRecord {
  readonly id: string;
  readonly countryCode: string;
  readonly taxAffectationTypeCode: string;
  readonly detractionCode: string | null;
  readonly validFrom: string;
  validTo: string | null;
}

/**
 * Asociación del uso con una empresa del grupo y una de sus unidades de negocio (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296`
 * D1): hija del uso, sin borrado físico. `partyCode` no se guarda: se lee de la Party al consultar.
 */
export interface ServiceUsageAssignmentRecord {
  readonly id: string;
  readonly partyId: string;
  readonly businessUnitCode: string;
  /** Sedes de esa empresa. Vacío: no se ofrece en ninguna (propuesta ANL-MDM-001). */
  readonly establishmentIds: readonly string[];
  readonly validFrom: string;
  validTo: string | null;
  status: AssignmentStatus;
  endedAt: string | null;
  endedBy: string | null;
  endReason: string | null;
  readonly createdAt: string;
  readonly createdBy: string;
}

export interface ServiceUsageRecord {
  readonly kind: UsageKind;
  status: UsageStatus;
  requiredSupplierRoleTypeCode: string | null;
  everActivated: boolean;
  readonly taxTreatments: TaxTreatmentRecord[];
  /** 0.12.0: las asociaciones del uso, también las terminadas. */
  readonly assignments: ServiceUsageAssignmentRecord[];
}

export interface ServiceRecord extends AuditRecord {
  readonly id: string;
  readonly code: string;
  name: string;
  invoiceDescription: string | null;
  categoryCode: string;
  unitOfMeasureCode: string;
  additionalDataProfileCode: string | null;
  /** «Es servicio integral logístico» (decisión del propietario del 2026-11-04; sustituye al paquete). */
  isIntegratedLogisticsService: boolean;
  validFrom: string | null;
  validTo: string | null;
  status: ServiceStatus;
  version: number;
  readonly usages: ServiceUsageRecord[];
  /** Sin quién editó el borrador: eso sale de la bitácora. */
  activationRequest: Omit<ActivationRequest, 'editedBy'> | null;
  firstActivatedAt: string | null;
  activatedBy: string | null;
  activationRequestedBy: string | null;
  /** Bitácora (S-21), de la más antigua a la más reciente: un elemento por evento de dominio. */
  readonly history: ServiceHistoryEntry[];
}

/** Lo que no cuenta como editar el borrador: crearlo, lo que le pasa a su solicitud y las empresas asociadas, que no se aprueban (D-129). */
const NOT_EDITS: ReadonlySet<string> = new Set([
  'ServiceDrafted',
  'ServiceActivationRequested',
  'ServiceActivationRequestWithdrawn',
  'ServiceActivationRejected',
  'ServiceUsageAssigned',
  'ServiceUsageAssignmentEnded',
]);

/** Quién, aparte de quien lo creó, cambió el borrador, en orden y sin repetir (G-785). Solo vale con la solicitud pendiente: entonces toda la bitácora es de antes de activarse. */
export function draftEditors(service: ServiceRecord): readonly string[] {
  return [...new Set(service.history.filter((entry) => entry.actor !== service.createdBy && !NOT_EDITS.has(entry.eventType)).map((entry) => entry.actor))];
}

/** `ExternalReference` con `mdmObjectType = SERVICE`: agregado propio, con su versión. */
export interface ServiceReferenceRecord extends AuditRecord {
  readonly id: string;
  readonly serviceId: string;
  readonly systemCode: string;
  readonly systemInstance: string | null;
  readonly externalObjectType: string;
  readonly externalKey: string;
  syncStatus: SyncStatus;
  lastSyncedVersion: number | null;
  version: number;
}

export interface ServiceSeedData {
  readonly services: readonly ServiceRecord[];
  readonly references: readonly ServiceReferenceRecord[];
}
