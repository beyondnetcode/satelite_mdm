import type { ServiceSortField, ServiceStatus, UsageKind } from './services.ts';
import type { SortOrder } from './vocabulary.ts';

/**
 * Peticiones del maestro de servicios (API-MDM-004 §4 y §5; OpenAPI `components/schemas`). Cuerpos estrictos
 * (`additionalProperties: false`, D-053): solo los campos que declara cada esquema. Lo opcional va como `null`
 * explícito, igual que en Party; el cliente HTTP lo serializa tal cual.
 */

/** S-01. Solo los filtros que usa la interfaz; `updatedSince` es de los consumidores (§4.1). */
export interface ServiceQuery {
  readonly search: string | null;
  readonly usageKind: UsageKind | null;
  /** `true`: solo utilizables en una línea nueva en `asOf`. */
  readonly usableOnly: boolean;
  /** `null`: todos menos `Discarded`. */
  readonly status: ServiceStatus | null;
  /** `true`: bandeja del aprobador; `false`: sin solicitud; `null`: indiferente. */
  readonly activationPending: boolean | null;
  readonly categoryCode: string | null;
  /** `null`: todas las unidades de medida. Si viene, solo los servicios que se definen con esa unidad. Filtro opcional y mínimo. */
  readonly unitOfMeasureCode: string | null;
  /** `true`: solo los integrales (SIL); `false`: solo los que no lo son; `null`: todos. Acota como `categoryCode` (§4.3). */
  readonly isIntegratedLogisticsService: boolean | null;
  readonly includeTaxTreatments: boolean;
  readonly sortBy: ServiceSortField;
  readonly sortOrder: SortOrder;
  readonly page: number;
  readonly pageSize: number;
}

/** Tratamiento tributario por uso y país (S-02, S-13 y S-18). `validFrom` nulo es hoy. */
export interface TaxTreatmentInput {
  readonly countryCode: string;
  readonly taxAffectationTypeCode: string;
  readonly detractionCode: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** Uso (S-02 y S-13). `requiredSupplierRoleTypeCode` solo en `PURCHASE`. */
export interface UsageInput {
  readonly kind: UsageKind;
  readonly requiredSupplierRoleTypeCode: string | null;
  readonly taxTreatments: readonly TaxTreatmentInput[];
}

/** S-02: alta en `Draft`. Sin precio, moneda, cuenta ni proveedor (ADR-0267 D3 y D4). */
export interface CreateServiceRequest {
  readonly code: string;
  readonly name: string;
  readonly invoiceDescription: string | null;
  readonly categoryCode: string;
  readonly unitOfMeasureCode: string;
  readonly additionalDataProfileCode: string | null;
  /** «Es servicio integral logístico»; la web lo envía siempre. */
  readonly isIntegratedLogisticsService: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly usages: readonly UsageInput[];
}

/** S-04: `PUT` con los ocho campos siempre (`isIntegratedLogisticsService` sustituye al paquete). */
export interface UpdateServiceRequest {
  readonly name: string;
  readonly invoiceDescription: string | null;
  readonly categoryCode: string;
  readonly unitOfMeasureCode: string;
  readonly additionalDataProfileCode: string | null;
  readonly isIntegratedLogisticsService: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** S-06 y S-08: comentario opcional, hasta 500. */
export interface CommentRequest {
  readonly comment: string | null;
}

/** S-09 y S-12: motivo obligatorio (`400` `validation.reason_required`). */
export interface RequiredReasonRequest {
  readonly reason: string;
}

/** S-14: `null` quita el tipo de rol exigido. */
export interface UpdateUsageRequest {
  readonly requiredSupplierRoleTypeCode: string | null;
}

/** S-23: el objeto de MDM sale de la ruta. */
export interface LinkServiceExternalReferenceRequest {
  readonly systemCode: string;
  readonly systemInstance: string | null;
  readonly externalObjectType: string;
  readonly externalKey: string;
}

/** S-21: página por cursor. */
export interface ServiceHistoryQuery {
  readonly limit: number;
  readonly cursor: string | null;
}

/** SC-01 a SC-05. */
export interface ServiceCatalogFilter {
  readonly includeInactive: boolean;
}

/** SC-03 y SC-04: `null`, los de todos los países. */
export interface CountryCatalogFilter extends ServiceCatalogFilter {
  readonly countryCode: string | null;
}

/** Ruta de un tratamiento tributario: `/services/{serviceId}/usages/{usageKind}/tax-treatments/{taxTreatmentId}`. */
export interface TaxTreatmentTarget {
  readonly serviceId: string;
  readonly usageKind: UsageKind;
  readonly taxTreatmentId: string;
}
