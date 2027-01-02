import { seedDate, type SeedDate } from './seed-dates.ts';
import type { MdmMockStore, PartyBusinessUnitRecord, PartyBusinessUnitSystemRecord } from './store.ts';

/*
 * ASIGNACIONES DE UNIDADES DE NEGOCIO DE EJEMPLO (PROP-MDM-006 §10): FICTICIAS, en las tres empresas del grupo de la semilla (rol
 * `INTERNAL_COMPANY`; D-962, enmienda del 2026-11-06). ORG S.A. opera Depósito (`WMS`; `ERP`/`PROD`) y Contenedores vacíos
 * (`ERP`/`PROD`, `CNS`); ORG TRANSPORTES opera Transportes (`ERP`/`PRD-100`, `TMS`), y UNILOG tiene un Depósito programado y
 * unos Contenedores vacíos ya terminados, para que la pestaña muestre todos sus estados (DA-11). Sin `SAP`: es un sistema de
 * clientes. Los Depósitos de ORG y de UNILOG usan además `SIL` (G-1500): la demostración de SIL enciende la regla de
 * visibilidad de servicios para esos dos Tenants y exige el sistema SIL conciliado por una unidad (`organizacion_arch#ADR-0296` D4);
 * los Contenedores vacíos de ORG no lo usan, para que la regla tenga una unidad fuera del perfil. Todas se pueden crear por los casos de uso BU-03 a BU-05 con el rol vigente hoy, como las repite `seed-demo`.
 *
 * Fechas: lo pasado es fijo (≤ 2026-09-30) y lo programado se cuenta desde hoy (`seed-dates.ts`, G-799).
 */

/** UUID determinista como `mockUuid` del almacén, sin importarlo (el almacén importa esta semilla). */
function seedId(prefix: string, sequence: number): string {
  return `${prefix}-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}

const AUDIT = { createdAt: '2026-09-15T14:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;

interface SystemSpec {
  readonly systemCode: string;
  readonly systemInstanceCode?: string;
  readonly addedOn: SeedDate;
  readonly removedOn?: string;
}

interface AssignmentSpec {
  /** Código de la organización de la semilla. */
  readonly party: string;
  readonly businessUnitCode: string;
  readonly validFrom: SeedDate;
  readonly validTo?: string;
  readonly ended?: { readonly at: string; readonly by: string };
  readonly observations?: string;
  readonly systems: readonly SystemSpec[];
}

const SPECS: readonly AssignmentSpec[] = [
  {
    party: 'ORG',
    businessUnitCode: 'DEPOT',
    validFrom: '2024-03-01',
    systems: [
      { systemCode: 'WMS', addedOn: '2024-03-01' },
      { systemCode: 'ERP', systemInstanceCode: 'PROD', addedOn: '2024-03-01' },
      { systemCode: 'SIL', addedOn: '2024-03-01' },
    ],
  },
  {
    party: 'ORG',
    businessUnitCode: 'EMPTY_CONTAINERS',
    validFrom: '2024-03-01',
    observations: 'Depósito de vacíos del Callao.',
    systems: [
      { systemCode: 'ERP', systemInstanceCode: 'PROD', addedOn: '2024-03-01' },
      { systemCode: 'CNS', addedOn: '2024-03-01' },
    ],
  },
  {
    party: 'ORG-TRANSPORTES',
    businessUnitCode: 'TRANSPORT',
    validFrom: '2024-03-01',
    systems: [
      { systemCode: 'ERP', systemInstanceCode: 'PRD-100', addedOn: '2024-03-01' },
      { systemCode: 'TMS', addedOn: '2024-03-01' },
    ],
  },
  // Programada: empieza siempre después de hoy (G-799).
  {
    party: 'UNILOG',
    businessUnitCode: 'DEPOT',
    validFrom: { startsInMonths: 1 },
    systems: [
      { systemCode: 'WMS', addedOn: { startsInMonths: 1 } },
      { systemCode: 'SIL', addedOn: { startsInMonths: 1 } },
    ],
  },
  // Terminada (BU-05) con el rol aún vigente: la pestaña la muestra como historia; su sistema se quitó el día siguiente al fin.
  {
    party: 'UNILOG',
    businessUnitCode: 'EMPTY_CONTAINERS',
    validFrom: '2024-03-01',
    validTo: '2025-04-30',
    ended: { at: '2025-04-30T22:00:00.000+00:00', by: 'carmen.rios' },
    systems: [{ systemCode: 'CNS', addedOn: '2024-03-01', removedOn: '2025-05-01' }],
  },
];

function systemRecord(spec: SystemSpec, sequence: number): PartyBusinessUnitSystemRecord {
  return {
    id: seedId('f4000000', sequence),
    systemCode: spec.systemCode,
    systemInstanceCode: spec.systemInstanceCode ?? null,
    status: spec.removedOn === undefined ? 'InUse' : 'Removed',
    addedOn: seedDate(spec.addedOn),
    removedOn: spec.removedOn ?? null,
  };
}

function assignmentRecord(spec: AssignmentSpec, ids: { readonly id: string; readonly partyId: string; readonly partyRoleId: string }, systems: PartyBusinessUnitSystemRecord[]): PartyBusinessUnitRecord {
  return {
    ...ids,
    businessUnitCode: spec.businessUnitCode,
    status: spec.ended === undefined ? 'Active' : 'Ended',
    validFrom: seedDate(spec.validFrom),
    validTo: spec.validTo ?? null,
    observations: spec.observations ?? null,
    endedAt: spec.ended?.at ?? null,
    endedBy: spec.ended?.by ?? null,
    systems,
    ...AUDIT,
  };
}

/** Carga las asignaciones de ejemplo. Una organización o un rol que este juego de datos no trae se omite. */
export function seedBusinessUnitAssignments(store: MdmMockStore): void {
  const parties = [...store.parties.values()];
  let systemSequence = 0;
  SPECS.forEach((spec, index) => {
    const party = parties.find((item) => item.code === spec.party);
    const role = party?.roles.find((item) => store.roleTypes.get(item.roleTypeCode)?.allowsBusinessUnits === true);
    if (party === undefined || role === undefined) return;
    const systems = spec.systems.map((system) => {
      systemSequence += 1;
      return systemRecord(system, systemSequence);
    });
    const record = assignmentRecord(spec, { id: seedId('f3000000', index + 1), partyId: party.id, partyRoleId: role.roleId }, systems);
    store.businessUnitAssignments.set(record.id, record);
  });
}
