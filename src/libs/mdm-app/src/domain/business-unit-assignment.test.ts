import type { Party, PartyBusinessUnit, PartyRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  assignAvailability,
  businessUnitTab,
  checkEndDate,
  defaultChangeDate,
  defaultEndDate,
  emptyAssignmentDraft,
  reassignableUnits,
  toChangeRequest,
  validateAssignmentDraft,
} from './business-unit-assignment.ts';

/** Reglas de la pestaña y del formulario de unidades de negocio (PROP-MDM-006 §9, DA-11). */

const TODAY = '2026-11-05';
const ENABLING = new Set(['INTERNAL_COMPANY']);

function role(overrides: Partial<PartyRole> = {}): PartyRole {
  return { roleId: 'r1', roleTypeCode: 'INTERNAL_COMPANY', status: 'Active', validFrom: '1978-01-01', validTo: null, isCurrent: true, companyPartyId: null, companyParty: null, ...overrides };
}

function unit(overrides: Partial<PartyBusinessUnit> = {}): PartyBusinessUnit {
  return {
    id: 'u1',
    partyId: 'p1',
    partyVersion: 1,
    partyRoleId: 'r1',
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
    createdAt: '2026-01-01T00:00:00.000+00:00',
    createdBy: 'x',
    updatedAt: null,
    updatedBy: null,
    ...overrides,
  };
}

type PartyLike = Pick<Party, 'status' | 'roles' | 'businessUnits'>;
const party = (overrides: Partial<PartyLike> = {}): PartyLike => ({ status: 'Active', roles: [role()], businessUnits: [], ...overrides });

describe('estado de la pestaña (DA-11)', () => {
  it('abierta con el rol no terminado (activo o suspendido); historia sin él; oculta sin nada', () => {
    expect(businessUnitTab(party(), ENABLING, TODAY)).toMatchObject({ kind: 'open', role: { roleId: 'r1' } });
    expect(businessUnitTab(party({ roles: [role({ status: 'Suspended', isCurrent: false })] }), ENABLING, TODAY).kind).toBe('open');
    expect(businessUnitTab(party({ roles: [role({ status: 'Terminated', validTo: '2025-04-30', isCurrent: false })], businessUnits: [unit({ status: 'Ended' })] }), ENABLING, TODAY).kind).toBe('history');
    expect(businessUnitTab(party({ roles: [role({ roleTypeCode: 'CUSTOMER' })] }), ENABLING, TODAY).kind).toBe('hidden');
    // Un rol vencido por fecha, sin terminar, ya no habilita.
    expect(businessUnitTab(party({ roles: [role({ validTo: '2026-01-31', isCurrent: false })] }), ENABLING, TODAY).kind).toBe('hidden');
  });

  it('asignar: disponible con la Party activa y el rol vigente; bloqueada con su motivo; oculta sin permiso', () => {
    const open = businessUnitTab(party(), ENABLING, TODAY);
    expect(assignAvailability(party(), open, true).kind).toBe('available');
    expect(assignAvailability(party(), open, false).kind).toBe('hidden');
    expect(assignAvailability(party({ status: 'Suspended' }), open, true)).toEqual({ kind: 'blocked', reason: 'party_suspended' });
    const suspended = party({ roles: [role({ status: 'Suspended', isCurrent: false })] });
    expect(assignAvailability(suspended, businessUnitTab(suspended, ENABLING, TODAY), true)).toEqual({ kind: 'blocked', reason: 'role_suspended' });
    const future = party({ roles: [role({ validFrom: '2027-01-01', isCurrent: false })] });
    expect(assignAvailability(future, businessUnitTab(future, ENABLING, TODAY), true)).toEqual({ kind: 'blocked', reason: 'role_not_current' });
    expect(assignAvailability(party({ status: 'Archived' }), open, true).kind).toBe('hidden');
  });

  it('volver a asignar (BU-UC-10): las del rol anterior, una por unidad, si no hay otra viva de la misma unidad', () => {
    const units = [
      unit({ id: 'a', partyRoleId: 'old', status: 'Ended', validTo: '2025-04-30', displayStatus: 'Ended' }),
      unit({ id: 'b', partyRoleId: 'old', businessUnitCode: 'TRANSPORT', status: 'Ended', validTo: '2025-04-30', displayStatus: 'Ended' }),
      unit({ id: 'c', partyRoleId: 'r1', businessUnitCode: 'TRANSPORT' }),
    ];
    expect(reassignableUnits({ businessUnits: units }, 'r1').map((item) => item.id)).toEqual(['a']);
  });
});

describe('formulario D-MDM-20 y D-MDM-21', () => {
  const rules = { role: role(), others: [unit()], editing: null };

  it('por defecto: «Desde» hoy y «Hasta» el del rol si lo tiene', () => {
    expect(emptyAssignmentDraft(role(), TODAY)).toMatchObject({ validFrom: TODAY, validTo: '' });
    expect(emptyAssignmentDraft(role({ validFrom: '2027-01-01', validTo: '2027-12-31' }), TODAY)).toMatchObject({ validFrom: '2027-01-01', validTo: '2027-12-31' });
  });

  it('unidad obligatoria, sin solape con otra de la misma unidad, dentro del rol y hasta 20 sistemas', () => {
    const draft = emptyAssignmentDraft(role(), TODAY);
    expect(validateAssignmentDraft(draft, rules).businessUnitCode).toEqual({ kind: 'required' });
    expect(validateAssignmentDraft({ ...draft, businessUnitCode: 'DEPOT' }, rules).businessUnitCode).toEqual({ kind: 'overlap', validFrom: '2024-03-01', validTo: null });
    expect(validateAssignmentDraft({ ...draft, businessUnitCode: 'TRANSPORT' }, rules)).toEqual({});
    expect(validateAssignmentDraft({ ...draft, businessUnitCode: 'TRANSPORT', validFrom: '1977-12-31' }, rules).validFrom).toMatchObject({ kind: 'outside_role' });
    const many = Array.from({ length: 21 }, (_, index) => ({ systemCode: `S${String(index)}`, systemInstanceCode: '' }));
    expect(validateAssignmentDraft({ ...draft, businessUnitCode: 'TRANSPORT', systems: many }, rules).systems).toEqual({ kind: 'too_many' });
  });

  it('con un rol con «hasta», el «hasta» es obligatorio y no lo supera', () => {
    const bounded = { ...rules, role: role({ validTo: '2027-12-31' }) };
    const draft = { ...emptyAssignmentDraft(role(), TODAY), businessUnitCode: 'TRANSPORT' };
    expect(validateAssignmentDraft(draft, bounded).validTo).toEqual({ kind: 'required_by_role', to: '2027-12-31' });
    expect(validateAssignmentDraft({ ...draft, validTo: '2028-01-01' }, bounded).validTo).toMatchObject({ kind: 'outside_role' });
    expect(validateAssignmentDraft({ ...draft, validTo: '2026-11-04' }, bounded).validTo).toEqual({ kind: 'before_from' });
  });

  it('al editar, la fecha de los cambios cae dentro de la vigencia y viaja como addedOn y removedOn', () => {
    const editing = unit({ validTo: '2026-12-31' });
    expect(defaultChangeDate(editing, TODAY)).toBe(TODAY);
    expect(defaultChangeDate(unit({ validTo: '2026-01-31' }), TODAY)).toBe('2026-01-31');
    const draft = { businessUnitCode: 'DEPOT', validFrom: editing.validFrom, validTo: '2026-12-31', observations: '', systems: [{ systemCode: 'WMS', systemInstanceCode: '' }], changeDate: '2027-01-02' };
    expect(validateAssignmentDraft(draft, { ...rules, others: [editing], editing }).changeDate).toEqual({ kind: 'outside_assignment' });
    expect(toChangeRequest({ ...draft, changeDate: TODAY })).toEqual({ validTo: '2026-12-31', observations: null, systems: [{ systemCode: 'WMS', systemInstanceCode: null, addedOn: TODAY }], removedOn: TODAY });
  });

  it('terminar (D-MDM-22): por defecto el menor entre hoy y su «hasta», sin bajar de «desde» − 1', () => {
    expect(defaultEndDate(unit(), TODAY)).toBe(TODAY);
    expect(defaultEndDate(unit({ validTo: '2026-06-30' }), TODAY)).toBe('2026-06-30');
    expect(defaultEndDate(unit({ validFrom: '2027-01-01' }), TODAY)).toBe('2026-12-31');
    expect(checkEndDate('2024-02-28', unit())).toEqual({ kind: 'outside_assignment' });
    expect(checkEndDate('2024-02-29', unit())).toBeNull();
  });
});
