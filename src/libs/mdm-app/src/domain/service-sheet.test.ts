import type { ServiceSummary, ServiceUsageAssignmentSearchItem } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { buildServiceSheet, parseServiceSearch } from './service-search.ts';

/**
 * Vista «Todos» de Servicios (sábana): la asociación del uso que llega sin sedes, como la emite hoy `mdm-api` (G-1256:
 * la asociación es empresa y unidad, sin establecimiento), no se acota por sede.
 */

const CALLAO = '0f1e2d3c-4b5a-4968-8776-655443322110';
const PIURA = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const COMPANY = '7d4cf1f7-fead-4a08-b015-33e871e80d61';

const SERVICE: ServiceSummary = {
  id: '706f2f88-3c51-4e20-9fef-8be863b265dc',
  code: 'AGEN-ADUANA-EXP',
  name: 'Agenciamiento de aduanas',
  status: 'Active',
  categoryCode: 'CUSTOMS',
  unitOfMeasureCode: 'SERVICE',
  additionalDataProfileCode: null,
  isIntegratedLogisticsService: true,
  validFrom: '2024-03-01',
  validTo: null,
  isCurrent: true,
  usages: [{ kind: 'SALE', status: 'Open', requiredSupplierRoleTypeCode: null, taxTreatments: null }],
  activationPending: false,
  firstActivatedAt: '2026-12-05T19:51:24.504+00:00',
  version: 6,
  updatedAt: null,
};

const ASSIGNMENT: ServiceUsageAssignmentSearchItem = {
  id: '29380564-3541-47ce-9a63-5ec2b1ec0bcc',
  serviceId: SERVICE.id,
  serviceVersion: 6,
  usageKind: 'SALE',
  partyId: COMPANY,
  partyCode: 'ORG',
  businessUnitCode: 'DEPOT',
  establishments: null,
  status: 'Active',
  displayStatus: 'Current',
  validFrom: '2024-03-01',
  validTo: null,
  asOf: '2026-12-08',
  isCurrent: true,
  isEffective: true,
  endedAt: null,
  endedBy: null,
  endReason: null,
  createdAt: '2026-12-05T19:51:25.699+00:00',
  createdBy: 'responsable.servicios',
  serviceCode: SERVICE.code,
  serviceStatus: 'Active',
};

const sheet = (query: string, assignment: ServiceUsageAssignmentSearchItem) =>
  buildServiceSheet([SERVICE], [assignment], parseServiceSearch(new URLSearchParams(query)));

describe('sábana de servicios: sede de la asociación', () => {
  it('sin sedes informadas, el filtro «Sede» no descarta la asociación', () => {
    const rows = sheet(`sheet=yes&establishment=${CALLAO}`, ASSIGNMENT);
    expect(rows.map((row) => row.assignment?.id)).toEqual([ASSIGNMENT.id]);
  });

  it('con sedes informadas, el filtro «Sede» sigue acotando', () => {
    const inCallao = { ...ASSIGNMENT, establishments: [{ id: CALLAO, code: 'CALLAO', name: 'Sede Callao' }] };
    expect(sheet(`sheet=yes&establishment=${CALLAO}`, inCallao).map((row) => row.assignment?.id)).toEqual([ASSIGNMENT.id]);
    expect(sheet(`sheet=yes&establishment=${PIURA}`, inCallao)).toEqual([]);
    expect(sheet(`sheet=yes&establishment=${PIURA}`, { ...ASSIGNMENT, establishments: [] })).toEqual([]);
  });
});
