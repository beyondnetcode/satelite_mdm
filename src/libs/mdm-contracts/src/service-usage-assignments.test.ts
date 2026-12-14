import { describe, expect, it } from 'vitest';
import { parseOrNull } from './parse.ts';
import { parseProblemDetails } from './problem.ts';
import { parseServiceUsageAssignment, parseServiceUsageAssignmentListOf, parseServiceUsageAssignmentPage } from './service-usage-assignments.ts';

/** Frontera de S-25 a S-28 (API-MDM-004 0.12.0): la forma y lo que no cuadra no se pinta a medias. */

const SERVICE = '4e2b8d10-7a3c-4f61-b9d2-0c5e1f7a9b34';
const ITEM = {
  id: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
  serviceId: SERVICE,
  serviceVersion: 9,
  usageKind: 'SALE',
  partyId: '1b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
  partyCode: 'UNILOG',
  businessUnitCode: 'DEPOT',
  establishments: [],
  status: 'Active',
  displayStatus: 'Current',
  validFrom: '2026-12-01',
  validTo: null,
  asOf: '2026-12-15',
  isCurrent: true,
  isEffective: true,
  endedAt: null,
  endedBy: null,
  endReason: null,
  createdAt: '2026-11-06T15:04:05.123+00:00',
  createdBy: 'responsable.servicios',
} as const;

describe('asociación del uso (S-25)', () => {
  it('acepta el ejemplo del contrato', () => {
    expect(parseOrNull(parseServiceUsageAssignment, ITEM)).toEqual(ITEM);
  });

  it('rechaza lo incoherente: terminada sin quién ni hasta, efectiva sin vigente, vigente sin displayStatus Current', () => {
    expect(parseOrNull(parseServiceUsageAssignment, { ...ITEM, status: 'Ended', displayStatus: 'Ended', isCurrent: false, isEffective: false })).toBeNull();
    expect(parseOrNull(parseServiceUsageAssignment, { ...ITEM, isCurrent: false })).toBeNull();
    expect(parseOrNull(parseServiceUsageAssignment, { ...ITEM, displayStatus: 'Scheduled' })).toBeNull();
    expect(
      parseOrNull(parseServiceUsageAssignment, { ...ITEM, status: 'Ended', displayStatus: 'Ended', isCurrent: false, isEffective: false, validTo: '2026-12-31', endedAt: '2026-12-31T15:00:00.000+00:00', endedBy: 'x' }),
    ).not.toBeNull();
  });

  it('sin «establishments», como lo emite hoy mdm-api (G-1256), se lee con las sedes en null', () => {
    const fromApi: Record<string, unknown> = { ...ITEM };
    delete fromApi.establishments;
    expect(parseOrNull(parseServiceUsageAssignment, fromApi)).toEqual({ ...ITEM, establishments: null });
    expect(parseOrNull(parseServiceUsageAssignment, { ...ITEM, establishments: [{ id: 'no-es-guid', code: 'X', name: 'X' }] })).toBeNull();
  });

  it('la lista es del servicio y el uso de la ruta', () => {
    expect(parseOrNull(parseServiceUsageAssignmentListOf(SERVICE, 'SALE'), { items: [ITEM] })).not.toBeNull();
    expect(parseOrNull(parseServiceUsageAssignmentListOf(SERVICE, 'PURCHASE'), { items: [ITEM] })).toBeNull();
  });
});

describe('consulta transversal (S-28)', () => {
  it('página por cursor con el código y el estado del servicio', () => {
    expect(parseOrNull(parseServiceUsageAssignmentPage, { items: [{ ...ITEM, serviceCode: 'ALM-DIA', serviceStatus: 'Active' }], nextCursor: null, hasMore: false })).not.toBeNull();
    expect(parseOrNull(parseServiceUsageAssignmentPage, { items: [ITEM], nextCursor: null, hasMore: false })).toBeNull();
  });
});

describe('Problem Details de la asociación', () => {
  it('422 y 409 con su estado; el par cambiado se descarta', () => {
    expect(parseProblemDetails({ type: '/problems/service-usage-assignment-business-unit-not-assigned', status: 422, title: 'x', code: 'service.usage_assignment.business_unit_not_assigned' })).toMatchObject({ status: 422 });
    expect(parseProblemDetails({ status: 409, title: 'x', code: 'service.usage_assignment.overlap' })).toMatchObject({ status: 409 });
    expect(parseProblemDetails({ status: 409, title: 'x', code: 'service.usage_assignment.party_unknown' })).toBeNull();
  });
});
