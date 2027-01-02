import type { ServiceHistoryEntry, ServiceStatus, SyncStatus, UsageKind, UsageStatus } from '@mdm/contracts';
import { seedDate, type SeedDate } from './seed-dates.ts';
import { mockUuid } from './store.ts';
import type { ServiceRecord, ServiceReferenceRecord, ServiceSeedData, ServiceUsageRecord, TaxTreatmentRecord } from './service-store.ts';

/*
 * DATOS DE EJEMPLO DEL MAESTRO DE SERVICIOS (API-MDM-004): ficticios y deterministas. Cubren todos los casos que la
 * pantalla «Servicios» debe pintar: venta, compra y ambos usos; borrador, pendiente de aprobación, activo, fuera de
 * vigencia, bloqueado, descontinuado y descartado; uso bloqueado; tributación con y sin detracción, con un
 * tratamiento vencido; referencias al ERP en cada estado de sincronización, e historial.
 *
 * Quién es quién (regla del segundo usuario, D-056 (3)): `rosa.medina` es la analista de prueba de la suite;
 * `jorge.quispe` y `carmen.rios` son otras personas de MDM. Rosa puede aprobar lo que solicitó otro, pero no lo que
 * ella misma dio de alta o solicitó.
 */

export const SERVICE_ACTORS = { rosa: 'rosa.medina', jorge: 'jorge.quispe', carmen: 'carmen.rios', load: 'carga-inicial' } as const;

/** Ids estables de los servicios que nombran las pruebas. */
export const SERVICE_IDS = {
  distribution: mockUuid('c0000000', 1),
  customsAgency: mockUuid('c0000000', 2),
  storage: mockUuid('c0000000', 3),
  oceanFreight: mockUuid('c0000000', 4),
  maintenance: mockUuid('c0000000', 5),
  stowageDraft: mockUuid('c0000000', 6),
  incompleteDraft: mockUuid('c0000000', 7),
  pendingByOther: mockUuid('c0000000', 8),
  pendingByRosa: mockUuid('c0000000', 9),
  blocked: mockUuid('c0000000', 10),
  discontinued: mockUuid('c0000000', 11),
  discarded: mockUuid('c0000000', 12),
  expired: mockUuid('c0000000', 13),
  future: mockUuid('c0000000', 14),
  cargoHandling: mockUuid('c0000000', 15),
  insurance: mockUuid('c0000000', 16),
  shipAgency: mockUuid('c0000000', 17),
  localTrip: mockUuid('c0000000', 18),
  cubicStorage: mockUuid('c0000000', 19),
  stevedoreHour: mockUuid('c0000000', 20),
  emptyYardMove: mockUuid('c0000000', 21),
  containerRepair: mockUuid('c0000000', 22),
  exportClearance: mockUuid('c0000000', 23),
  billOfLading: mockUuid('c0000000', 24),
  interprovincial: mockUuid('c0000000', 25),
  forkliftRental: mockUuid('c0000000', 26),
} as const;

interface SeedTreatment {
  readonly affectation: string;
  readonly detraction?: string;
  readonly from: SeedDate;
  readonly to?: string;
}

interface SeedUsage {
  readonly kind: UsageKind;
  readonly status?: UsageStatus;
  readonly supplierRole?: string;
  readonly treatments: readonly SeedTreatment[];
}

interface SeedEvent {
  readonly type: string;
  readonly at: string;
  readonly actor: string;
  readonly reason?: string;
  readonly comment?: string;
  readonly usageKind?: UsageKind;
}

interface SeedService {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly invoiceDescription?: string;
  readonly category: string;
  readonly unit: string;
  readonly profile?: string;
  /** «Es servicio integral logístico»; sin él, `false`. */
  readonly integrated?: boolean;
  readonly validFrom?: SeedDate;
  readonly validTo?: string;
  readonly status: ServiceStatus;
  readonly usages: readonly SeedUsage[];
  readonly createdBy: string;
  readonly createdAt: string;
  /** Solicitud pendiente (el servicio sigue en `Draft`). */
  readonly pending?: { readonly by: string; readonly at: string; readonly comment?: string };
  /** Primera activación: quién la solicitó, quién la aprobó y cuándo. */
  readonly activated?: { readonly requestedBy: string; readonly requestedAt: string; readonly approvedBy: string; readonly at: string };
  /** Eventos posteriores a la activación (o al alta, en un borrador), en orden. */
  readonly later?: readonly SeedEvent[];
}

let treatmentSequence = 0;

function treatment({ affectation, detraction, from, to }: SeedTreatment): TaxTreatmentRecord {
  treatmentSequence += 1;
  return {
    id: mockUuid('d0000000', treatmentSequence),
    countryCode: 'PE',
    taxAffectationTypeCode: affectation,
    detractionCode: detraction ?? null,
    validFrom: seedDate(from),
    validTo: to ?? null,
  };
}

function usage(seed: SeedUsage, everActivated: boolean): ServiceUsageRecord {
  return {
    kind: seed.kind,
    status: seed.status ?? 'Open',
    requiredSupplierRoleTypeCode: seed.supplierRole ?? null,
    everActivated,
    taxTreatments: seed.treatments.map(treatment),
    assignments: [],
  };
}

function entry(event: SeedEvent, version: number): ServiceHistoryEntry {
  return {
    eventType: event.type,
    version,
    occurredAt: event.at,
    actor: event.actor,
    reason: event.reason ?? null,
    comment: event.comment ?? null,
    usageKind: event.usageKind ?? null,
    taxTreatmentId: null,
  };
}

/** Bitácora completa: alta, solicitud y activación (si las hubo) y lo posterior. La versión es la del último evento. */
function historyOf(seed: SeedService): ServiceHistoryEntry[] {
  const events: SeedEvent[] = [{ type: 'ServiceDrafted', at: seed.createdAt, actor: seed.createdBy }];
  if (seed.activated !== undefined) {
    events.push({ type: 'ServiceActivationRequested', at: seed.activated.requestedAt, actor: seed.activated.requestedBy });
    events.push({ type: 'ServiceActivated', at: seed.activated.at, actor: seed.activated.approvedBy });
  }
  events.push(...(seed.later ?? []));
  if (seed.pending !== undefined) {
    events.push({ type: 'ServiceActivationRequested', at: seed.pending.at, actor: seed.pending.by, ...(seed.pending.comment === undefined ? {} : { comment: seed.pending.comment }) });
  }
  return events.map((event, index) => entry(event, index + 1));
}

/** Activación y auditoría de cambio del registro, derivadas de la semilla y su bitácora. */
function activationOf({ pending, activated }: SeedService) {
  return {
    activationRequest: pending === undefined ? null : { requestedBy: pending.by, requestedAt: pending.at, comment: pending.comment ?? null },
    firstActivatedAt: activated === undefined ? null : activated.at,
    activatedBy: activated === undefined ? null : activated.approvedBy,
    activationRequestedBy: activated === undefined ? null : activated.requestedBy,
  };
}

/** Auditoría de cambio: el último evento, si hubo alguno después del alta. */
function lastChangeOf(history: readonly ServiceHistoryEntry[]) {
  const last = history.length > 1 ? history.at(-1) : undefined;
  return last === undefined ? { updatedAt: null, updatedBy: null } : { updatedAt: last.occurredAt, updatedBy: last.actor };
}

/** Datos descriptivos: lo opcional de la semilla, como `null`. */
function descriptiveOf(seed: SeedService) {
  return {
    invoiceDescription: seed.invoiceDescription ?? null,
    additionalDataProfileCode: seed.profile ?? null,
    isIntegratedLogisticsService: seed.integrated ?? false,
    validFrom: seed.validFrom === undefined ? null : seedDate(seed.validFrom),
    validTo: seed.validTo ?? null,
  };
}

function service(seed: SeedService): ServiceRecord {
  const history = historyOf(seed);
  const everActivated = seed.activated !== undefined;
  return {
    id: seed.id,
    code: seed.code,
    name: seed.name,
    categoryCode: seed.category,
    unitOfMeasureCode: seed.unit,
    ...descriptiveOf(seed),
    status: seed.status,
    version: history.length,
    usages: seed.usages.map((item) => usage(item, everActivated)),
    ...activationOf(seed),
    ...lastChangeOf(history),
    createdAt: seed.createdAt,
    createdBy: seed.createdBy,
    history,
  };
}

const { rosa, jorge, carmen, load } = SERVICE_ACTORS;
const LOADED = '2024-03-01T14:00:00.000+00:00';
const ACTIVATED = { requestedBy: jorge, requestedAt: '2024-03-04T15:00:00.000+00:00', approvedBy: carmen, at: '2024-03-05T14:30:00.000+00:00' } as const;

const SEEDS: readonly SeedService[] = [
  {
    id: SERVICE_IDS.distribution,
    code: 'DIST-Z5-CNT',
    name: 'Distribución Zona 5 por contenedor',
    invoiceDescription: 'Servicio de distribución Zona 5',
    category: 'TRANSPORT',
    unit: 'CONTAINER',
    profile: 'TRANSPORT',
    validFrom: '2024-03-05',
    status: 'Active',
    usages: [
      { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: '2024-03-05' }] },
      { kind: 'PURCHASE', supplierRole: 'CARRIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: '2024-03-05' }] },
    ],
    createdBy: jorge,
    createdAt: '2024-03-04T14:00:00.000+00:00',
    activated: ACTIVATED,
    later: [{ type: 'ServiceRenamed', at: '2025-02-10T16:00:00.000+00:00', actor: jorge, reason: 'Nombre unificado con el tarifario' }],
  },
  {
    id: SERVICE_IDS.customsAgency,
    code: 'AGEN-ADUANA-IMP',
    name: 'Agenciamiento de aduanas – despacho de importación',
    invoiceDescription: 'Agenciamiento de aduanas',
    category: 'CUSTOMS',
    unit: 'SERVICE',
    profile: 'CUSTOMS',
    // Dato de ejemplo del mock (no de negocio): servicios integrales para ver la casilla, la columna «SIL» y el filtro.
    integrated: true,
    validFrom: '2024-03-01',
    status: 'Active',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2024-03-01' }] }],
    createdBy: load,
    createdAt: LOADED,
    activated: { requestedBy: load, requestedAt: LOADED, approvedBy: carmen, at: '2024-03-01T15:00:00.000+00:00' },
  },
  {
    id: SERVICE_IDS.storage,
    code: 'ALM-DIA',
    name: 'Almacenaje por día',
    invoiceDescription: 'Servicio de almacenaje por día',
    category: 'WAREHOUSING',
    unit: 'DAY',
    profile: 'STORAGE',
    integrated: true,
    validFrom: '2024-03-01',
    status: 'Active',
    usages: [
      {
        kind: 'SALE',
        // Corrección tributaria: el exonerado se venció y desde 2026 rige el gravado (vencer + añadir, §3.5).
        treatments: [
          { affectation: 'PE-20', from: '2024-03-01', to: '2025-12-31' },
          { affectation: 'PE-10', from: '2026-01-01' },
        ],
      },
    ],
    createdBy: load,
    createdAt: LOADED,
    activated: { requestedBy: load, requestedAt: LOADED, approvedBy: carmen, at: '2024-03-01T15:00:00.000+00:00' },
    later: [
      { type: 'ServiceTaxTreatmentEnded', at: '2025-12-15T15:00:00.000+00:00', actor: carmen, usageKind: 'SALE', reason: 'Deja de aplicar la exoneración' },
      { type: 'ServiceTaxTreatmentSet', at: '2025-12-15T15:05:00.000+00:00', actor: carmen, usageKind: 'SALE' },
    ],
  },
  {
    id: SERVICE_IDS.oceanFreight,
    code: 'FLETE-MAR-INT',
    name: 'Flete marítimo internacional',
    invoiceDescription: 'Flete marítimo internacional',
    category: 'TRANSPORT',
    unit: 'CONTAINER',
    profile: 'TRANSPORT',
    integrated: true,
    validFrom: '2024-06-01',
    status: 'Active',
    usages: [
      { kind: 'SALE', treatments: [{ affectation: 'PE-40', from: '2024-06-01' }] },
      // La compra está bloqueada: la venta sigue utilizable (ADR-0267 D2).
      { kind: 'PURCHASE', status: 'Blocked', supplierRole: 'SHIPPING_AGENT', treatments: [{ affectation: 'PE-30', from: '2024-06-01' }] },
    ],
    createdBy: jorge,
    createdAt: '2024-05-20T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2024-05-28T14:00:00.000+00:00', approvedBy: carmen, at: '2024-05-30T14:00:00.000+00:00' },
    later: [{ type: 'ServiceUsageBlocked', at: '2026-09-02T15:00:00.000+00:00', actor: carmen, usageKind: 'PURCHASE', reason: 'Sin proveedor homologado mientras se revisa el contrato' }],
  },
  {
    id: SERVICE_IDS.maintenance,
    code: 'MANT-UNIDADES',
    name: 'Mantenimiento de unidades de transporte',
    invoiceDescription: 'Mantenimiento de unidades de transporte',
    category: 'OTHER',
    unit: 'SERVICE',
    validFrom: '2025-01-01',
    status: 'Active',
    usages: [{ kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-020', from: '2025-01-01' }] }],
    createdBy: jorge,
    createdAt: '2024-12-10T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2024-12-12T14:00:00.000+00:00', approvedBy: carmen, at: '2024-12-13T14:00:00.000+00:00' },
  },
  {
    id: SERVICE_IDS.stowageDraft,
    code: 'ESTIBA-CNT',
    name: 'Estiba y desestiba de contenedor',
    invoiceDescription: 'Estiba de contenedor',
    category: 'PORT_TERMINAL',
    unit: 'CONTAINER',
    validFrom: '2026-11-01',
    status: 'Draft',
    usages: [
      { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-021', from: '2026-11-01' }] },
      { kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-021', from: '2026-11-01' }] },
    ],
    createdBy: rosa,
    createdAt: '2026-10-26T15:00:00.000+00:00',
  },
  {
    id: SERVICE_IDS.incompleteDraft,
    code: 'GATE-IN-VACIO',
    name: 'Gate-in de contenedor vacío',
    invoiceDescription: 'Gate-in de contenedor vacío',
    category: 'PORT_TERMINAL',
    unit: 'CONTAINER',
    status: 'Draft',
    // Sin «Vigencia desde» y la compra sin tributación: solicitar la activación responde qué falta (§6.2).
    usages: [
      { kind: 'SALE', treatments: [{ affectation: 'PE-10', from: '2026-10-01' }] },
      { kind: 'PURCHASE', supplierRole: 'CARRIER', treatments: [] },
    ],
    createdBy: jorge,
    createdAt: '2026-10-22T15:00:00.000+00:00',
  },
  {
    id: SERVICE_IDS.pendingByOther,
    code: 'VB-DOCUMENTOS',
    name: 'Visto bueno de documentos de embarque',
    invoiceDescription: 'Visto bueno documentario',
    category: 'DOCUMENTATION',
    unit: 'SERVICE',
    validFrom: '2026-11-01',
    status: 'Draft',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2026-11-01' }] }],
    createdBy: jorge,
    createdAt: '2026-10-24T14:00:00.000+00:00',
    pending: { by: jorge, at: '2026-10-25T15:30:00.000+00:00', comment: 'Alta para la tarifa de exportación de noviembre' },
  },
  {
    id: SERVICE_IDS.pendingByRosa,
    code: 'PRECINTO-SEG',
    name: 'Colocación de precinto de seguridad',
    invoiceDescription: 'Precinto de seguridad',
    category: 'PORT_TERMINAL',
    unit: 'CONTAINER',
    validFrom: '2026-11-01',
    status: 'Draft',
    usages: [
      { kind: 'SALE', treatments: [{ affectation: 'PE-10', from: '2026-11-01' }] },
      { kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', from: '2026-11-01' }] },
    ],
    createdBy: rosa,
    createdAt: '2026-10-23T14:00:00.000+00:00',
    pending: { by: rosa, at: '2026-10-26T16:00:00.000+00:00', comment: 'Lo pidió Operaciones para el cliente nuevo de Paita' },
  },
  {
    id: SERVICE_IDS.blocked,
    code: 'INSP-NO-INTRUSIVA',
    name: 'Inspección no intrusiva',
    invoiceDescription: 'Inspección no intrusiva de contenedor',
    category: 'CUSTOMS',
    unit: 'CONTAINER',
    profile: 'CUSTOMS',
    validFrom: '2025-04-01',
    status: 'Blocked',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-037', from: '2025-04-01' }] }],
    createdBy: jorge,
    createdAt: '2025-03-20T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2025-03-25T14:00:00.000+00:00', approvedBy: carmen, at: '2025-03-26T14:00:00.000+00:00' },
    later: [{ type: 'ServiceBlocked', at: '2026-10-15T14:00:00.000+00:00', actor: carmen, reason: 'En revisión tributaria: confirmar la detracción con Contabilidad' }],
  },
  {
    id: SERVICE_IDS.discontinued,
    code: 'TX-MANIFIESTO',
    name: 'Transmisión de manifiesto (legado)',
    invoiceDescription: 'Transmisión de manifiesto de carga',
    category: 'DOCUMENTATION',
    unit: 'SERVICE',
    validFrom: '2024-03-01',
    validTo: '2026-06-30',
    status: 'Discontinued',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', from: '2024-03-01', to: '2026-06-30' }] }],
    createdBy: load,
    createdAt: LOADED,
    activated: { requestedBy: load, requestedAt: LOADED, approvedBy: carmen, at: '2024-03-01T15:00:00.000+00:00' },
    later: [{ type: 'ServiceDiscontinued', at: '2026-06-30T20:00:00.000+00:00', actor: carmen, reason: 'Lo reemplaza la transmisión electrónica incluida en el despacho' }],
  },
  {
    id: SERVICE_IDS.discarded,
    code: 'PRUEBA-ALTA',
    name: 'Servicio de prueba del alta',
    invoiceDescription: 'Servicio de prueba de alta',
    category: 'OTHER',
    unit: 'SERVICE',
    status: 'Discarded',
    usages: [{ kind: 'SALE', treatments: [] }],
    createdBy: rosa,
    createdAt: '2026-10-20T14:00:00.000+00:00',
    later: [{ type: 'ServiceDiscarded', at: '2026-10-20T14:10:00.000+00:00', actor: rosa, reason: 'Alta duplicada por error' }],
  },
  {
    id: SERVICE_IDS.expired,
    code: 'TARIFA-PORT-2025',
    name: 'Uso de muelle – tarifa 2025',
    invoiceDescription: 'Tarifa portuaria 2025',
    category: 'PORT_TERMINAL',
    unit: 'TONNE',
    validFrom: '2025-01-01',
    validTo: '2025-12-31',
    status: 'Active',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', from: '2025-01-01' }] }],
    createdBy: jorge,
    createdAt: '2024-12-01T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2024-12-02T14:00:00.000+00:00', approvedBy: carmen, at: '2024-12-03T14:00:00.000+00:00' },
  },
  {
    id: SERVICE_IDS.future,
    code: 'DIST-Z6-CNT',
    name: 'Distribución Zona 6 por contenedor',
    invoiceDescription: 'Servicio de distribución Zona 6',
    category: 'TRANSPORT',
    unit: 'CONTAINER',
    profile: 'TRANSPORT',
    validFrom: { startsInMonths: 1 },
    status: 'Active',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: { startsInMonths: 1 } }] }],
    createdBy: jorge,
    createdAt: '2026-10-01T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2026-10-02T14:00:00.000+00:00', approvedBy: carmen, at: '2026-10-03T14:00:00.000+00:00' },
  },
  {
    id: SERVICE_IDS.cargoHandling,
    code: 'MOV-CARGA-ALM',
    name: 'Movimiento de carga en almacén',
    invoiceDescription: 'Movimiento de carga en almacén',
    category: 'WAREHOUSING',
    unit: 'TONNE',
    profile: 'STORAGE',
    validFrom: '2025-07-01',
    status: 'Active',
    usages: [
      { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-021', from: '2025-07-01' }] },
      { kind: 'PURCHASE', supplierRole: 'WAREHOUSE_KEEPER', treatments: [{ affectation: 'PE-10', detraction: 'PE-021', from: '2025-07-01' }] },
    ],
    createdBy: jorge,
    createdAt: '2025-06-15T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2025-06-20T14:00:00.000+00:00', approvedBy: carmen, at: '2025-06-21T14:00:00.000+00:00' },
  },
  {
    id: SERVICE_IDS.insurance,
    code: 'SEGURO-CARGA',
    name: 'Seguro de carga',
    invoiceDescription: 'Seguro de carga',
    // La categoría se desactivó después de activar el servicio: el servicio sigue, la categoría ya no se ofrece.
    category: 'INSURANCE',
    unit: 'SERVICE',
    validFrom: '2024-09-01',
    status: 'Active',
    usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-30', from: '2024-09-01' }] }],
    createdBy: jorge,
    createdAt: '2024-08-20T14:00:00.000+00:00',
    activated: { requestedBy: jorge, requestedAt: '2024-08-25T14:00:00.000+00:00', approvedBy: carmen, at: '2024-08-26T14:00:00.000+00:00' },
  },
  ...groupingSeeds(),
];

/** Activación de ejemplo: la solicita Jorge un día y la aprueba Carmen al siguiente. */
function activatedOn(requested: string, approved: string) {
  return { requestedBy: jorge, requestedAt: `${requested}T15:00:00.000+00:00`, approvedBy: carmen, at: `${approved}T14:30:00.000+00:00` };
}

/**
 * Servicios de venta y compra con datos completos para agrupar y buscar por todas las dimensiones de la pantalla «Servicios»:
 * cada categoría activa (también Agenciamiento), cada unidad de medida activa (también viaje, metro cúbico y hora), cada perfil
 * de datos adicionales activo y servicios sin perfil (Terminal está desactivado y la API no lo admite en un alta), integrales
 * y no integrales, solo venta, solo compra y ambos usos, y los tipos de rol de proveedor de compra. Sus asociaciones con
 * empresa, unidad y sede están en `service-assignment-seed.ts`.
 */
function groupingSeeds(): SeedService[] {
  return [
    {
      id: SERVICE_IDS.shipAgency,
      code: 'AGEN-MARITIMO',
      name: 'Agenciamiento marítimo de nave',
      invoiceDescription: 'Agenciamiento marítimo de nave',
      category: 'AGENCY',
      unit: 'SERVICE',
      integrated: true,
      validFrom: '2024-04-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2024-04-01' }] },
        { kind: 'PURCHASE', supplierRole: 'SHIPPING_AGENT', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2024-04-01' }] },
      ],
      createdBy: jorge,
      createdAt: '2024-03-20T14:00:00.000+00:00',
      activated: activatedOn('2024-03-25', '2024-03-26'),
    },
    {
      id: SERVICE_IDS.localTrip,
      code: 'TRANS-LOCAL-VIAJE',
      name: 'Transporte local de carga por viaje',
      invoiceDescription: 'Transporte local de carga',
      category: 'TRANSPORT',
      unit: 'TRIP',
      profile: 'TRANSPORT',
      integrated: true,
      validFrom: '2024-05-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: '2024-05-01' }] },
        { kind: 'PURCHASE', supplierRole: 'CARRIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: '2024-05-01' }] },
      ],
      createdBy: jorge,
      createdAt: '2024-04-22T14:00:00.000+00:00',
      activated: activatedOn('2024-04-25', '2024-04-26'),
    },
    {
      id: SERVICE_IDS.cubicStorage,
      code: 'ALM-M3',
      name: 'Almacenaje por metro cúbico',
      invoiceDescription: 'Almacenaje por metro cúbico',
      category: 'WAREHOUSING',
      unit: 'CUBIC_METER',
      profile: 'STORAGE',
      validFrom: '2024-07-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-037', from: '2024-07-01' }] },
        { kind: 'PURCHASE', supplierRole: 'WAREHOUSE_KEEPER', treatments: [{ affectation: 'PE-10', detraction: 'PE-037', from: '2024-07-01' }] },
      ],
      createdBy: carmen,
      createdAt: '2024-06-18T14:00:00.000+00:00',
      activated: activatedOn('2024-06-24', '2024-06-25'),
    },
    {
      id: SERVICE_IDS.stevedoreHour,
      code: 'CUADRILLA-HORA',
      name: 'Cuadrilla de estiba por hora',
      invoiceDescription: 'Servicio de cuadrilla de estiba',
      category: 'PORT_TERMINAL',
      unit: 'HOUR',
      
      validFrom: '2025-02-01',
      status: 'Active',
      // Solo compra: la cuadrilla la provee un tercero (intermediación laboral, detracción 012).
      usages: [{ kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-012', from: '2025-02-01' }] }],
      createdBy: jorge,
      createdAt: '2025-01-15T14:00:00.000+00:00',
      activated: activatedOn('2025-01-20', '2025-01-21'),
    },
    {
      id: SERVICE_IDS.emptyYardMove,
      code: 'MOV-PATIO-VACIO',
      name: 'Movimiento de contenedor vacío en patio',
      invoiceDescription: 'Movimiento de contenedor vacío',
      category: 'PORT_TERMINAL',
      unit: 'CONTAINER',
      profile: 'STORAGE',
      validFrom: '2024-03-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-021', from: '2024-03-01' }] },
        { kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-021', from: '2024-03-01' }] },
      ],
      createdBy: load,
      createdAt: LOADED,
      activated: { requestedBy: load, requestedAt: LOADED, approvedBy: carmen, at: '2024-03-01T15:10:00.000+00:00' },
    },
    {
      id: SERVICE_IDS.containerRepair,
      code: 'REPARACION-CNT',
      name: 'Reparación de contenedor',
      invoiceDescription: 'Reparación de contenedor',
      category: 'OTHER',
      unit: 'CONTAINER',
      validFrom: '2024-06-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-020', from: '2024-06-01' }] },
        { kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-020', from: '2024-06-01' }] },
      ],
      createdBy: carmen,
      createdAt: '2024-05-20T14:00:00.000+00:00',
      activated: activatedOn('2024-05-27', '2024-05-28'),
    },
    {
      id: SERVICE_IDS.exportClearance,
      code: 'AGEN-ADUANA-EXP',
      name: 'Agenciamiento de aduanas – despacho de exportación',
      invoiceDescription: 'Agenciamiento de aduanas de exportación',
      category: 'CUSTOMS',
      unit: 'SERVICE',
      profile: 'CUSTOMS',
      integrated: true,
      validFrom: '2024-03-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2024-03-01' }] },
        { kind: 'PURCHASE', supplierRole: 'CUSTOMS_BROKER', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2024-03-01' }] },
      ],
      createdBy: load,
      createdAt: LOADED,
      activated: { requestedBy: load, requestedAt: LOADED, approvedBy: carmen, at: '2024-03-01T15:20:00.000+00:00' },
    },
    {
      id: SERVICE_IDS.billOfLading,
      code: 'EMISION-BL',
      name: 'Emisión de conocimiento de embarque (BL)',
      invoiceDescription: 'Emisión de conocimiento de embarque',
      category: 'DOCUMENTATION',
      unit: 'SERVICE',
      validFrom: '2024-03-01',
      status: 'Active',
      usages: [{ kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-022', from: '2024-03-01' }] }],
      createdBy: load,
      createdAt: LOADED,
      activated: { requestedBy: load, requestedAt: LOADED, approvedBy: carmen, at: '2024-03-01T15:30:00.000+00:00' },
    },
    {
      id: SERVICE_IDS.interprovincial,
      code: 'TRANS-INTERPROV',
      name: 'Transporte interprovincial de carga por tonelada',
      invoiceDescription: 'Transporte interprovincial de carga',
      category: 'TRANSPORT',
      unit: 'TONNE',
      profile: 'TRANSPORT',
      validFrom: '2025-03-01',
      status: 'Active',
      usages: [
        { kind: 'SALE', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: '2025-03-01' }] },
        { kind: 'PURCHASE', supplierRole: 'CARRIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-027', from: '2025-03-01' }] },
      ],
      createdBy: jorge,
      createdAt: '2025-02-17T14:00:00.000+00:00',
      activated: activatedOn('2025-02-24', '2025-02-25'),
    },
    {
      id: SERVICE_IDS.forkliftRental,
      code: 'ALQ-MONTACARGA',
      name: 'Alquiler de montacargas por hora',
      invoiceDescription: 'Alquiler de montacargas',
      category: 'OTHER',
      unit: 'HOUR',
      validFrom: '2026-12-01',
      // Borrador solo de compra con la solicitud pendiente de otra persona: Rosa puede aprobarla.
      status: 'Draft',
      usages: [{ kind: 'PURCHASE', supplierRole: 'SUPPLIER', treatments: [{ affectation: 'PE-10', detraction: 'PE-019', from: '2026-12-01' }] }],
      createdBy: jorge,
      createdAt: '2026-09-28T14:00:00.000+00:00',
      pending: { by: jorge, at: '2026-09-29T15:00:00.000+00:00', comment: 'Para la temporada alta del depósito.' },
    },
  ];
}

interface SeedReference {
  readonly serviceId: string;
  readonly objectType: string;
  readonly key: string;
  readonly status: SyncStatus;
  /** Sistema del catálogo; sin él, el ERP en producción. */
  readonly system?: 'ERP' | 'SIL';
}

const REFERENCES: readonly SeedReference[] = [
  { serviceId: SERVICE_IDS.distribution, objectType: 'SALES_SERVICE', key: '000000000000400120', status: 'Linked' },
  { serviceId: SERVICE_IDS.distribution, objectType: 'PURCHASE_SERVICE', key: '000000000000500120', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.customsAgency, objectType: 'SALES_SERVICE', key: '000000000000400015', status: 'Linked' },
  { serviceId: SERVICE_IDS.storage, objectType: 'SALES_SERVICE', key: '000000000000400031', status: 'SyncFailed' },
  { serviceId: SERVICE_IDS.discontinued, objectType: 'SALES_SERVICE', key: '000000000000400002', status: 'Unlinked' },
  // Complemento: ningún servicio queda con la pestaña vacía. Los borradores esperan su activación (`PendingSync`), el
  // bloqueado falló al sincronizar y el descartado quedó desvinculado. Los activos suman su clave en el SIL, un
  // sistema interno de la suite (propuesta G-972), con un tipo `SERVICE` que el catálogo sí reconoce.
  { serviceId: SERVICE_IDS.oceanFreight, objectType: 'SALES_SERVICE', key: '000000000000400140', status: 'Linked' },
  { serviceId: SERVICE_IDS.maintenance, objectType: 'SERVICE', key: 'SRV-0005', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.stowageDraft, objectType: 'SALES_SERVICE', key: '000000000000400151', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.incompleteDraft, objectType: 'SALES_SERVICE', key: '000000000000400152', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.pendingByOther, objectType: 'SALES_SERVICE', key: '000000000000400153', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.pendingByRosa, objectType: 'SALES_SERVICE', key: '000000000000400154', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.blocked, objectType: 'SALES_SERVICE', key: '000000000000400160', status: 'SyncFailed' },
  { serviceId: SERVICE_IDS.discarded, objectType: 'SALES_SERVICE', key: '000000000000400170', status: 'Unlinked' },
  { serviceId: SERVICE_IDS.expired, objectType: 'SALES_SERVICE', key: '000000000000400180', status: 'Linked' },
  { serviceId: SERVICE_IDS.future, objectType: 'SALES_SERVICE', key: '000000000000400190', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.cargoHandling, objectType: 'SALES_SERVICE', key: '000000000000400200', status: 'Linked' },
  { serviceId: SERVICE_IDS.insurance, objectType: 'SALES_SERVICE', key: '000000000000400210', status: 'Linked' },
  { serviceId: SERVICE_IDS.distribution, objectType: 'SERVICE', key: 'SRV-0001', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.customsAgency, objectType: 'SERVICE', key: 'SRV-0002', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.storage, objectType: 'SERVICE', key: 'SRV-0003', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.oceanFreight, objectType: 'SERVICE', key: 'SRV-0004', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.cargoHandling, objectType: 'SERVICE', key: 'SRV-0015', status: 'Linked', system: 'SIL' },
  // Servicios para agrupar y buscar: venta y compra en el ERP y, los integrales, su clave en el SIL.
  { serviceId: SERVICE_IDS.shipAgency, objectType: 'SALES_SERVICE', key: '000000000000400220', status: 'Linked' },
  { serviceId: SERVICE_IDS.shipAgency, objectType: 'PURCHASE_SERVICE', key: '000000000000500220', status: 'Linked' },
  { serviceId: SERVICE_IDS.shipAgency, objectType: 'SERVICE', key: 'SRV-0017', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.localTrip, objectType: 'SALES_SERVICE', key: '000000000000400230', status: 'Linked' },
  { serviceId: SERVICE_IDS.localTrip, objectType: 'PURCHASE_SERVICE', key: '000000000000500230', status: 'Linked' },
  { serviceId: SERVICE_IDS.localTrip, objectType: 'SERVICE', key: 'SRV-0018', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.cubicStorage, objectType: 'SALES_SERVICE', key: '000000000000400240', status: 'Linked' },
  { serviceId: SERVICE_IDS.cubicStorage, objectType: 'PURCHASE_SERVICE', key: '000000000000500240', status: 'PendingSync' },
  { serviceId: SERVICE_IDS.stevedoreHour, objectType: 'PURCHASE_SERVICE', key: '000000000000500250', status: 'Linked' },
  { serviceId: SERVICE_IDS.emptyYardMove, objectType: 'SALES_SERVICE', key: '000000000000400260', status: 'Linked' },
  { serviceId: SERVICE_IDS.emptyYardMove, objectType: 'PURCHASE_SERVICE', key: '000000000000500260', status: 'Linked' },
  { serviceId: SERVICE_IDS.containerRepair, objectType: 'SALES_SERVICE', key: '000000000000400270', status: 'Linked' },
  { serviceId: SERVICE_IDS.containerRepair, objectType: 'PURCHASE_SERVICE', key: '000000000000500270', status: 'SyncFailed' },
  { serviceId: SERVICE_IDS.exportClearance, objectType: 'SALES_SERVICE', key: '000000000000400280', status: 'Linked' },
  { serviceId: SERVICE_IDS.exportClearance, objectType: 'PURCHASE_SERVICE', key: '000000000000500280', status: 'Linked' },
  { serviceId: SERVICE_IDS.exportClearance, objectType: 'SERVICE', key: 'SRV-0023', status: 'Linked', system: 'SIL' },
  { serviceId: SERVICE_IDS.billOfLading, objectType: 'SALES_SERVICE', key: '000000000000400290', status: 'Linked' },
  { serviceId: SERVICE_IDS.interprovincial, objectType: 'SALES_SERVICE', key: '000000000000400300', status: 'Linked' },
  { serviceId: SERVICE_IDS.interprovincial, objectType: 'PURCHASE_SERVICE', key: '000000000000500300', status: 'Linked' },
  { serviceId: SERVICE_IDS.forkliftRental, objectType: 'PURCHASE_SERVICE', key: '000000000000500310', status: 'PendingSync' },
];

/** Alta de la clave: la carga inicial, o el alta del servicio si es posterior (la clave no puede preceder al servicio). */
function referenceCreatedAt(serviceId: string): string {
  const created = SEEDS.find((item) => item.id === serviceId)?.createdAt ?? LOADED;
  return created > REFERENCE_LOADED_AT ? created : REFERENCE_LOADED_AT;
}

const REFERENCE_LOADED_AT = '2024-03-06T14:00:00.000+00:00';
const UNLINKED_AT = '2026-07-01T14:00:00.000+00:00';

function reference(seed: SeedReference, index: number): ServiceReferenceRecord {
  const createdAt = referenceCreatedAt(seed.serviceId);
  const unlinkedAt = createdAt > UNLINKED_AT ? createdAt : UNLINKED_AT;
  return {
    id: mockUuid('e0000000', index + 1),
    serviceId: seed.serviceId,
    systemCode: seed.system ?? 'ERP',
    systemInstance: 'PROD',
    externalObjectType: seed.objectType,
    externalKey: seed.key,
    syncStatus: seed.status,
    lastSyncedVersion: seed.status === 'Linked' ? 1 : null,
    version: seed.status === 'Unlinked' ? 2 : 1,
    createdAt,
    createdBy: seed.system === 'SIL' ? 'integracion.sil' : 'integracion.erp',
    updatedAt: seed.status === 'Unlinked' ? unlinkedAt : null,
    updatedBy: seed.status === 'Unlinked' ? (seed.system === 'SIL' ? 'integracion.sil' : 'integracion.erp') : null,
  };
}

/** Datos nuevos en cada llamada: cada almacén muta los suyos. */
export function createServiceSeed(): ServiceSeedData {
  treatmentSequence = 0;
  return { services: SEEDS.map(service), references: REFERENCES.map(reference) };
}
