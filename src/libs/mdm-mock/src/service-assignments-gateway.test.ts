import { MdmProblemError, withResponseValidation, type MdmGateway, type MdmRole, type ServiceUsageAssignmentSearchQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { addDays, fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { SERVICE_IDS } from './service-seed.ts';
import { MdmMockStore } from './store.ts';

/** S-25 a S-28 (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1): asociaciones del uso con empresa y unidad en el simulador. */

const TODAY = '2026-10-27';

function gateway({ store = new MdmMockStore(), role = null as MdmRole | null } = {}): { readonly api: MdmGateway; readonly store: MdmMockStore } {
  return { api: withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', role })), store };
}

async function failure(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: string; readonly errors: unknown }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code, errors: error.problem.errors };
    throw error;
  }
  throw new Error('se esperaba un error');
}

function partyIdOf(store: MdmMockStore, code: string): string {
  const party = [...store.parties.values()].find((item) => item.code === code);
  if (party === undefined) throw new Error(`${code} está en la semilla`);
  return party.id;
}

/** El cuerpo de S-26: empresa, unidad y fechas; sin sedes, como `mdm-api` (G-1827). */
function addRequest(_store: MdmMockStore, partyId: string, businessUnitCode: string, validFrom: string | null = null, validTo: string | null = null) {
  return { partyId, businessUnitCode, validFrom, validTo };
}

const SEARCH: ServiceUsageAssignmentSearchQuery = { partyId: null, businessUnitCode: null, establishmentId: null, usageKind: null, status: null, asOf: null, limit: 50, cursor: null };

describe('S-25: asociaciones de un uso (ficha acotada, sin filtro mínimo)', () => {
  it('lista las del uso con su estado derivado, el código de la empresa y la versión del servicio, ordenadas por empresa', async () => {
    const { api } = gateway();
    const service = await api.getService(SERVICE_IDS.storage);
    const { items } = await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: null, asOf: null });
    expect(items.map((item) => [item.partyCode, item.businessUnitCode, item.displayStatus, item.isEffective])).toEqual([
      ['ORG', 'DEPOT', 'Current', true],
      ['UNILOG', 'DEPOT', 'Scheduled', false],
    ]);
    expect(items.every((item) => item.serviceVersion === service.version && item.asOf === TODAY)).toBe(true);
  });

  it('filtra por estado y no deja ver la de otro uso; un uso que el servicio no tiene es 404', async () => {
    const { api } = gateway();
    expect((await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'scheduled', asOf: null })).items).toHaveLength(1);
    expect((await api.listServiceUsageAssignments(SERVICE_IDS.customsAgency, 'SALE', { status: 'history', asOf: null })).items[0]).toMatchObject({ status: 'Ended', displayStatus: 'Ended', endReason: 'La unidad ya no ofrece este servicio.' });
    expect(await failure(api.listServiceUsageAssignments(SERVICE_IDS.customsAgency, 'PURCHASE', { status: null, asOf: null }))).toMatchObject({ status: 404, code: 'common.not_found' });
  });
});

describe('S-26: asociar el uso a una empresa del grupo y una de sus unidades', () => {
  it('crea la asociación, sube la versión del servicio y la deja en la bitácora', async () => {
    const { api, store } = gateway();
    const before = await api.getService(SERVICE_IDS.oceanFreight);
    const created = await api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT'), before.version);
    expect(created.version).toBe(before.version + 1);
    const { items } = await api.listServiceUsageAssignments(SERVICE_IDS.oceanFreight, 'SALE', { status: null, asOf: null });
    expect(items).toEqual([expect.objectContaining({ id: created.id, partyCode: 'ORG', establishments: null, validFrom: TODAY, validTo: null, status: 'Active', isEffective: true, createdBy: 'prueba' })]);
    const history = await api.listServiceHistory(SERVICE_IDS.oceanFreight, { limit: 1, cursor: null });
    expect(history.items[0]).toMatchObject({ eventType: 'ServiceUsageAssigned', usageKind: 'SALE', version: created.version });
  });

  it('412 con una versión vieja del servicio', async () => {
    const { api, store } = gateway();
    const { version } = await api.getService(SERVICE_IDS.oceanFreight);
    store.simulateConcurrentServiceEdit(SERVICE_IDS.oceanFreight);
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT'), version))).toMatchObject({
      status: 412,
      code: 'precondition.failed',
    });
  });

  it('422 con la empresa o la unidad desconocidas, o con la unidad sin asignar a la empresa en «desde»', async () => {
    const { api, store } = gateway();
    const { version } = await api.getService(SERVICE_IDS.oceanFreight);
    const add = (partyId: string, businessUnitCode: string, validFrom: string | null = null) =>
      failure(api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, partyId, businessUnitCode, validFrom), version));
    expect(await add('9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', 'DEPOT')).toMatchObject({ status: 422, code: 'service.usage_assignment.party_unknown' });
    expect(await add(ORG_PARTY_ID, 'NO_EXISTE')).toMatchObject({ status: 422, code: 'service.usage_assignment.business_unit_unknown' });
    expect(await add(ORG_PARTY_ID, 'TRANSPORT')).toMatchObject({ status: 422, code: 'service.usage_assignment.business_unit_not_assigned' });
    // La unidad de UNILOG está programada: hoy no está asignada; desde que empieza, sí.
    const start = [...store.businessUnitAssignments.values()].find((item) => item.partyId === partyIdOf(store, 'UNILOG') && item.businessUnitCode === 'DEPOT')?.validFrom ?? null;
    expect(await add(partyIdOf(store, 'UNILOG'), 'DEPOT')).toMatchObject({ status: 422, code: 'service.usage_assignment.business_unit_not_assigned' });
    expect(await api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, partyIdOf(store, 'UNILOG'), 'DEPOT', start), version)).toMatchObject({ version: version + 1 });
  });

  it('con la empresa suspendida, hoy no opera la unidad: no se asocia y la que tenía deja de contar, como en mdm-api (D-120)', async () => {
    const { api, store } = gateway();
    const company = store.parties.get(ORG_PARTY_ID);
    if (company === undefined) throw new Error('ORG está en la semilla');
    company.status = 'Suspended';
    const { version } = await api.getService(SERVICE_IDS.oceanFreight);
    const add = (from: string | null) => api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT', from), version);
    expect(await failure(add(null))).toMatchObject({ status: 422, code: 'service.usage_assignment.business_unit_not_assigned' });
    const today = await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'current', asOf: null });
    expect(today.items[0]).toMatchObject({ isCurrent: true, isEffective: false });
    // De otro día no se sabe el estado de la empresa: cuentan solo las fechas.
    const tomorrow = await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'current', asOf: '2026-10-28' });
    expect(tomorrow.items[0]).toMatchObject({ isCurrent: true, isEffective: true });
    await expect(add('2026-10-28')).resolves.toMatchObject({ version: version + 1 });
  });

  it('409 por solape en el mismo uso, por la unidad desactivada y con el servicio terminal o congelado', async () => {
    const { api, store } = gateway();
    const storage = await api.getService(SERVICE_IDS.storage);
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.storage, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT', '2026-12-01'), storage.version))).toMatchObject({
      status: 409,
      code: 'service.usage_assignment.overlap',
    });
    const depot = store.businessUnits.get('DEPOT');
    if (depot === undefined) throw new Error('DEPOT está en el catálogo');
    depot.isActive = false;
    const ocean = await api.getService(SERVICE_IDS.oceanFreight);
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT'), ocean.version))).toMatchObject({
      status: 409,
      code: 'service.usage_assignment.business_unit_inactive',
    });
    depot.isActive = true;
    const discontinued = await api.getService(SERVICE_IDS.discontinued);
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.discontinued, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT'), discontinued.version))).toMatchObject({
      status: 409,
      code: 'service.discontinued',
    });
    const pending = await api.getService(SERVICE_IDS.pendingByOther);
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.pendingByOther, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT'), pending.version))).toMatchObject({
      status: 409,
      code: 'service.activation.pending',
    });
  });

  it('400 de forma: «hasta» anterior a «desde» y campos no declarados; 403 sin service.approve', async () => {
    const { api, store } = gateway();
    const { version } = await api.getService(SERVICE_IDS.oceanFreight);
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT', '2026-12-10', '2026-12-01'), version))).toMatchObject({
      status: 400,
      code: 'validation.failed',
      errors: { validTo: ['validation.valid_to_before_valid_from'] },
    });
    const extra = { partyId: ORG_PARTY_ID, businessUnitCode: 'DEPOT', validFrom: null, validTo: null, partyName: 'ORG' };
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', extra, version))).toMatchObject({ status: 400, code: 'validation.failed' });
    // Como `mdm-api`: S-26 no admite sedes (G-1827).
    const withSites = { ...addRequest(store, ORG_PARTY_ID, 'DEPOT'), establishmentIds: [] as readonly string[] };
    expect(await failure(api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', withSites, version))).toMatchObject({
      status: 400,
      errors: { establishmentIds: ['validation.field_not_allowed'] },
    });
    const analyst = gateway({ role: 'ANALISTA_DATOS_MAESTROS' }).api;
    expect(await failure(analyst.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', { ...addRequest(store, ORG_PARTY_ID, 'DEPOT') }, version))).toMatchObject({
      status: 403,
      code: 'auth.forbidden',
    });
  });
});

describe('S-27: terminar una asociación (terminal, sin borrado físico)', () => {
  it('termina hoy por omisión, sigue en la lista como terminada y sube la versión', async () => {
    const { api } = gateway();
    const { version } = await api.getService(SERVICE_IDS.storage);
    const current = (await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'current', asOf: null })).items[0];
    if (current === undefined) throw new Error('ALM-DIA tiene una vigente');
    const result = await api.endServiceUsageAssignment({ serviceId: SERVICE_IDS.storage, usageKind: 'SALE', assignmentId: current.id }, { validTo: null, reason: 'Fin de la línea' }, version);
    expect(result.version).toBe(version + 1);
    const ended = (await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'ended', asOf: null })).items[0];
    expect(ended).toMatchObject({ id: current.id, status: 'Ended', validTo: TODAY, endReason: 'Fin de la línea', endedBy: 'prueba' });
    expect(await failure(api.endServiceUsageAssignment({ serviceId: SERVICE_IDS.storage, usageKind: 'SALE', assignmentId: current.id }, { validTo: null, reason: null }, result.version))).toMatchObject({
      status: 409,
      code: 'service.usage_assignment.already_ended',
    });
  });

  it('una programada se anula (hasta = desde − 1); fuera de rango es 400; de otro uso es 404', async () => {
    const { api } = gateway();
    const { version } = await api.getService(SERVICE_IDS.storage);
    const scheduled = (await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'scheduled', asOf: null })).items[0];
    if (scheduled === undefined) throw new Error('ALM-DIA tiene una programada');
    const target = { serviceId: SERVICE_IDS.storage, usageKind: 'SALE' as const, assignmentId: scheduled.id };
    expect(await failure(api.endServiceUsageAssignment(target, { validTo: '2026-12-30', reason: null }, version))).toMatchObject({ status: 400, errors: { validTo: ['validation.valid_to_before_valid_from'] } });
    expect(await failure(api.endServiceUsageAssignment({ ...target, serviceId: SERVICE_IDS.oceanFreight }, { validTo: null, reason: null }, version))).toMatchObject({ status: 404 });
    await api.endServiceUsageAssignment(target, { validTo: null, reason: null }, version);
    const ended = (await api.listServiceUsageAssignments(SERVICE_IDS.storage, 'SALE', { status: 'ended', asOf: null })).items[0];
    expect(ended).toMatchObject({ validFrom: scheduled.validFrom, validTo: addDays(scheduled.validFrom, -1) });
  });
});

describe('S-28: consulta transversal por empresa y unidad (ADR-0283)', () => {
  it('sin empresa ni unidad responde 422 validation.filter_required', async () => {
    const { api } = gateway();
    expect(await failure(api.searchServiceUsageAssignments(SEARCH))).toMatchObject({ status: 422, code: 'validation.filter_required' });
  });

  it('por empresa y unidad: los servicios con su código y estado, ordenados por servicio y uso', async () => {
    const { api } = gateway();
    const page = await api.searchServiceUsageAssignments({ ...SEARCH, partyId: ORG_PARTY_ID, businessUnitCode: 'DEPOT' });
    expect(page.items.map((item) => [item.serviceCode, item.usageKind, item.displayStatus])).toEqual([
      ['AGEN-ADUANA-EXP', 'PURCHASE', 'Ended'],
      ['AGEN-ADUANA-EXP', 'SALE', 'Current'],
      ['ALM-DIA', 'SALE', 'Current'],
      ['ALM-M3', 'PURCHASE', 'Current'],
      ['ALM-M3', 'SALE', 'Current'],
      ['CUADRILLA-HORA', 'PURCHASE', 'Current'],
      ['MOV-CARGA-ALM', 'PURCHASE', 'Current'],
      ['MOV-CARGA-ALM', 'SALE', 'Current'],
    ]);
    expect(page.items.every((item) => item.serviceStatus === 'Active')).toBe(true);
    expect(page.hasMore).toBe(false);
  });

  it('pagina por cursor sin total', async () => {
    const { api } = gateway();
    const first = await api.searchServiceUsageAssignments({ ...SEARCH, partyId: ORG_PARTY_ID, limit: 2 });
    expect(first).toMatchObject({ hasMore: true });
    const second = await api.searchServiceUsageAssignments({ ...SEARCH, partyId: ORG_PARTY_ID, limit: 2, cursor: first.nextCursor });
    expect([...first.items, ...second.items].map((item) => item.id)).toHaveLength(4);
  });

  it('por sede deja las asociaciones que la listan y las que no informan sede (G-1256), que no se acotan', async () => {
    const { api, store } = gateway();
    const callao = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'CALLAO');
    const piura = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'PIURA');
    if (callao === undefined || piura === undefined) throw new Error('ORG tiene Callao y Piura');
    const codesIn = async (siteId: string) =>
      (await api.searchServiceUsageAssignments({ ...SEARCH, partyId: ORG_PARTY_ID, establishmentId: siteId })).items.map((item) => item.serviceCode);
    const inCallao = await codesIn(callao.id);
    expect(inCallao).toEqual(expect.arrayContaining(['ALM-DIA', 'AGEN-MARITIMO', 'EMISION-BL', 'MOV-PATIO-VACIO']));
    // MOV-CARGA-ALM está asociado al Depósito sin sede: como en `mdm-api`, no se acota por sede y sale en cualquiera.
    expect(inCallao).toContain('MOV-CARGA-ALM');
    const inPiura = await codesIn(piura.id);
    expect(inPiura).toContain('MOV-CARGA-ALM');
    expect(inPiura).not.toContain('ALM-DIA');
    // Una asociación nueva no lleva sedes (S-26 no las admite, G-1827): sale filtrando por cualquier sede.
    const { version } = await api.getService(SERVICE_IDS.oceanFreight);
    await api.addServiceUsageAssignment(SERVICE_IDS.oceanFreight, 'SALE', addRequest(store, ORG_PARTY_ID, 'DEPOT'), version);
    expect(await codesIn(piura.id)).toContain('FLETE-MAR-INT');
    expect(await codesIn(callao.id)).toContain('FLETE-MAR-INT');
  });
});

describe('registro de sistemas (API-MDM-002 0.25.0, ADR-0296 D4)', () => {
  it('cada sistema tiene un id propio, estable entre cargas; el alta acuña uno nuevo', async () => {
    const { api } = gateway();
    const first = await api.listExternalSystems({ includeInactive: true });
    const again = await gateway().api.listExternalSystems({ includeInactive: true });
    expect(new Set(first.items.map((system) => system.id)).size).toBe(first.items.length);
    expect(first.items.map((system) => system.id)).toEqual(again.items.map((system) => system.id));
    await api.createExternalSystem({ code: 'NUEVO', name: 'Nuevo', description: null, instances: [], objectTypes: [], acceptsReferences: false });
    const created = (await api.listExternalSystems({ includeInactive: true })).items.find((system) => system.code === 'NUEVO');
    expect(created?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.items.some((system) => system.id === created?.id)).toBe(false);
  });
});
