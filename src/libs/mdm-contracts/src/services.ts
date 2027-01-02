import { unitMeasureShape, type UnitMeasure } from './regional.ts';
import { absentAs, array, boolean, civilDate, instant, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { actor, auditShape, catalogCode, countryCode, pageInfoShape, pageOf, version, type Audit, type PageInfo } from './party.ts';
import { SYNC_STATUSES, type SyncStatus } from './vocabulary.ts';

/**
 * Maestro de servicios de venta y de compra (API-MDM-004 §5; OpenAPI `openapi-servicios-mdm-004.yaml`,
 * `components/schemas`). Lo opcional del contrato se expresa con `null` explícito, como en Party. Los literales se
 * conservan tal cual los publica el contrato (D-025): `Draft`, `SALE`, `PE-10`. Sin precio, moneda ni cuenta
 * contable: la frontera de ADR-0267 D3 y D4 la impone el contrato (D-056).
 */

export const SERVICE_STATUSES = ['Draft', 'Active', 'Blocked', 'Discontinued', 'Discarded'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

/** Enumeración cerrada (DOM-MDM-003 §3.2). */
export const USAGE_KINDS = ['SALE', 'PURCHASE'] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export const USAGE_STATUSES = ['Open', 'Blocked'] as const;
export type UsageStatus = (typeof USAGE_STATUSES)[number];

/** Requisitos de activación (`unmetRequirements`, §6.2). La interfaz los trata como abiertos: uno nuevo tiene texto genérico. */
export const ACTIVATION_REQUIREMENTS = [
  'valid_from_missing',
  'category_inactive',
  'unit_of_measure_inactive',
  'no_open_usage',
  'usage_tax_treatment_missing',
  'tax_code_inactive',
] as const;
export type ActivationRequirement = (typeof ACTIVATION_REQUIREMENTS)[number];

/** Criterio de orden de S-01 (§4). */
export const SERVICE_SORT_FIELDS = ['code', 'name', 'createdAt', 'updatedAt'] as const;
export type ServiceSortField = (typeof SERVICE_SORT_FIELDS)[number];

/** Patrón del código normalizado (`SU-SRV-03`): 2 a 20, mayúsculas, números y guiones. */
export const SERVICE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,19}$/;

/** Normalización del código (§2): recorte, mayúsculas invariantes y espacios por `-`. */
export function normalizeServiceCode(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '-');
}

export interface TaxTreatment {
  readonly id: string;
  readonly countryCode: string;
  readonly taxAffectationTypeCode: string;
  readonly detractionCode: string | null;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** Vigente en `asOf` (por defecto hoy). */
  readonly isCurrent: boolean;
}

export interface ServiceUsage {
  readonly kind: UsageKind;
  readonly status: UsageStatus;
  /** Solo `PURCHASE`: tipo de rol que se exige al proveedor (`INV-SRV-06`). */
  readonly requiredSupplierRoleTypeCode: string | null;
  /** Estuvo `Open` en un servicio activo: decide si S-15 lo borra o exige bloquearlo. */
  readonly everActivated: boolean;
  readonly taxTreatments: readonly TaxTreatment[];
}

export interface ServiceUsageSummary {
  readonly kind: UsageKind;
  readonly status: UsageStatus;
  readonly requiredSupplierRoleTypeCode: string | null;
  /** Solo con `include=taxTreatments`; si no, `null`. */
  readonly taxTreatments: readonly TaxTreatment[] | null;
}

/** Solicitud de activación pendiente (§3.2): el servicio sigue en `Draft`. */
export interface ActivationRequest {
  readonly requestedBy: string;
  readonly requestedAt: string;
  readonly comment: string | null;
  /** Quienes, aparte de `createdBy`, cambiaron el borrador: tampoco aprueban ni rechazan (G-785). */
  readonly editedBy: readonly string[];
}

/** Ficha (S-03). */
export interface Service extends Audit {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly invoiceDescription: string | null;
  readonly categoryCode: string;
  readonly unitOfMeasureCode: string;
  readonly additionalDataProfileCode: string | null;
  /**
   * «Es servicio integral logístico»: se puede usar como servicio integral (SIL) o no. Decisión del propietario
   * del 2026-11-04: sustituye al paquete (`packageCode`) y a su catálogo.
   */
  readonly isIntegratedLogisticsService: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** `true` solo si está `Active` y dentro de su vigencia. */
  readonly isCurrent: boolean;
  readonly status: ServiceStatus;
  /** Versión del agregado: su `ETag` y el `If-Match` de toda escritura sobre el servicio y sus usos. */
  readonly version: number;
  readonly usages: readonly ServiceUsage[];
  readonly activationRequest: ActivationRequest | null;
  readonly firstActivatedAt: string | null;
  /** Quien aprobó la activación. */
  readonly activatedBy: string | null;
  /** Quien solicitó la activación aprobada. */
  readonly activationRequestedBy: string | null;
}

/** Elemento de S-01. */
export interface ServiceSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: ServiceStatus;
  readonly categoryCode: string;
  readonly unitOfMeasureCode: string;
  readonly additionalDataProfileCode: string | null;
  /** Columna «SIL» del listado. */
  readonly isIntegratedLogisticsService: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly isCurrent: boolean;
  readonly usages: readonly ServiceUsageSummary[];
  readonly activationPending: boolean;
  readonly firstActivatedAt: string | null;
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface ServicePage extends PageInfo {
  readonly items: readonly ServiceSummary[];
}

/** `201` de S-13: el uso se identifica por su tipo. */
export interface UsageCreatedResponse {
  readonly kind: UsageKind;
  readonly version: number;
}

/** Elemento del historial (S-21). `eventType` es una enumeración abierta (G-684). */
export interface ServiceHistoryEntry {
  readonly eventType: string;
  readonly version: number;
  readonly occurredAt: string;
  readonly actor: string;
  readonly reason: string | null;
  readonly comment: string | null;
  readonly usageKind: UsageKind | null;
  readonly taxTreatmentId: string | null;
}

/** Página por cursor (ADR-0261 D1): sin total. */
export interface ServiceHistoryPage {
  readonly items: readonly ServiceHistoryEntry[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Referencia externa del servicio (S-22): el agregado `ExternalReference` con `mdmObjectType = SERVICE`. */
export interface ServiceExternalReference extends Audit {
  readonly id: string;
  readonly systemCode: string;
  readonly systemInstance: string | null;
  readonly externalObjectType: string;
  readonly externalKey: string;
  readonly mdmObjectType: 'SERVICE';
  readonly mdmObjectId: string;
  readonly syncStatus: SyncStatus;
  readonly lastSyncedVersion: number | null;
  /** 0.5.0 de API-MDM-004 (G-763): `false` si no casa con el catálogo de sistemas externos (referencia anterior). */
  readonly reconciled: boolean;
  readonly version: number;
}

export interface ServiceExternalReferenceList {
  readonly items: readonly ServiceExternalReference[];
}

// --- Catálogos (SC-01 a SC-05): dato, nunca lista fija (G-682) ---

export interface ServiceCatalogEntry {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly isActive: boolean;
  readonly version: number;
}

/** Código de un elemento en el catálogo tributario de un país; como mucho uno por país. */
export interface CountryTaxCode {
  readonly countryCode: string;
  /** De 1 a 10 letras o números (`ZZ`, `06`). */
  readonly code: string;
}

export interface UnitOfMeasure extends ServiceCatalogEntry, UnitMeasure {
  /** UN/ECE Recomendación 20 (`SU-SRV-05`). */
  readonly unEce20Code: string | null;
  /** Su código en el catálogo tributario de cada país que lo tiene (G-730): en Perú, SUNAT catálogo 03 (`SU-SRV-05`). */
  readonly taxCodes: readonly CountryTaxCode[];
}

/**
 * Ficha común de un registro tributario (0.10.0, `TaxCatalogRecord`): como la de categorías y unidades. Se lee con
 * tolerancia: una respuesta anterior a la 0.10.0 no la trae y vale como «no sembrado, sin activar anotado».
 */
export interface TaxCatalogRecordFields {
  /** De la carga inicial; no cambia nunca. Si alguien lo contrastó con la fuente oficial lo dice `verifiedAt`. */
  readonly seeded: boolean;
  /** `null` hasta la primera activación: distingue «Sin activar» de «Inactivo». */
  readonly firstActivatedAt: string | null;
  readonly firstActivatedBy: string | null;
  /** 0.23.0: cuándo se contrastó con la fuente oficial. `null` si nadie lo hizo o si el nombre o un tramo cambiaron después. */
  readonly verifiedAt: string | null;
  readonly verifiedBy: string | null;
}

export interface TaxAffectationType extends ServiceCatalogEntry, TaxCatalogRecordFields {
  readonly countryCode: string;
  /** Valor de la fuente oficial (SUNAT catálogo 07 en PE). */
  readonly officialCode: string;
}

/** Tramo de la tasa de detracción (0.10.0): rige en `[validFrom, validTo]`; `validTo` nulo es indefinido. */
export interface DetractionRate {
  readonly ratePercent: number;
  readonly validFrom: string;
  readonly validTo: string | null;
}

export interface DetractionCode extends ServiceCatalogEntry, TaxCatalogRecordFields {
  readonly countryCode: string;
  /** Valor de la fuente oficial (SUNAT catálogo 54 en PE). */
  readonly officialCode: string;
  /**
   * La tasa que rige hoy (zona horaria del tenant) según `rates`, o `null` si ningún tramo cubre hoy (0.10.0; antes, dato sin
   * vigencia, `SU-API-SRV-07`). No se guarda en el servicio.
   */
  readonly ratePercent: number | null;
  /** 0.10.0: tramos de la tasa ordenados por `validFrom`, sin solape. Una respuesta anterior no los trae: `[]`. */
  readonly rates: readonly DetractionRate[];
}

export interface ServiceCatalogList<T> {
  readonly items: readonly T[];
}

// --- Analizadores: la forma exacta del OpenAPI ---

const serviceCode = text({ min: 1, max: 20 });
const serviceName = text({ min: 1, max: 200 });
const optionalCatalogCode = nullable(text({ max: 50 }));
const usageKind = oneOf(USAGE_KINDS);

/** Un número de 0 a 100, o `null` (la tasa del catálogo de detracciones). */
const percent: Parser<number | null> = (input, path) =>
  input === null || (typeof input === 'number' && Number.isFinite(input) && input >= 0 && input <= 100)
    ? { ok: true, value: input }
    : { ok: false, path, expected: 'número de 0 a 100 o null' };

/** Un campo que el OpenAPI declara opcional y que la interfaz lee como `null` si falta. */
function optionalField<T>(parser: Parser<T>): Parser<T | null> {
  return (input, path) => (input === undefined || input === null ? { ok: true, value: null } : parser(input, path));
}

export const parseTaxTreatment: Parser<TaxTreatment> = object<TaxTreatment>({
  id: uuid,
  countryCode,
  taxAffectationTypeCode: catalogCode,
  detractionCode: optionalCatalogCode,
  validFrom: civilDate,
  validTo: nullable(civilDate),
  isCurrent: boolean,
});

export const parseServiceUsage: Parser<ServiceUsage> = object<ServiceUsage>({
  kind: usageKind,
  status: oneOf(USAGE_STATUSES),
  requiredSupplierRoleTypeCode: optionalCatalogCode,
  everActivated: boolean,
  taxTreatments: array(parseTaxTreatment),
});

export const parseServiceUsageSummary: Parser<ServiceUsageSummary> = object<ServiceUsageSummary>({
  kind: usageKind,
  status: oneOf(USAGE_STATUSES),
  requiredSupplierRoleTypeCode: optionalCatalogCode,
  taxTreatments: optionalField(array(parseTaxTreatment)),
});

export const parseActivationRequest: Parser<ActivationRequest> = object<ActivationRequest>({
  requestedBy: actor,
  requestedAt: instant,
  comment: nullable(text({ max: 500 })),
  editedBy: array(actor),
});

/** De 1 a 2 usos sin repetir tipo (`INV-SRV-02`). */
function usagesOf<T extends { readonly kind: UsageKind }>(parser: Parser<T>): Parser<readonly T[]> {
  const list = array(parser, 2);
  return (input, path) => {
    const result = list(input, path);
    if (!result.ok) return result;
    const kinds = new Set(result.value.map((usage) => usage.kind));
    if (result.value.length === 0 || kinds.size !== result.value.length) return { ok: false, path, expected: 'uno o dos usos sin repetir tipo' };
    return result;
  };
}

export const parseService: Parser<Service> = object<Service>({
  ...auditShape,
  id: uuid,
  code: serviceCode,
  name: serviceName,
  invoiceDescription: nullable(text({ max: 250 })),
  categoryCode: catalogCode,
  unitOfMeasureCode: catalogCode,
  additionalDataProfileCode: optionalCatalogCode,
  isIntegratedLogisticsService: boolean,
  validFrom: nullable(civilDate),
  validTo: nullable(civilDate),
  isCurrent: boolean,
  status: oneOf(SERVICE_STATUSES),
  version,
  usages: usagesOf(parseServiceUsage),
  activationRequest: nullable(parseActivationRequest),
  firstActivatedAt: nullable(instant),
  activatedBy: nullable(actor),
  activationRequestedBy: nullable(actor),
});

export const parseServiceSummary: Parser<ServiceSummary> = object<ServiceSummary>({
  id: uuid,
  code: serviceCode,
  name: serviceName,
  status: oneOf(SERVICE_STATUSES),
  categoryCode: catalogCode,
  unitOfMeasureCode: catalogCode,
  additionalDataProfileCode: optionalCatalogCode,
  isIntegratedLogisticsService: boolean,
  validFrom: nullable(civilDate),
  validTo: nullable(civilDate),
  isCurrent: boolean,
  usages: usagesOf(parseServiceUsageSummary),
  activationPending: boolean,
  firstActivatedAt: nullable(instant),
  version,
  updatedAt: nullable(instant),
});

export const parseServicePage: Parser<ServicePage> = pageOf(object<ServicePage>({ ...pageInfoShape, items: array(parseServiceSummary) }));

export const parseUsageCreatedResponse: Parser<UsageCreatedResponse> = object<UsageCreatedResponse>({ kind: usageKind, version: integer(1) });

export const parseServiceHistoryEntry: Parser<ServiceHistoryEntry> = object<ServiceHistoryEntry>({
  eventType: text({ min: 1, max: 100 }),
  version,
  occurredAt: instant,
  actor,
  reason: nullable(text({ max: 500 })),
  comment: optionalField(text({ max: 500 })),
  usageKind: optionalField(usageKind),
  taxTreatmentId: optionalField(uuid),
});

export const parseServiceHistoryPage: Parser<ServiceHistoryPage> = object<ServiceHistoryPage>({
  items: array(parseServiceHistoryEntry),
  nextCursor: nullable(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

export const parseServiceExternalReference: Parser<ServiceExternalReference> = object<ServiceExternalReference>({
  ...auditShape,
  id: uuid,
  systemCode: text({ min: 1, max: 50 }),
  systemInstance: nullable(text({ max: 50 })),
  externalObjectType: text({ min: 1, max: 50 }),
  externalKey: text({ min: 1, max: 100 }),
  mdmObjectType: oneOf(['SERVICE'] as const),
  mdmObjectId: uuid,
  syncStatus: oneOf(SYNC_STATUSES),
  lastSyncedVersion: nullable(integer(1)),
  reconciled: boolean,
  version,
});

/** Lista de referencias de un servicio: todas del servicio de la ruta. */
export function parseServiceExternalReferenceList(serviceId: string): Parser<ServiceExternalReferenceList> {
  const parser = object<ServiceExternalReferenceList>({ items: array(parseServiceExternalReference) });
  return (input, path) => {
    const result = parser(input, path);
    if (!result.ok) return result;
    const foreign = result.value.items.findIndex((item) => item.mdmObjectId !== serviceId);
    return foreign === -1 ? result : { ok: false, path: `${path}.items[${foreign}].mdmObjectId`, expected: 'el id del servicio' };
  };
}

const catalogEntryShape = {
  code: catalogCode,
  name: text({ min: 1, max: 200 }),
  description: optionalField(text({ max: 500 })),
  isActive: boolean,
  version,
} as const;

export const parseServiceCatalogEntry: Parser<ServiceCatalogEntry> = object<ServiceCatalogEntry>(catalogEntryShape);

const parseCountryTaxCode: Parser<CountryTaxCode> = object<CountryTaxCode>({ countryCode, code: text({ min: 1, max: 10 }) });

export const parseUnitOfMeasure: Parser<UnitOfMeasure> = object<UnitOfMeasure>({
  ...catalogEntryShape,
  unEce20Code: nullable(text({ max: 3 })),
  // Con tolerancia: una respuesta anterior a la 0.17.0 no lo trae.
  taxCodes: absentAs(array(parseCountryTaxCode), []),
  ...unitMeasureShape,
});

const taxRecordShape = {
  seeded: absentAs(boolean, false),
  firstActivatedAt: absentAs(nullable(instant), null),
  firstActivatedBy: absentAs(nullable(actor), null),
  verifiedAt: absentAs(nullable(instant), null),
  verifiedBy: absentAs(nullable(actor), null),
} as const;

export const parseTaxAffectationType: Parser<TaxAffectationType> = object<TaxAffectationType>({
  ...catalogEntryShape,
  ...taxRecordShape,
  countryCode,
  officialCode: text({ min: 1, max: 10 }),
});

/** Una tasa de 0 a 100 (sin `null`): la de un tramo. */
const ratePercent: Parser<number> = (input, path) =>
  typeof input === 'number' && Number.isFinite(input) && input >= 0 && input <= 100 ? { ok: true, value: input } : { ok: false, path, expected: 'número de 0 a 100' };

export const parseDetractionRate: Parser<DetractionRate> = object<DetractionRate>({
  ratePercent,
  validFrom: civilDate,
  validTo: nullable(civilDate),
});

export const parseDetractionCode: Parser<DetractionCode> = object<DetractionCode>({
  ...catalogEntryShape,
  ...taxRecordShape,
  countryCode,
  officialCode: text({ min: 1, max: 10 }),
  ratePercent: percent,
  rates: absentAs(array(parseDetractionRate), []),
});

export function serviceCatalogOf<T>(parser: Parser<T>): Parser<ServiceCatalogList<T>> {
  return object<ServiceCatalogList<T>>({ items: array(parser) });
}
