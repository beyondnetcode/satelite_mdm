import type { BusinessUnitAssignment, ServiceUsageAssignment, ServiceUsageAssignmentSearchItem } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { assignmentView, canEndAssignment, companyChoices, earliestEndDate, proposedEndDate, proposedValidFrom, servicesByUsage, validateAssignmentDraft, type CompanyChoice } from './usage-assignment.ts';

const TODAY = '2026-11-06';

function unit(overrides: Partial<BusinessUnitAssignment>): BusinessUnitAssignment {
  return {
    id: 'u1',
    partyId: 'p1',
    partyVersion: 3,
    partyRoleId: 'r1',
    partyCode: 'ORG',
    partyLegalName: 'ORG S.A.',
    partyStatus: 'Active',
    businessUnitCode: 'DEPOT',
    businessUnitName: 'Depósito',
    businessUnitIsActive: true,
    status: 'Active',
    displayStatus: 'Current',
    validFrom: '2024-03-01',
    validTo: null,
    asOf: TODAY,
    isCurrent: true,
    isEffective: true,
    effectiveness: 'full',
    observations: null,
    systems: [],
    endedAt: null,
    endedBy: null,
    createdAt: '2026-09-15T14:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
    ...overrides,
  };
}

function assignment(overrides: Partial<ServiceUsageAssignmentSearchItem>): ServiceUsageAssignmentSearchItem {
  return {
    id: 'a1',
    serviceId: 's1',
    serviceVersion: 4,
    usageKind: 'SALE',
    partyId: 'p1',
    partyCode: 'ORG',
    businessUnitCode: 'DEPOT',
    status: 'Active',
    displayStatus: 'Current',
    validFrom: '2024-03-01',
    validTo: null,
    asOf: TODAY,
    isCurrent: true,
    isEffective: true,
    endedAt: null,
    endedBy: null,
    endReason: null,
    establishments: [],
    createdAt: '2026-09-20T14:00:00.000+00:00',
    createdBy: 'carga-inicial',
    serviceCode: 'ALM-DIA',
    serviceStatus: 'Active',
    ...overrides,
  };
}

describe('empresas que se ofrecen para una unidad', () => {
  it('vigentes y programadas de socios de negocio activos, por nombre; nunca vencidas, terminadas, anuladas ni de suspendidas', () => {
    const choices = companyChoices(
      [
        unit({ id: 'b', partyLegalName: 'UNILOG S.A.C.', partyCode: 'UNILOG', validFrom: '2027-01-01' }),
        unit({ id: 'a' }),
        unit({ id: 'vencida', validTo: '2025-12-31' }),
        unit({ id: 'terminada', status: 'Ended', validTo: '2026-12-31' }),
        unit({ id: 'anulada', validFrom: '2027-01-01', validTo: '2026-12-31' }),
        unit({ id: 'suspendida', partyStatus: 'Suspended' }),
      ],
      TODAY,
    );
    expect(choices.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('propone «Desde» hoy, o el inicio de la unidad si es posterior', () => {
    const [current, scheduled] = companyChoices([unit({ id: 'a' }), unit({ id: 'b', partyLegalName: 'Z', validFrom: '2027-01-01' })], TODAY) as [CompanyChoice, CompanyChoice];
    expect(proposedValidFrom(current, TODAY)).toBe(TODAY);
    expect(proposedValidFrom(scheduled, TODAY)).toBe('2027-01-01');
  });
});

describe('validación del borrador (lo que el servidor rechazaría)', () => {
  const choice: CompanyChoice = { id: 'u1', partyId: 'p1', partyCode: 'ORG', partyLegalName: 'ORG S.A.', validFrom: '2024-03-01', validTo: '2026-12-31' };

  it('unidad, empresa y «Desde» obligatorios', () => {
    expect(validateAssignmentDraft({ businessUnitCode: '', companyId: '', validFrom: '', validTo: '' }, undefined).map((item) => item.field)).toEqual([
      'businessUnitCode',
      'company',
      'validFrom',
    ]);
  });

  it('«Desde» dentro de la vigencia de la unidad en la empresa (D1.2) y «Hasta» no anterior a «Desde»', () => {
    const draft = { businessUnitCode: 'DEPOT', companyId: 'u1', validFrom: '2027-01-15', validTo: '2027-01-01' };
    expect(validateAssignmentDraft(draft, choice)).toEqual([
      { field: 'validFrom', issue: { kind: 'outside_unit', from: '2024-03-01', to: '2026-12-31' } },
      { field: 'validTo', issue: { kind: 'before_from' } },
    ]);
    expect(validateAssignmentDraft({ ...draft, validFrom: '2026-11-06', validTo: '' }, choice)).toEqual([]);
    expect(validateAssignmentDraft({ ...draft, validFrom: '2026-02-30', validTo: '' }, choice)).toEqual([{ field: 'validFrom', issue: { kind: 'date_invalid' } }]);
  });
});

describe('estado que se pinta y acciones', () => {
  const base: ServiceUsageAssignment = assignment({});

  it('vigente, no efectiva (la unidad ya no está vigente en la empresa), programada, vencida, terminada y anulada', () => {
    expect(assignmentView(base)).toBe('current');
    expect(assignmentView({ ...base, isEffective: false })).toBe('not_effective');
    expect(assignmentView({ ...base, displayStatus: 'Scheduled', isCurrent: false, isEffective: false })).toBe('scheduled');
    expect(assignmentView({ ...base, displayStatus: 'Expired', validTo: '2025-01-01' })).toBe('expired');
    expect(assignmentView({ ...base, status: 'Ended', displayStatus: 'Ended', validTo: '2025-01-01' })).toBe('ended');
    expect(assignmentView({ ...base, status: 'Ended', displayStatus: 'Ended', validFrom: '2027-01-01', validTo: '2026-12-31' })).toBe('annulled');
  });

  it('«Terminar» solo en una activa vigente o programada', () => {
    expect(canEndAssignment(base)).toBe(true);
    expect(canEndAssignment({ ...base, displayStatus: 'Scheduled' })).toBe(true);
    expect(canEndAssignment({ ...base, displayStatus: 'Expired' })).toBe(false);
    expect(canEndAssignment({ ...base, status: 'Ended', displayStatus: 'Ended' })).toBe(false);
  });

  it('«Termina el» propuesto: hoy en una vigente; el día anterior al inicio en una programada, que la anula (G-1828)', () => {
    expect(proposedEndDate({ validFrom: '2024-03-01', validTo: null }, '2026-12-08')).toBe('2026-12-08');
    expect(proposedEndDate({ validFrom: '2024-03-01', validTo: '2026-12-05' }, '2026-12-08')).toBe('2026-12-05');
    expect(proposedEndDate({ validFrom: '2027-01-01', validTo: '2027-02-03' }, '2026-12-08')).toBe('2026-12-31');
    expect(proposedEndDate({ validFrom: '2026-12-09', validTo: null }, '2026-12-08')).toBe('2026-12-08');
    expect(earliestEndDate({ validFrom: '2027-01-01' })).toBe('2026-12-31');
  });
});

describe('servicios habilitados por unidad', () => {
  it('por uso, una vez por servicio (la vigente antes que la programada), sin lo terminado ni lo vencido, por código', () => {
    const groups = servicesByUsage([
      assignment({ id: '1', serviceId: 's2', serviceCode: 'MOV-CARGA-ALM' }),
      assignment({ id: '2', serviceId: 's1', serviceCode: 'ALM-DIA', displayStatus: 'Scheduled', validFrom: '2027-01-01' }),
      assignment({ id: '3', serviceId: 's1', serviceCode: 'ALM-DIA' }),
      assignment({ id: '4', serviceId: 's3', serviceCode: 'AGEN-ADUANA-IMP', status: 'Ended', displayStatus: 'Ended', validTo: '2025-12-31' }),
      assignment({ id: '5', serviceId: 's4', serviceCode: 'TARIFA', displayStatus: 'Expired', validTo: '2025-12-31' }),
      assignment({ id: '6', serviceId: 's2', serviceCode: 'MOV-CARGA-ALM', usageKind: 'PURCHASE' }),
    ]);
    expect(groups.SALE.map((item) => item.id)).toEqual(['3', '1']);
    expect(groups.PURCHASE.map((item) => item.id)).toEqual(['6']);
  });
});
