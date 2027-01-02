import {
  MdmProblemError,
  businessUnitsReadETag,
  catalogVersionSum,
  withResponseValidation,
  type AssignBusinessUnitRequest,
  type BusinessUnitAssignmentQuery,
  type MdmErrorCode,
  type MdmGateway,
  type MdmRole,
  type PartyQuery,
} from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { addDays, fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/*
 * Unidades de negocio de las empresas del grupo (PROP-MDM-006 §4 y §5, `organizacion_arch#ADR-0295`): un bloque por caso de uso
 * (BU-UC-01 a BU-UC-10), con los códigos de §5.5 y el orden de evaluación del contrato (`400` → `404` → `412` → `422` → `409`).
 * Es la referencia de conformidad para `mdm-api`: la API debe responder lo mismo a las mismas llamadas.
 */

const TODAY = '2026-10-28';

function setup(role: MdmRole | null = null) {
  const store = new MdmMockStore();
  const api: MdmGateway = withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', role }));
  const idOf = (code: string): string => {
    const party = [...store.parties.values()].find((item) => item.code === code);
    if (party === undefined) throw new Error(`la semilla trae ${code}`);
    return party.id;
  };
  const version = async (partyId: string) => (await api.getParty(partyId)).version;
  return { store, api, idOf, version };
}

async function problemOf(promise: Promise<unknown>): Promise<{ status: number; code: MdmErrorCode; errors: unknown } | null> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof MdmProblemError ? { status: error.problem.status, code: error.problem.code, errors: error.problem.errors } : null;
}

async function expectProblem(promise: Promise<unknown>, status: number, code: MdmErrorCode, errors?: Readonly<Record<string, readonly string[]>>): Promise<void> {
  const problem = await problemOf(promise);
  expect(problem).toMatchObject({ status, code });
  if (errors !== undefined) expect(problem?.errors).toEqual(errors);
}

function assignment(overrides: Partial<AssignBusinessUnitRequest> = {}): AssignBusinessUnitRequest {
  return { businessUnitCode: 'TRANSPORT', validFrom: null, validTo: null, observations: null, systems: [], ...overrides };
}

const QUERY: BusinessUnitAssignmentQuery = {
  partyId: null,
  businessUnitCode: null,
  systemCode: null,
  systemInstanceCode: null,
  status: null,
  effectiveOnly: false,
  asOf: null,
  limit: 50,
  cursor: null,
};

const PARTIES: PartyQuery = { search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: null, identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 50 };

describe('BU-UC-01: catálogo de unidades (C-27 a C-31)', () => {
  it('C-27 trae las tres propuestas de la demostración, enteras y sin paginar', async () => {
    const { api } = setup();
    const { items } = await api.listBusinessUnits({ includeInactive: true });
    expect(items.map((unit) => [unit.code, unit.name, unit.isActive, unit.version])).toEqual([
      ['DEPOT', 'Depósito (propuesta)', true, 1],
      ['EMPTY_CONTAINERS', 'Contenedores vacíos (propuesta)', true, 1],
      ['TRANSPORT', 'Transportes (propuesta)', true, 1],
    ]);
    expect(catalogVersionSum(items)).toBe(3);
  });

  it('C-28 normaliza el código, nace activa en versión 1 y el código no se reutiliza', async () => {
    const { api } = setup();
    await expectProblem(api.createBusinessUnit({ code: ' almacén-frío ', name: 'Almacén frío', description: null }), 422, 'business_unit.code_invalid');
    await expect(api.createBusinessUnit({ code: ' cold storage ', name: 'Frío', description: 'Cámaras' })).resolves.toEqual({ code: 'COLD_STORAGE', version: 1 });
    await expectProblem(api.createBusinessUnit({ code: 'cold-storage', name: 'Otra', description: null }), 409, 'business_unit.code_duplicate');
    await expectProblem(api.createBusinessUnit({ code: '9X', name: 'Mal', description: null }), 422, 'business_unit.code_invalid');
    await expectProblem(api.createBusinessUnit({ code: 'OK', name: ' ', description: null }), 400, 'validation.failed', { name: ['validation.name_required'] });
    await expectProblem(api.createBusinessUnit({ code: 'OK', name: 'x', description: 'd'.repeat(501) }), 400, 'validation.failed', { description: ['validation.description_too_long'] });
  });

  it('C-29 a C-31 exigen la versión de la unidad; desactivar es reversible y no toca las asignaciones', async () => {
    const { api } = setup();
    await expectProblem(api.changeBusinessUnit('DEPOT', { name: 'Depósito', description: null }, 9), 412, 'precondition.failed');
    await expectProblem(api.changeBusinessUnit('NADA', { name: 'x', description: null }, 1), 404, 'common.not_found');
    await expect(api.changeBusinessUnit('DEPOT', { name: 'Depósito', description: null }, 1)).resolves.toEqual({ version: 2 });
    await expect(api.deactivateBusinessUnit('DEPOT', 2)).resolves.toEqual({ version: 3 });
    await expectProblem(api.deactivateBusinessUnit('DEPOT', 3), 409, 'business_unit.already_inactive');
    expect((await api.listBusinessUnits({ includeInactive: false })).items.map((unit) => unit.code)).toEqual(['EMPTY_CONTAINERS', 'TRANSPORT']);
    const kept = await api.listPartyBusinessUnits(ORG_PARTY_ID, { status: null, asOf: null });
    expect(kept.find((item) => item.businessUnitCode === 'DEPOT')).toMatchObject({ status: 'Active', businessUnitIsActive: false, isEffective: true });
    await expect(api.activateBusinessUnit('DEPOT', 3)).resolves.toEqual({ version: 4 });
    await expectProblem(api.activateBusinessUnit('DEPOT', 4), 409, 'business_unit.already_active');
  });

  it('el cuerpo es estricto y solo administra quien tiene party.catalog_admin', async () => {
    await expectProblem(setup().api.changeBusinessUnit('DEPOT', { name: 'x', description: null, code: 'Y' } as never, 1), 400, 'validation.failed', { code: ['validation.field_not_allowed'] });
    await expectProblem(setup('CONSULTOR').api.createBusinessUnit({ code: 'X1', name: 'x', description: null }), 403, 'auth.forbidden');
    await expect(setup('CONSULTOR').api.listBusinessUnits({ includeInactive: false })).resolves.toHaveProperty('items');
    await expect(setup('ANALISTA_DATOS_MAESTROS').api.deactivateBusinessUnit('TRANSPORT', 1)).resolves.toEqual({ version: 2 });
  });
});

describe('C-02: allowsBusinessUnits es dato del catálogo, de solo lectura', () => {
  it('solo INTERNAL_COMPANY lo tiene, y C-05 a C-08 no lo admiten ni lo apagan', async () => {
    const { api } = setup();
    const types = (await api.listRoleTypes({ partyType: null, includeInactive: true })).items;
    expect(types.filter((type) => type.allowsBusinessUnits).map((type) => type.code)).toEqual(['INTERNAL_COMPANY']);
    const internal = types.find((type) => type.code === 'INTERNAL_COMPANY');
    if (internal === undefined) throw new Error('sembrado');
    const input = { name: 'Empresa del grupo (renombrada)', description: null, unEdifact3035Code: null, allowedPartyTypes: internal.allowedPartyTypes, requiresFiscalIdentifier: true };
    await expectProblem(api.changeRoleType('INTERNAL_COMPANY', { ...input, allowsBusinessUnits: false } as never, 1), 400, 'validation.failed', { allowsBusinessUnits: ['validation.field_not_allowed'] });
    await api.changeRoleType('INTERNAL_COMPANY', input, 1);
    expect((await api.listRoleTypes({ partyType: null, includeInactive: true })).items.find((type) => type.code === 'INTERNAL_COMPANY')?.allowsBusinessUnits).toBe(true);
  });
});

describe('BU-UC-05: unidades de una empresa (BU-01, BU-02 y la ficha)', () => {
  it('la ficha (P-03) trae businessUnits[] con la forma de BU-01, evaluada hoy', async () => {
    const { api } = setup();
    const party = await api.getParty(ORG_PARTY_ID);
    expect(party.businessUnits.map((unit) => [unit.businessUnitCode, unit.displayStatus, unit.isEffective, unit.systems.map((system) => `${system.systemCode}:${system.systemInstanceCode ?? '-'}`).join(',')])).toEqual([
      ['DEPOT', 'Current', true, 'ERP:PROD,SIL:-,WMS:-'],
      ['EMPTY_CONTAINERS', 'Current', true, 'CNS:-,ERP:PROD'],
    ]);
    expect(party.businessUnits[0]).toMatchObject({ partyVersion: party.version, asOf: TODAY, effectiveness: 'full', businessUnitName: 'Depósito (propuesta)', endedAt: null });
    expect(party.businessUnits[0]?.systems[0]).toMatchObject({ systemName: 'ERP corporativo', systemOrigin: 'GROUP', systemInstanceName: 'Producción', status: 'InUse', inUseOnAsOf: true });
  });

  it('BU-01 filtra por estado derivado: vigentes, programadas, historia y todas', async () => {
    const { api, idOf } = setup();
    // UNILOG: una programada y una terminada, ninguna vigente (D-962, enmienda del 2026-11-06).
    const unilog = idOf('UNILOG');
    const scheduled = await api.listPartyBusinessUnits(unilog, { status: 'scheduled', asOf: null });
    expect(scheduled.map((item) => [item.businessUnitCode, item.displayStatus, item.isCurrent, item.isEffective])).toEqual([['DEPOT', 'Scheduled', false, false]]);
    expect(await api.listPartyBusinessUnits(unilog, { status: 'current', asOf: null })).toEqual([]);
    expect((await api.listPartyBusinessUnits(unilog, { status: 'history', asOf: null })).map((item) => [item.businessUnitCode, item.displayStatus, item.validTo])).toEqual([
      ['EMPTY_CONTAINERS', 'Ended', '2025-04-30'],
    ]);
    expect(await api.listPartyBusinessUnits(unilog, { status: 'expired', asOf: null })).toEqual([]);
    expect(await api.listPartyBusinessUnits(unilog, { status: 'all', asOf: null })).toHaveLength(2);
  });

  it('con asOf pasado: estado por intervalos, sistemas en uso ese día y effectiveness intervals-only', async () => {
    const { api, idOf } = setup();
    const emptyContainers = async (asOf: string) =>
      (await api.listPartyBusinessUnits(idOf('UNILOG'), { status: null, asOf })).find((unit) => unit.businessUnitCode === 'EMPTY_CONTAINERS');
    const item = await emptyContainers('2025-01-15');
    expect(item).toMatchObject({ asOf: '2025-01-15', status: 'Ended', displayStatus: 'Ended', isCurrent: true, isEffective: true, effectiveness: 'intervals-only' });
    expect(item?.systems.map((system) => [system.systemCode, system.status, system.inUseOnAsOf])).toEqual([['CNS', 'Removed', true]]);
    // El día siguiente al último de uso ya no lo está (`[addedOn, removedOn)`).
    expect(await emptyContainers('2025-05-01')).toMatchObject({ isCurrent: false, isEffective: false, systems: [] });
  });

  it('400 de forma antes que el 404 de la Party; BU-02 de otra Party es 404', async () => {
    const { api, idOf } = setup();
    await expectProblem(api.listPartyBusinessUnits('00000000-0000-4000-8000-000000000000', { status: null, asOf: '2026-02-30' }), 400, 'validation.failed', { asOf: ['validation.date_invalid'] });
    await expectProblem(api.listPartyBusinessUnits('00000000-0000-4000-8000-000000000000', { status: null, asOf: null }), 404, 'common.not_found');
    const [organizacionUnit] = await api.listPartyBusinessUnits(ORG_PARTY_ID, { status: null, asOf: null });
    if (organizacionUnit === undefined) throw new Error('sembrado');
    await expect(api.getPartyBusinessUnit(ORG_PARTY_ID, organizacionUnit.id)).resolves.toMatchObject({ id: organizacionUnit.id });
    await expectProblem(api.getPartyBusinessUnit(idOf('ACME'), organizacionUnit.id), 404, 'common.not_found');
  });

  it('el ETag de lectura es débil y compuesto (§5.2)', () => {
    expect(businessUnitsReadETag({ partyVersion: 42, businessUnitsVersion: 7, systemsVersion: 15, asOf: '2026-11-05' })).toBe('W/"p42.u7.s15.d20261105"');
  });
});

describe('BU-UC-02: asignar una unidad con sus sistemas (BU-03)', () => {
  it('201 con { id, version }: la versión es la nueva de la Party y la asignación aparece con sus sistemas', async () => {
    const { api, version } = setup();
    const before = await version(ORG_PARTY_ID);
    const created = await api.assignBusinessUnit(ORG_PARTY_ID, assignment({ systems: [{ systemCode: 'TMS', systemInstanceCode: null, addedOn: null }, { systemCode: 'ERP', systemInstanceCode: 'PRD-100', addedOn: null }] }), before);
    expect(created.version).toBe(before + 1);
    const read = await api.getPartyBusinessUnit(ORG_PARTY_ID, created.id);
    expect(read).toMatchObject({ businessUnitCode: 'TRANSPORT', validFrom: TODAY, validTo: null, status: 'Active', displayStatus: 'Current', partyVersion: before + 1, createdBy: 'prueba' });
    expect(read.systems.map((system) => [system.systemCode, system.systemInstanceCode, system.addedOn, system.status])).toEqual([
      ['ERP', 'PRD-100', TODAY, 'InUse'],
      ['TMS', null, TODAY, 'InUse'],
    ]);
    expect((await api.getParty(ORG_PARTY_ID)).businessUnits).toHaveLength(3);
  });

  it('0 sistemas se admite (DA-17); 21 son 400 too_many_systems', async () => {
    const { api } = setup();
    await expect(api.assignBusinessUnit(ORG_PARTY_ID, assignment(), 7)).resolves.toMatchObject({ version: 8 });
    const many = Array.from({ length: 21 }, (_, index) => ({ systemCode: `S${String(index)}`, systemInstanceCode: null, addedOn: null }));
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ systems: many }), 8), 400, 'validation.failed', { systems: ['validation.too_many_systems'] });
  });

  it('400 de forma: fechas, observaciones, «hasta» exigido por el rol y campos no declarados', async () => {
    const { api, store } = setup();
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ validFrom: '2026-11-10', validTo: '2026-11-01' }), 7), 400, 'validation.failed', { validTo: ['validation.valid_to_before_valid_from'] });
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ observations: 'o'.repeat(501) }), 7), 400, 'validation.failed', { observations: ['validation.observations_too_long'] });
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, { ...assignment(), partyRoleId: 'x' } as never, 7), 400, 'validation.failed', { partyRoleId: ['validation.field_not_allowed'] });
    // Con un rol habilitante que tiene «hasta», la asignación también lo necesita (INV-PTY-29).
    const role = store.parties.get(ORG_PARTY_ID)?.roles.find((item) => item.roleTypeCode === 'INTERNAL_COMPANY');
    if (role === undefined) throw new Error('sembrado');
    role.validTo = '2027-12-31';
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment(), 7), 400, 'validation.failed', { validTo: ['validation.valid_to_required'] });
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ validTo: '2028-01-31' }), 7), 422, 'party_business_unit.validity_outside_role');
    await expect(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ validTo: '2027-12-31' }), 7)).resolves.toMatchObject({ version: 8 });
  });

  it('404 y 412 antes que las reglas del catálogo', async () => {
    const { api } = setup();
    await expectProblem(api.assignBusinessUnit('00000000-0000-4000-8000-000000000000', assignment(), 1), 404, 'common.not_found');
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ businessUnitCode: 'NADA' }), 3), 412, 'precondition.failed');
  });

  it('422: unidad, sistemas, procedencia, instancias, repetidos y fechas (INV-PTY-31, INV-PTY-33)', async () => {
    const { api } = setup();
    const call = (request: Partial<AssignBusinessUnitRequest>) => api.assignBusinessUnit(ORG_PARTY_ID, assignment(request), 7);
    const system = (systemCode: string, systemInstanceCode: string | null = null, addedOn: string | null = null) => ({ systemCode, systemInstanceCode, addedOn });
    await expectProblem(call({ businessUnitCode: 'NADA' }), 422, 'party_business_unit.business_unit_unknown');
    await api.deactivateBusinessUnit('TRANSPORT', 1);
    await expectProblem(call({}), 422, 'party_business_unit.business_unit_inactive');
    await api.activateBusinessUnit('TRANSPORT', 2);
    await expectProblem(call({ systems: [system('NADA')] }), 422, 'party_business_unit.system_unknown');
    await expectProblem(call({ systems: [system('SAP')] }), 422, 'party_business_unit.system_not_assignable');
    await expectProblem(call({ systems: [system('WMS', 'NADA')] }), 422, 'party_business_unit.system_instance_unknown');
    await expectProblem(call({ systems: [system('CNS', 'PROD')] }), 422, 'party_business_unit.system_instance_unknown');
    await expectProblem(call({ systems: [system('TMS'), system('TMS')] }), 422, 'party_business_unit.system_duplicate');
    await expectProblem(call({ validFrom: '2026-11-01', systems: [system('TMS', null, '2026-10-31')] }), 422, 'party_business_unit.system_date_outside_assignment');
    await expectProblem(call({ validFrom: '1977-12-31' }), 422, 'party_business_unit.validity_outside_role');
    await api.deactivateExternalSystem('TMS', 1);
    await expectProblem(call({ systems: [system('TMS')] }), 422, 'party_business_unit.system_inactive');
  });

  it('409: Party no activa, archivada, sin rol habilitante vigente y solape; el 422 gana al 409', async () => {
    const { api, idOf, version } = setup();
    await expectProblem(api.assignBusinessUnit(idOf('ACME'), assignment(), await version(idOf('ACME'))), 409, 'party_business_unit.role_required');
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ businessUnitCode: 'DEPOT', validFrom: '2026-12-01' }), 7), 409, 'party_business_unit.overlap');
    await expectProblem(api.assignBusinessUnit(idOf('DEPOSITO-ADUANERO-CALLAO'), assignment(), await version(idOf('DEPOSITO-ADUANERO-CALLAO'))), 409, 'party_business_unit.role_required');
    const organizacion = await api.getParty(ORG_PARTY_ID);
    const role = organizacion.roles.find((item) => item.roleTypeCode === 'INTERNAL_COMPANY');
    if (role === undefined) throw new Error('sembrado');
    const { version: suspendedRole } = await api.suspendRole(ORG_PARTY_ID, role.roleId, { reason: null }, organizacion.version);
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment(), suspendedRole), 409, 'party_business_unit.role_required');
    const { version: active } = await api.activateRole(ORG_PARTY_ID, role.roleId, { reason: null }, suspendedRole);
    const { version: suspended } = await api.suspendParty(ORG_PARTY_ID, { reason: null }, active);
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment(), suspended), 409, 'party.not_active');
    await expectProblem(api.assignBusinessUnit(ORG_PARTY_ID, assignment({ businessUnitCode: 'NADA' }), suspended), 422, 'party_business_unit.business_unit_unknown');
    await expectProblem(api.assignBusinessUnit(idOf('IMPORTADORA-ORIENTE-2'), assignment(), await version(idOf('IMPORTADORA-ORIENTE-2'))), 409, 'party.archived');
  });

  it('asignar exige party.maintain (DA-10)', async () => {
    await expectProblem(setup('CONSULTOR').api.assignBusinessUnit(ORG_PARTY_ID, assignment(), 7), 403, 'auth.forbidden');
    await expect(setup('ANALISTA_DATOS_MAESTROS').api.assignBusinessUnit(ORG_PARTY_ID, assignment(), 7)).resolves.toMatchObject({ version: 8 });
  });
});

describe('BU-UC-03: cambiar el «hasta», las observaciones o los sistemas (BU-04)', () => {
  async function depot(api: MdmGateway) {
    const found = (await api.listPartyBusinessUnits(ORG_PARTY_ID, { status: null, asOf: null })).find((item) => item.businessUnitCode === 'DEPOT');
    if (found === undefined) throw new Error('sembrado');
    return found;
  }

  it('reemplaza la lista y conserva la historia: quita, añade y cambia de instancia el mismo día', async () => {
    const { api } = setup();
    const before = await depot(api);
    const result = await api.changeBusinessUnitAssignment(
      ORG_PARTY_ID,
      before.id,
      {
        validTo: '2027-12-31',
        observations: 'Con nuevo mandante',
        systems: [
          { systemCode: 'ERP', systemInstanceCode: 'PRD-100', addedOn: null },
          { systemCode: 'YMS', systemInstanceCode: null, addedOn: null },
        ],
        removedOn: null,
      },
      before.partyVersion,
    );
    expect(result.version).toBe(before.partyVersion + 1);
    const after = await api.getPartyBusinessUnit(ORG_PARTY_ID, before.id);
    expect(after).toMatchObject({ validTo: '2027-12-31', observations: 'Con nuevo mandante', updatedBy: 'prueba' });
    expect(after.systems.map((system) => [system.systemCode, system.systemInstanceCode, system.status, system.addedOn, system.removedOn])).toEqual([
      ['ERP', 'PRD-100', 'InUse', TODAY, null],
      ['YMS', null, 'InUse', TODAY, null],
      ['ERP', 'PROD', 'Removed', '2024-03-01', TODAY],
      ['SIL', null, 'Removed', '2024-03-01', TODAY],
      ['WMS', null, 'Removed', '2024-03-01', TODAY],
    ]);
  });

  it('un sistema en uso que quedó inactivo o pasó a clientes se conserva al editar sin cambiarlo', async () => {
    const { api } = setup();
    const before = await depot(api);
    await api.deactivateExternalSystem('WMS', 1);
    const keep = { validTo: null, observations: null, systems: [{ systemCode: 'WMS', systemInstanceCode: null, addedOn: null }, { systemCode: 'ERP', systemInstanceCode: 'PROD', addedOn: null }], removedOn: null };
    await expect(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, keep, before.partyVersion)).resolves.toMatchObject({ version: before.partyVersion + 1 });
    const after = await api.getPartyBusinessUnit(ORG_PARTY_ID, before.id);
    expect(after.systems.find((system) => system.systemCode === 'WMS')).toMatchObject({ status: 'InUse', systemIsActive: false });
  });

  it('la fecha de baja va dentro de la vigencia y no antes del alta; el «Desde» y la unidad no se editan', async () => {
    const { api } = setup();
    const before = await depot(api);
    const base = { validTo: null, observations: null, systems: [], removedOn: '2024-02-01' };
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, base, before.partyVersion), 422, 'party_business_unit.system_date_outside_assignment');
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, { ...base, validFrom: '2024-01-01' } as never, before.partyVersion), 400, 'validation.failed', { validFrom: ['validation.field_not_allowed'] });
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, { ...base, removedOn: null, validTo: '2024-01-01' }, before.partyVersion), 400, 'validation.failed', { validTo: ['validation.valid_to_before_valid_from'] });
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, '00000000-0000-4000-8000-000000000000', { ...base, removedOn: null }, before.partyVersion), 404, 'common.not_found');
  });

  it('adelantar el «hasta» acorta también los sistemas que ya se habían quitado', async () => {
    const { api } = setup();
    const before = await depot(api);
    const change = { observations: null, systems: [] };
    const { version: removed } = await api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, { ...change, validTo: null, removedOn: '2026-12-15' }, before.partyVersion);
    await api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, { ...change, validTo: '2026-11-30', removedOn: null }, removed);
    const after = await api.getPartyBusinessUnit(ORG_PARTY_ID, before.id);
    expect(after.systems.length).toBeGreaterThan(0);
    expect(after.systems.every((system) => system.status === 'Removed' && system.removedOn === '2026-12-01')).toBe(true);
  });

  it('con el rol suspendido se puede quitar y acortar, pero no añadir (409 role_required)', async () => {
    const { api } = setup();
    const organizacion = await api.getParty(ORG_PARTY_ID);
    const role = organizacion.roles.find((item) => item.roleTypeCode === 'INTERNAL_COMPANY');
    if (role === undefined) throw new Error('sembrado');
    const { version } = await api.suspendRole(ORG_PARTY_ID, role.roleId, { reason: null }, organizacion.version);
    const before = await depot(api);
    expect(before).toMatchObject({ status: 'Active', displayStatus: 'Current', isCurrent: true, isEffective: false });
    const add = { validTo: null, observations: null, systems: [{ systemCode: 'TMS', systemInstanceCode: null, addedOn: null }], removedOn: null };
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, add, version), 409, 'party_business_unit.role_required');
    await expect(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, { validTo: '2026-12-31', observations: null, systems: [], removedOn: null }, version)).resolves.toMatchObject({ version: version + 1 });
  });

  it('extender el «hasta» sobre otra asignación de la unidad es 409 overlap', async () => {
    const { api, version } = setup();
    const before = await depot(api);
    const { version: shortened } = await api.changeBusinessUnitAssignment(
      ORG_PARTY_ID,
      before.id,
      { validTo: '2026-12-31', observations: null, systems: [], removedOn: '2026-11-01' },
      before.partyVersion,
    );
    await api.assignBusinessUnit(ORG_PARTY_ID, assignment({ businessUnitCode: 'DEPOT', validFrom: '2027-01-01' }), shortened);
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, before.id, { validTo: null, observations: null, systems: [], removedOn: null }, await version(ORG_PARTY_ID)), 409, 'party_business_unit.overlap');
  });
});

describe('BU-UC-04: terminar una asignación (BU-05)', () => {
  it('termina con hoy por omisión y quita sus sistemas desde el día siguiente; es terminal', async () => {
    const { api } = setup();
    const [unit] = await api.listPartyBusinessUnits(ORG_PARTY_ID, { status: 'current', asOf: null });
    if (unit === undefined) throw new Error('sembrado');
    await expect(api.endBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: null, reason: 'Cierre de la línea' }, unit.partyVersion)).resolves.toEqual({ version: unit.partyVersion + 1 });
    const ended = await api.getPartyBusinessUnit(ORG_PARTY_ID, unit.id);
    expect(ended).toMatchObject({ status: 'Ended', displayStatus: 'Ended', validTo: TODAY, endedBy: 'prueba', isCurrent: true });
    expect(ended.systems.every((system) => system.status === 'Removed' && system.removedOn === '2026-10-29')).toBe(true);
    await expectProblem(api.endBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: null, reason: null }, unit.partyVersion + 1), 409, 'party_business_unit.ended');
    await expectProblem(api.changeBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: TODAY, observations: null, systems: [], removedOn: null }, unit.partyVersion + 1), 409, 'party_business_unit.ended');
  });

  it('una programada se anula: «hasta» = «desde» − 1 y sus sistemas nunca se usaron', async () => {
    const { api, idOf } = setup();
    const partyId = idOf('UNILOG');
    const [unit] = await api.listPartyBusinessUnits(partyId, { status: 'scheduled', asOf: null });
    if (unit === undefined) throw new Error('sembrado');
    await api.endBusinessUnitAssignment(partyId, unit.id, { validTo: null, reason: null }, unit.partyVersion);
    const ended = await api.getPartyBusinessUnit(partyId, unit.id);
    expect(ended).toMatchObject({ validFrom: unit.validFrom, validTo: addDays(unit.validFrom, -1), isCurrent: false });
    expect(ended.systems.map((system) => [system.addedOn, system.removedOn])).toEqual([
      [unit.validFrom, unit.validFrom],
      [unit.validFrom, unit.validFrom],
    ]);
  });

  it('400: «Termina el» entre «desde» − 1 y su «hasta»; motivo de hasta 500', async () => {
    const { api } = setup();
    const [unit] = await api.listPartyBusinessUnits(ORG_PARTY_ID, { status: null, asOf: null });
    if (unit === undefined) throw new Error('sembrado');
    await expectProblem(api.endBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: '2024-02-28', reason: null }, unit.partyVersion), 400, 'validation.failed', { validTo: ['validation.valid_to_before_valid_from'] });
    await expectProblem(api.endBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: null, reason: 'r'.repeat(501) }, unit.partyVersion), 400, 'validation.failed', { reason: ['validation.reason_too_long'] });
    await expect(api.endBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: '2024-02-29', reason: null }, unit.partyVersion)).resolves.toMatchObject({ version: unit.partyVersion + 1 });
  });

  it('se admite con la Party suspendida, no con la archivada', async () => {
    const { api } = setup();
    const party = await api.getParty(ORG_PARTY_ID);
    const { version } = await api.suspendParty(ORG_PARTY_ID, { reason: null }, party.version);
    const [unit] = party.businessUnits;
    if (unit === undefined) throw new Error('sembrado');
    const { version: ended } = await api.endBusinessUnitAssignment(ORG_PARTY_ID, unit.id, { validTo: null, reason: null }, version);
    const { version: archived } = await api.archiveParty(ORG_PARTY_ID, ended);
    const other = party.businessUnits[1];
    if (other === undefined) throw new Error('sembrado');
    await expectProblem(api.endBusinessUnitAssignment(ORG_PARTY_ID, other.id, { validTo: null, reason: null }, archived), 409, 'party.archived');
  });
});

describe('BU-UC-09: terminar el rol habilitante termina sus asignaciones en la misma versión (INV-PTY-30)', () => {
  it('cada asignación no terminada acaba con el rol y sus sistemas se quitan desde el día siguiente', async () => {
    const { api } = setup();
    const party = await api.getParty(ORG_PARTY_ID);
    const role = party.roles.find((item) => item.roleTypeCode === 'INTERNAL_COMPANY');
    if (role === undefined) throw new Error('sembrado');
    const { version } = await api.terminateRole(ORG_PARTY_ID, role.roleId, { validTo: '2026-10-31', reason: null }, party.version);
    expect(version).toBe(party.version + 1);
    const after = await api.getParty(ORG_PARTY_ID);
    expect(after.businessUnits.map((unit) => [unit.businessUnitCode, unit.status, unit.validTo, unit.endedBy])).toEqual([
      ['DEPOT', 'Ended', '2026-10-31', 'prueba'],
      ['EMPTY_CONTAINERS', 'Ended', '2026-10-31', 'prueba'],
    ]);
    expect(after.businessUnits.flatMap((unit) => unit.systems.map((system) => system.removedOn))).toEqual(['2026-11-01', '2026-11-01', '2026-11-01', '2026-11-01', '2026-11-01']);
  });

  it('terminar otro rol no toca las asignaciones', async () => {
    const { api } = setup();
    const party = await api.getParty(ORG_PARTY_ID);
    const agent = party.roles.find((item) => item.roleTypeCode === 'SHIPPING_AGENT');
    if (agent === undefined) throw new Error('sembrado');
    await api.terminateRole(ORG_PARTY_ID, agent.roleId, { validTo: TODAY, reason: null }, party.version);
    expect((await api.getParty(ORG_PARTY_ID)).businessUnits.every((unit) => unit.status === 'Active')).toBe(true);
  });
});

describe('BU-UC-06 y BU-UC-07: consulta transversal (BU-06) y P-01 por unidad', () => {
  it('exige partyId, businessUnitCode o systemCode (422, ADR-0283); la instancia sin sistema es 400', async () => {
    const { api } = setup();
    const problem = await problemOf(api.searchBusinessUnitAssignments(QUERY));
    expect(problem).toMatchObject({ status: 422, code: 'validation.filter_required' });
    await expectProblem(api.searchBusinessUnitAssignments({ ...QUERY, systemInstanceCode: 'PROD' }), 400, 'validation.failed', { systemInstanceCode: ['validation.filter_combination_invalid'] });
    await expectProblem(api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'DEPOT', limit: 0 }), 422, 'validation.limit_out_of_range');
    await expectProblem(api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'DEPOT', asOf: '2026-13-01' }), 400, 'validation.failed', { asOf: ['validation.date_invalid'] });
  });

  it('¿qué empresas operan Depósito?: efectivas, con los datos de la empresa y en orden (unidad, empresa, id)', async () => {
    const { api } = setup();
    const all = await api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'DEPOT' });
    expect(all.items.map((item) => [item.partyCode, item.displayStatus])).toEqual([
      ['ORG', 'Current'],
      ['UNILOG', 'Scheduled'],
    ]);
    const effective = await api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'DEPOT', effectiveOnly: true });
    expect(effective.items.map((item) => [item.partyCode, item.partyLegalName, item.partyStatus])).toEqual([['ORG', 'ORG S.A.', 'Active']]);
    const empty = await api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'EMPTY_CONTAINERS' });
    expect(empty.items.map((item) => [item.partyCode, item.displayStatus])).toEqual([
      ['ORG', 'Current'],
      ['UNILOG', 'Ended'],
    ]);
  });

  it('¿qué unidades usan el ERP en PRD-100?: sistemas en uso en asOf', async () => {
    const { api } = setup();
    const erp = await api.searchBusinessUnitAssignments({ ...QUERY, systemCode: 'ERP' });
    expect(erp.items.map((item) => `${item.partyCode}/${item.businessUnitCode}`)).toEqual(['ORG/DEPOT', 'ORG/EMPTY_CONTAINERS', 'ORG-TRANSPORTES/TRANSPORT']);
    const mandante = await api.searchBusinessUnitAssignments({ ...QUERY, systemCode: 'ERP', systemInstanceCode: 'PRD-100' });
    expect(mandante.items.map((item) => item.partyCode)).toEqual(['ORG-TRANSPORTES']);
    expect((await api.searchBusinessUnitAssignments({ ...QUERY, systemCode: 'CNS', asOf: '2025-01-15' })).items.map((item) => item.partyCode)).toEqual(['ORG', 'UNILOG']);
    expect((await api.searchBusinessUnitAssignments({ ...QUERY, systemCode: 'CNS' })).items.map((item) => item.partyCode)).toEqual(['ORG']);
  });

  it('pagina por cursor sin total', async () => {
    const { api } = setup();
    const first = await api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'DEPOT', limit: 1 });
    expect(first).toMatchObject({ hasMore: true });
    const second = await api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'DEPOT', limit: 1, cursor: first.nextCursor });
    expect(second).toMatchObject({ hasMore: false, nextCursor: null });
    expect(second.items.map((item) => item.partyCode)).toEqual(['UNILOG']);
    await expectProblem(api.searchBusinessUnitAssignments({ ...QUERY, businessUnitCode: 'TRANSPORT', limit: 1, cursor: first.nextCursor }), 400, 'validation.cursor_invalid');
  });

  it('P-01 businessUnitCode: organizaciones con una asignación efectiva; cuenta como filtro mínimo y admite hasta 10', async () => {
    const { api } = setup();
    expect((await api.listParties({ ...PARTIES, businessUnitCodes: ['DEPOT'] })).items.map((item) => item.code)).toEqual(['ORG']);
    expect((await api.listParties({ ...PARTIES, businessUnitCodes: ['DEPOT', 'TRANSPORT'] })).items.map((item) => item.code)).toEqual(['ORG', 'ORG-TRANSPORTES']);
    expect((await api.listParties({ ...PARTIES, businessUnitCodes: ['EMPTY_CONTAINERS'], asOf: '2025-01-15' })).items.map((item) => item.code)).toEqual(['ORG', 'UNILOG']);
    expect((await api.listParties({ ...PARTIES, businessUnitCodes: ['EMPTY_CONTAINERS'] })).items.map((item) => item.code)).toEqual(['ORG']);
    const eleven = Array.from({ length: 11 }, (_, index) => `U${String(index)}`);
    await expectProblem(api.listParties({ ...PARTIES, businessUnitCodes: eleven }), 400, 'validation.failed', { businessUnitCode: ['validation.business_unit_codes_too_many'] });
  });
});
