import type { Service } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { emptyServiceDraft, toCreateRequest, validateServiceDraft } from './service-form.ts';
import { approvalRole, menuCommands, usageEditState, type Viewer } from './service-policy.ts';
import { EMPTY_SERVICE_SEARCH, hasServiceFilters, matchesJointAssignment, parseServiceSearch, toServiceQuery, toServiceSearchParams, type JointAssignment } from './service-search.ts';
import { serviceState } from './service-state.ts';

const TODAY = '2026-10-27';

const REQUEST = { requestedBy: 'ana', requestedAt: '2026-10-27T15:00:00.000+00:00', comment: null, editedBy: ['bea'] } as const;

const SERVICE: Service = {
  id: '4e2b8d10-7a3c-4f61-b9d2-0c5e1f7a9b34',
  code: 'X',
  name: 'X',
  invoiceDescription: null,
  categoryCode: 'TRANSPORT',
  unitOfMeasureCode: 'CONTAINER',
  additionalDataProfileCode: null,
  isIntegratedLogisticsService: false,
  validFrom: '2026-11-01',
  validTo: null,
  isCurrent: false,
  status: 'Draft',
  version: 1,
  usages: [{ kind: 'SALE', status: 'Open', requiredSupplierRoleTypeCode: null, everActivated: false, taxTreatments: [] }],
  activationRequest: REQUEST,
  firstActivatedAt: null,
  activatedBy: null,
  activationRequestedBy: null,
  createdAt: '2026-10-27T15:00:00.000+00:00',
  createdBy: 'ana',
  updatedAt: null,
  updatedBy: null,
};

const viewer = (userId: string, granted = true): Viewer => ({ userId, can: () => granted });

describe('estado visible del servicio (UI-MDM-003 §2)', () => {
  it.each([
    [{ status: 'Draft', activationPending: false }, { kind: 'draft' }],
    [{ status: 'Draft', activationPending: true }, { kind: 'pending' }],
    [{ status: 'Active', isCurrent: true }, { kind: 'active' }],
    [{ status: 'Active', validFrom: '2027-01-01' }, { kind: 'outOfValidity', when: 'starts', date: '2027-01-01' }],
    [{ status: 'Active', validFrom: '2025-01-01', validTo: '2025-12-31' }, { kind: 'outOfValidity', when: 'ended', date: '2025-12-31' }],
    [{ status: 'Blocked' }, { kind: 'blocked' }],
    [{ status: 'Discontinued' }, { kind: 'discontinued' }],
    [{ status: 'Discarded' }, { kind: 'discarded' }],
  ] as const)('%o → %o', (input, expected) => {
    expect(serviceState({ activationPending: false, isCurrent: false, validFrom: null, validTo: null, ...input }, TODAY)).toEqual(expected);
  });
});

describe('política de la ficha', () => {
  it('ofrece aprobar solo a otra persona con permiso; al creador, al solicitante y a quien editó el borrador, no', () => {
    expect(approvalRole(SERVICE, viewer('carmen'))).toBe('approver');
    expect(approvalRole(SERVICE, viewer('ana'))).toBe('requester');
    expect(approvalRole({ ...SERVICE, activationRequest: { ...REQUEST, requestedBy: 'jorge' } }, viewer('ana'))).toBe('creator');
    expect(approvalRole(SERVICE, viewer('bea'))).toBe('editor');
    expect(approvalRole(SERVICE, viewer('carmen', false))).toBe('viewer');
  });

  it('con la solicitud pendiente, el menú y los usos quedan deshabilitados con su motivo', () => {
    expect(menuCommands(SERVICE, viewer('carmen')).get('requestActivation')).toEqual({ kind: 'blocked', reason: 'pending' });
    expect(usageEditState(SERVICE, viewer('carmen'))).toEqual({ kind: 'blocked', reason: 'pending' });
    expect(menuCommands({ ...SERVICE, status: 'Discontinued', activationRequest: null }, viewer('carmen')).size).toBe(0);
  });
});

describe('búsqueda en la dirección', () => {
  it('ida y vuelta, y descarta lo que no reconoce', () => {
    const search = parseServiceSearch(new URLSearchParams('q=flete&usage=purchase&status=blocked&pending=yes&category=bad%20code'));
    expect(search).toMatchObject({ text: 'flete', usageKind: 'PURCHASE', status: 'Blocked', pendingOnly: true, categoryCode: null });
    expect(toServiceSearchParams(search).toString()).toBe('q=flete&usage=purchase&status=blocked&pending=yes');
    expect(toServiceQuery(search, false).activationPending).toBeNull();
    expect(toServiceQuery(search, true).activationPending).toBe(true);
    // «Servicio integral» viaja en la URL como `integrated=yes|no` y acota la consulta con el booleano.
    const integrated = parseServiceSearch(new URLSearchParams('integrated=yes'));
    expect(integrated.integrated).toBe(true);
    expect(toServiceSearchParams(integrated).toString()).toBe('integrated=yes');
    expect(toServiceQuery(integrated, false).isIntegratedLogisticsService).toBe(true);
    const others = parseServiceSearch(new URLSearchParams('integrated=no'));
    expect(toServiceQuery(others, false).isIntegratedLogisticsService).toBe(false);
    expect(toServiceSearchParams(others).toString()).toBe('integrated=no');
    expect(toServiceQuery(parseServiceSearch(new URLSearchParams('integrated=quiza')), false).isIntegratedLogisticsService).toBeNull();
    // El parámetro del paquete retirado se ignora: la consulta no lo envía.
    expect(toServiceQuery(parseServiceSearch(new URLSearchParams('paquete=SIL')), false)).not.toHaveProperty('packageCode');
    const sheet = parseServiceSearch(new URLSearchParams('sheet=yes'));
    expect(sheet.sheet).toBe(true);
    expect(toServiceSearchParams(sheet).toString()).toBe('sheet=yes');
    expect(parseServiceSearch(new URLSearchParams('sheet=no')).sheet).toBe(false);
    expect(hasServiceFilters(sheet)).toBe(true);
    expect(hasServiceFilters(EMPTY_SERVICE_SEARCH)).toBe(false);
  });
});

const ASSIGNMENT: JointAssignment = {
  code: 'ALM-DIA',
  name: 'Almacenaje por día',
  status: 'Active',
  categoryCode: 'WAREHOUSING',
  integrated: true,
  activationPending: false,
  usageKinds: ['SALE'],
  usageKind: 'SALE',
  partyId: 'empresa',
  businessUnitCode: 'DEPOT',
  establishmentIds: ['callao'],
};

describe('criterios fijos AND y dinámicos OR', () => {
  const company = { ...EMPTY_SERVICE_SEARCH, partyId: 'empresa' };

  it('la sede sola acota y, con la unidad, basta que coincida una de las dos', () => {
    expect(matchesJointAssignment({ ...company, establishmentId: 'piura' }, ASSIGNMENT, false)).toBe(false);
    expect(matchesJointAssignment({ ...company, establishmentId: 'callao' }, ASSIGNMENT, false)).toBe(true);
    expect(matchesJointAssignment({ ...company, establishmentId: 'piura', businessUnitCode: 'DEPOT' }, ASSIGNMENT, false)).toBe(true);
  });

  it('el uso y la empresa se exigen juntos; el estado o la categoría bastan con uno', () => {
    expect(matchesJointAssignment({ ...company, usageKind: 'PURCHASE' }, ASSIGNMENT, false)).toBe(false);
    expect(matchesJointAssignment({ ...company, partyId: 'otra' }, ASSIGNMENT, false)).toBe(false);
    expect(matchesJointAssignment({ ...company, status: 'Active', categoryCode: 'INSURANCE' }, ASSIGNMENT, false)).toBe(true);
    expect(matchesJointAssignment({ ...company, status: 'Blocked', categoryCode: 'INSURANCE' }, ASSIGNMENT, false)).toBe(false);
  });
});

describe('formulario del alta', () => {
  it('exige código válido y al menos un uso; la detracción exige afectación', () => {
    const draft = { ...emptyServiceDraft('PE'), code: '-x', sale: false, purchase: false };
    expect(validateServiceDraft(draft).map((issue) => issue.field)).toEqual(['code', 'name', 'categoryCode', 'unitOfMeasureCode', 'usages']);
    const withDetraction = { ...emptyServiceDraft('PE'), saleTax: { countryCode: 'PE', taxAffectationTypeCode: '', detractionCode: 'PE-027', validFrom: '' } };
    expect(validateServiceDraft(withDetraction).some((issue) => issue.field === 'saleTax.taxAffectationTypeCode')).toBe(true);
  });

  it('traduce al cuerpo de S-02: el tratamiento toma el inicio del servicio y sin precio', () => {
    const request = toCreateRequest({
      ...emptyServiceDraft('PE'),
      code: 'grua hora',
      name: 'Grúa',
      categoryCode: 'PORT_TERMINAL',
      unitOfMeasureCode: 'HOUR',
      validFrom: '2026-11-01',
      purchase: true,
      supplierRoleTypeCode: 'SUPPLIER',
      saleTax: { countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: '', validFrom: '' },
    });
    expect(request.usages).toEqual([
      { kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [{ countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: '2026-11-01', validTo: null }] },
      { kind: 'PURCHASE', requiredSupplierRoleTypeCode: 'SUPPLIER', taxTreatments: [] },
    ]);
    expect(Object.keys(request)).not.toContain('price');
    // «Servicio integral logístico» viaja siempre como booleano: `false` por defecto; sin `packageCode`.
    expect(request.isIntegratedLogisticsService).toBe(false);
    expect(Object.keys(request)).not.toContain('packageCode');
    expect(toCreateRequest({ ...emptyServiceDraft('PE'), isIntegratedLogisticsService: true }).isIntegratedLogisticsService).toBe(true);
  });
});
