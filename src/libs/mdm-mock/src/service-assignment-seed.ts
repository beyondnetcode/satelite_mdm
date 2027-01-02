import type { UsageKind } from '@mdm/contracts';
import { seedDate, type SeedDate } from './seed-dates.ts';
import { SERVICE_IDS } from './service-seed.ts';
import type { ServiceUsageAssignmentRecord } from './service-store.ts';
import type { MdmMockStore } from './store.ts';

/*
 * ASOCIACIONES DE EJEMPLO de los usos con empresa y unidad (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1): FICTICIAS, sobre las
 * asignaciones de unidad de la semilla (`business-unit-seed.ts`). Cubren los estados que pinta la web: vigentes en venta y en
 * compra, una programada en la unidad programada de UNILOG y una terminada. Carga inicial: no dejan evento en la bitácora ni
 * suben la versión del servicio. Fechas: lo pasado es fijo (≤ 2026-09-30) y lo programado se cuenta desde
 * hoy (`seed-dates.ts`, G-799).
 */

/** UUID determinista como `mockUuid` del almacén, sin importarlo (el almacén importa esta semilla). */
function seedId(sequence: number): string {
  return `f6000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}

const AUDIT = { createdAt: '2026-09-20T14:00:00.000+00:00', createdBy: 'carga-inicial' } as const;

interface AssignmentSpec {
  readonly serviceId: string;
  readonly usageKind: UsageKind;
  /** Código de la organización de la semilla. */
  readonly party: string;
  readonly businessUnitCode: string;
  readonly validFrom: SeedDate;
  readonly validTo?: string;
  /** Códigos de sede de esa empresa. Sin ellas, la asociación no sale al filtrar por sede. */
  readonly sites?: readonly string[];
  readonly ended?: { readonly at: string; readonly by: string; readonly reason: string };
}

const SPECS: readonly AssignmentSpec[] = [
  { serviceId: SERVICE_IDS.distribution, usageKind: 'SALE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2024-03-05' },
  { serviceId: SERVICE_IDS.distribution, usageKind: 'PURCHASE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2024-03-05' },
  { serviceId: SERVICE_IDS.storage, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2024-03-01', sites: ['CALLAO'] },
  // Programada: empieza a la vez que la unidad DEPOT de UNILOG.
  { serviceId: SERVICE_IDS.storage, usageKind: 'SALE', party: 'UNILOG', businessUnitCode: 'DEPOT', validFrom: { startsInMonths: 1 } },
  { serviceId: SERVICE_IDS.cargoHandling, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2025-07-01' },
  { serviceId: SERVICE_IDS.cargoHandling, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2025-07-01' },
  { serviceId: SERVICE_IDS.maintenance, usageKind: 'PURCHASE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2025-01-01' },
  // Terminada: la agencia de aduanas dejó de ofrecerse desde Contenedores vacíos.
  {
    serviceId: SERVICE_IDS.customsAgency,
    usageKind: 'SALE',
    party: 'ORG',
    businessUnitCode: 'EMPTY_CONTAINERS',
    validFrom: '2024-03-01',
    validTo: '2025-12-31',
    ended: { at: '2025-12-31T22:00:00.000+00:00', by: 'carmen.rios', reason: 'La unidad ya no ofrece este servicio.' },
  },
  ...groupingSpecs(),
];

/**
 * Asociaciones de los servicios para agrupar y buscar: cada empresa del grupo con cada una de sus unidades, en venta y en compra,
 * con una, varias o ninguna sede, y en cada estado (vigente, programada, vencida, terminada y una vencida reemplazada por otra).
 */
function groupingSpecs(): AssignmentSpec[] {
  const { shipAgency, localTrip, cubicStorage, stevedoreHour, emptyYardMove, containerRepair, exportClearance, billOfLading, interprovincial } = SERVICE_IDS;
  return [
    // ORG · Contenedores vacíos (Callao).
    { serviceId: shipAgency, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-04-01', sites: ['CALLAO'] },
    { serviceId: shipAgency, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-04-01', sites: ['CALLAO'] },
    { serviceId: emptyYardMove, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-03-01', sites: ['CALLAO'] },
    { serviceId: emptyYardMove, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-03-01', sites: ['CALLAO'] },
    { serviceId: containerRepair, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-06-01', sites: ['CALLAO'] },
    { serviceId: containerRepair, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-06-01', sites: ['CALLAO', 'PIURA'] },
    { serviceId: stevedoreHour, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2025-02-01', sites: ['CALLAO'] },
    // Programada en una unidad vigente: el BL se emitirá desde Contenedores vacíos dentro de un año.
    { serviceId: billOfLading, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: { startsInMonths: 12 }, sites: ['CALLAO'] },
    // ORG · Depósito (Callao y Piura).
    { serviceId: cubicStorage, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2024-07-01', sites: ['CALLAO', 'PIURA'] },
    { serviceId: cubicStorage, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2024-07-01', sites: ['PIURA'] },
    { serviceId: stevedoreHour, usageKind: 'PURCHASE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2025-02-01', sites: ['CALLAO'] },
    { serviceId: exportClearance, usageKind: 'SALE', party: 'ORG', businessUnitCode: 'DEPOT', validFrom: '2024-03-01', sites: ['CALLAO', 'PIURA'] },
    {
      serviceId: exportClearance,
      usageKind: 'PURCHASE',
      party: 'ORG',
      businessUnitCode: 'DEPOT',
      validFrom: '2024-03-01',
      validTo: '2025-12-31',
      sites: ['CALLAO'],
      ended: { at: '2025-12-31T21:00:00.000+00:00', by: 'responsable.mdm', reason: 'El despacho de exportación ya no se subcontrata.' },
    },
    // ORG TRANSPORTES · Transportes (Lima y Ventanilla; una sin sede).
    { serviceId: localTrip, usageKind: 'SALE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2024-05-01', sites: ['LIMA', 'VENTANILLA'] },
    { serviceId: localTrip, usageKind: 'PURCHASE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2024-05-01', sites: ['VENTANILLA'] },
    { serviceId: billOfLading, usageKind: 'SALE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2024-03-01' },
    { serviceId: interprovincial, usageKind: 'SALE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2025-03-01', sites: ['LIMA'] },
    // Vencida (sin terminar) y reemplazada al día siguiente por otra vigente: el historial de la compra.
    { serviceId: interprovincial, usageKind: 'PURCHASE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2025-03-01', validTo: '2026-06-30', sites: ['LIMA'] },
    { serviceId: interprovincial, usageKind: 'PURCHASE', party: 'ORG-TRANSPORTES', businessUnitCode: 'TRANSPORT', validFrom: '2026-07-01', sites: ['VENTANILLA'] },
    // UNILOG: programada en su Depósito y vencida con sus Contenedores vacíos (hasta 2025-04-30).
    { serviceId: cubicStorage, usageKind: 'SALE', party: 'UNILOG', businessUnitCode: 'DEPOT', validFrom: { startsInMonths: 1 }, sites: ['CALLAO'] },
    { serviceId: emptyYardMove, usageKind: 'SALE', party: 'UNILOG', businessUnitCode: 'EMPTY_CONTAINERS', validFrom: '2024-03-01', validTo: '2025-04-30', sites: ['CALLAO'] },
  ];
}

function recordOf(spec: AssignmentSpec, id: string, partyId: string, establishmentIds: readonly string[]): ServiceUsageAssignmentRecord {
  const { ended } = spec;
  return {
    id,
    partyId,
    businessUnitCode: spec.businessUnitCode,
    establishmentIds,
    validFrom: seedDate(spec.validFrom),
    validTo: spec.validTo ?? null,
    ...(ended === undefined
      ? { status: 'Active' as const, endedAt: null, endedBy: null, endReason: null }
      : { status: 'Ended' as const, endedAt: ended.at, endedBy: ended.by, endReason: ended.reason }),
    ...AUDIT,
  };
}

/** Carga las asociaciones de ejemplo. Un servicio, un uso o una organización que este juego de datos no trae se omite. */
export function seedServiceAssignments(store: MdmMockStore): void {
  const parties = [...store.parties.values()];
  SPECS.forEach((spec, index) => {
    const party = parties.find((item) => item.code === spec.party);
    const usage = store.services.get(spec.serviceId)?.usages.find((item) => item.kind === spec.usageKind);
    if (party !== undefined && usage !== undefined) {
      const establishmentIds = (spec.sites ?? []).flatMap((code) => {
        const site = party.establishments.find((item) => item.code === code && item.isActive && !item.isClosed);
        return site === undefined ? [] : [site.id];
      });
      usage.assignments.push(recordOf(spec, seedId(index + 1), party.id, establishmentIds));
    }
  });
}
