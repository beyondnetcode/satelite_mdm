import { MdmProblemError, withResponseValidation, type FillingSiteInput, type FillingSiteRef, type MdmErrorCode, type MdmGateway, type MdmRole, type OpenFillingSiteRequest } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Lugares y zonas de llenado del establecimiento (F-01 a F-14 y su catálogo), PROP-MDM-005 (D-961). */

function gateway(role: MdmRole | null = null, store = new MdmMockStore()): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock('2026-11-04'), actor: 'prueba', role }));
}

async function problemOf(promise: Promise<unknown>): Promise<{ status: number; code: MdmErrorCode; errors: unknown } | null> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof MdmProblemError ? { status: error.problem.status, code: error.problem.code, errors: error.problem.errors } : null;
}

async function expectProblem(promise: Promise<unknown>, status: number, code: MdmErrorCode): Promise<void> {
  expect(await problemOf(promise)).toMatchObject({ status, code });
}

function site(overrides: Partial<FillingSiteInput> = {}): FillingSiteInput {
  return {
    name: 'Packing 2',
    kindCode: 'PACKING_PLANT',
    validFrom: null,
    validTo: null,
    location: null,
    accessReference: null,
    maxSimultaneousContainers: null,
    acceptsReefer: false,
    acceptsDangerousGoods: false,
    scheduleNotes: null,
    observations: null,
    ...overrides,
  };
}

function open(overrides: Partial<OpenFillingSiteRequest> = {}): OpenFillingSiteRequest {
  return { code: 'packing 2', ...site(), ...overrides };
}

interface Plant {
  readonly partyId: string;
  readonly establishmentId: string;
}

function plant(store: MdmMockStore, partyCode: string, establishmentCode: string): Plant {
  const party = [...store.parties.values()].find((item) => item.code === partyCode);
  const establishment = party?.establishments.find((item) => item.code === establishmentCode);
  if (party === undefined || establishment === undefined) throw new Error(`${partyCode}/${establishmentCode}`);
  return { partyId: party.id, establishmentId: establishment.id };
}

async function version(api: MdmGateway, partyId: string): Promise<number> {
  return (await api.getParty(partyId)).version;
}

it('F-03 comprueba los IMO en blanco después de las notas, como mdm-api', async () => {
  const store = new MdmMockStore();
  const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
  const api = gateway(null, store);
  const blank = { acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: [' '] };
  const errorsOf = async (overrides: Partial<OpenFillingSiteRequest>) =>
    (await problemOf(api.openFillingSite(partyId, establishmentId, open({ ...blank, ...overrides }), await version(api, partyId))))?.errors;
  expect(await errorsOf({ observations: 'x'.repeat(5000) })).toEqual({ observations: ['validation.observations_too_long'] });
  expect(await errorsOf({})).toEqual({ acceptedDangerousGoodsCodes: ['validation.accepted_dangerous_goods_codes_invalid'] });
});

describe('F-01, F-02 y catálogo: lectura', () => {
  it('siembra lugares ficticios con sus zonas en la planta de Agronorte, por código', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const sites = await gateway(null, store).listFillingSites(partyId, establishmentId, null);
    expect(sites.map((item) => [item.code, item.status])).toEqual([
      ['PACKING-1', 'Active'],
      ['PATIO-NORTE', 'Inactive'],
    ]);
    expect(sites[0]?.location).toEqual({ latitude: -5.1783, longitude: -80.6549, geofenceRadiusMeters: 300 });
    expect(sites[0]?.zones.map((zone) => zone.code)).toEqual(['A', 'B', 'C']);
  });

  it('filtra por estado y responde 404 si el establecimiento no es de la Party', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'CONCENTRADOS-DEL-CENTRO', 'PLANTA-PASCO');
    const api = gateway(null, store);
    expect((await api.listFillingSites(partyId, establishmentId, 'closed')).map((item) => item.code)).toEqual(['CANCHA-ANTIGUA']);
    const other = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    await expectProblem(api.listFillingSites(partyId, other.establishmentId, null), 404, 'common.not_found');
  });

  it('un lugar con vigencia futura está activo pero no vigente', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'CONCENTRADOS-DEL-CENTRO', 'PLANTA-PASCO');
    const [future] = await gateway(null, store).listFillingSites(partyId, establishmentId, 'active');
    expect(future).toMatchObject({ code: 'CANCHA-EMBARQUE', status: 'Active', isCurrent: false, acceptsDangerousGoods: true });
  });

  it('el catálogo de tipos es de solo lectura y marca los valores como propuesta', async () => {
    const kinds = await gateway().listFillingSiteKinds();
    expect(kinds.items.map((kind) => kind.code)).toEqual(['FIELD', 'OTHER', 'PACKING_PLANT', 'WAREHOUSE']);
    expect(kinds.items.map((kind) => kind.name)).toEqual(['Fundo', 'Otro', 'Planta de empaque', 'Almacén']);
  });
});

describe('F-03 a F-07: lugares', () => {
  it('abre un lugar con el código normalizado, sube la versión de la Party y lo devuelve en F-02', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const before = await version(api, partyId);
    const created = await api.openFillingSite(partyId, establishmentId, open({ location: { latitude: -5.2, longitude: -80.6, geofenceRadiusMeters: null } }), before);
    expect(created.version).toBe(before + 1);
    const read = await api.getFillingSite({ partyId, establishmentId, fillingSiteId: created.id });
    expect(read).toMatchObject({ code: 'PACKING_2', status: 'Active', validFrom: '2026-11-04', isCurrent: true, zones: [] });
  });

  it('código único en la Party, también contra uno cerrado (409)', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'CONCENTRADOS-DEL-CENTRO', 'PLANTA-PASCO');
    const api = gateway(null, store);
    await expectProblem(api.openFillingSite(partyId, establishmentId, open({ code: 'cancha-antigua' }), await version(api, partyId)), 409, 'filling_site.code_not_unique');
  });

  it('valida la ubicación como mdm-api: incompleta (location_incomplete) y fuera de rango o precisión (location_invalid)', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const v = await version(api, partyId);
    // Aserción justificada: la prueba envía a propósito una ubicación a medias que el tipo no admite.
    const half = open({ location: { latitude: -5 } as unknown as FillingSiteInput['location'] });
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, half, v))).toEqual({ status: 400, code: 'validation.failed', errors: { location: ['validation.location_incomplete'] } });
    const invalidLocation = { status: 400, code: 'validation.failed', errors: { location: ['validation.location_invalid'] } };
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, open({ location: { latitude: -91, longitude: 0, geofenceRadiusMeters: null } }), v))).toEqual(invalidLocation);
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, open({ location: { latitude: -14.0678001, longitude: 0, geofenceRadiusMeters: null } }), v))).toEqual(invalidLocation);
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, open({ location: { latitude: 0, longitude: 0, geofenceRadiusMeters: 5 } }), v))).toEqual(invalidLocation);
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, open({ maxSimultaneousContainers: 100 }), v))).toEqual({
      status: 400,
      code: 'validation.failed',
      errors: { maxSimultaneousContainers: ['validation.capacity_out_of_range'] },
    });
  });

  it('tipo desconocido (422) y Party suspendida sin altas (409 party.not_active)', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    await expectProblem(api.openFillingSite(partyId, establishmentId, open({ kindCode: 'NOPE' }), await version(api, partyId)), 422, 'filling_site.kind_not_supported');
    const party = store.parties.get(partyId);
    if (party === undefined) throw new Error('sin Party');
    party.status = 'Suspended';
    await expectProblem(api.openFillingSite(partyId, establishmentId, open(), party.version), 409, 'party.not_active');
  });

  it('desactiva, reactiva y cierra; un lugar cerrado no admite cambios (409) y desactiva sus zonas', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const [packing] = await api.listFillingSites(partyId, establishmentId, 'active');
    if (packing === undefined) throw new Error('sin lugar');
    const ref: FillingSiteRef = { partyId, establishmentId, fillingSiteId: packing.id };
    await api.deactivateFillingSite(ref, { reason: 'Campaña terminada' }, await version(api, partyId));
    await expectProblem(api.deactivateFillingSite(ref, { reason: null }, await version(api, partyId)), 409, 'filling_site.already_inactive');
    await api.reactivateFillingSite(ref, { reason: null }, await version(api, partyId));
    await api.closeFillingSite(ref, await version(api, partyId));
    const closed = await api.getFillingSite(ref);
    expect(closed.status).toBe('Closed');
    expect(closed.closedBy).toBe('prueba');
    expect(closed.zones.every((zone) => zone.status === 'Inactive')).toBe(true);
    await expectProblem(api.changeFillingSite(ref, site(), await version(api, partyId)), 409, 'filling_site.closed');
  });

  it('If-Match con una versión vieja es 412', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    await expectProblem(api.openFillingSite(partyId, establishmentId, open(), (await version(api, partyId)) - 1), 412, 'precondition.failed');
  });

  it('cerrar el establecimiento cierra sus lugares en la misma escritura (INV-PTY-22)', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    await api.closeEstablishment(partyId, establishmentId, await version(api, partyId));
    const sites = await api.listFillingSites(partyId, establishmentId, null);
    expect(sites.every((item) => item.status === 'Closed')).toBe(true);
    await expectProblem(api.openFillingSite(partyId, establishmentId, open(), await version(api, partyId)), 409, 'filling_site.establishment_closed');
  });
});

describe('IMO admitidos del lugar (API-MDM-002 0.26.0 §5.10)', () => {
  it('la siembra: un lugar con 3 y 8, otro que admite cualquier IMO y uno que conserva 5.2 ya desactivado', async () => {
    const store = new MdmMockStore();
    const api = gateway(null, store);
    const piscos = plant(store, 'PISCOS-DEL-SUR', 'ICA');
    expect((await api.listFillingSites(piscos.partyId, piscos.establishmentId, null))[0]).toMatchObject({ code: 'BODEGA-DESPACHO', acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['3', '8'] });
    const pasco = plant(store, 'CONCENTRADOS-DEL-CENTRO', 'PLANTA-PASCO');
    expect((await api.listFillingSites(pasco.partyId, pasco.establishmentId, 'active'))[0]).toMatchObject({ acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: [] });
    const piura = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const sites = await api.listFillingSites(piura.partyId, piura.establishmentId, null);
    expect(sites.map((item) => [item.code, item.acceptedDangerousGoodsCodes])).toEqual([
      ['PACKING-1', []],
      ['PATIO-NORTE', ['5.1', '5.2']],
    ]);
    expect(store.dangerousGoodsDivisions.get('5.2')?.status).toBe('Inactive');
  });

  it('F-03: guarda la lista sin repetir y ordenada; sin la marca, 422 not_accepted; desconocido e inactivo, 422', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const created = await api.openFillingSite(partyId, establishmentId, open({ acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['8', ' 3 ', '8'] }), await version(api, partyId));
    expect((await api.getFillingSite({ partyId, establishmentId, fillingSiteId: created.id })).acceptedDangerousGoodsCodes).toEqual(['3', '8']);
    const v = await version(api, partyId);
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, open({ code: 'X1', acceptedDangerousGoodsCodes: ['3'] }), v))).toMatchObject({
      status: 422,
      code: 'filling_site.dangerous_goods_not_accepted',
      errors: { acceptedDangerousGoodsCodes: ['filling_site.dangerous_goods_not_accepted'] },
    });
    await expectProblem(api.openFillingSite(partyId, establishmentId, open({ code: 'X1', acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['2.7'] }), v), 422, 'filling_site.dangerous_goods_unknown');
    await expectProblem(api.openFillingSite(partyId, establishmentId, open({ code: 'X1', acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['5.2'] }), v), 422, 'filling_site.dangerous_goods_inactive');
    await expectProblem(api.openFillingSite(partyId, establishmentId, open({ code: 'X1', acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: [''] }), v), 400, 'validation.failed');
  });

  it('F-04: conserva un IMO ya desactivado que el lugar tenía; añadir uno inactivo es 422; sin la lista, queda vacía', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const patio = (await api.listFillingSites(partyId, establishmentId, null)).find((item) => item.code === 'PATIO-NORTE');
    if (patio === undefined) throw new Error('Falta la semilla');
    const ref: FillingSiteRef = { partyId, establishmentId, fillingSiteId: patio.id };
    const keep = site({ name: patio.name, kindCode: patio.kindCode, acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['5.2', '5.1', '3'] });
    await api.changeFillingSite(ref, keep, await version(api, partyId));
    expect((await api.getFillingSite(ref)).acceptedDangerousGoodsCodes).toEqual(['3', '5.1', '5.2']);
    await expectProblem(api.changeFillingSite(ref, { ...keep, acceptedDangerousGoodsCodes: ['7'] }, await version(api, partyId)), 422, 'filling_site.dangerous_goods_inactive');
    await api.changeFillingSite(ref, site({ name: patio.name, kindCode: patio.kindCode, acceptsDangerousGoods: true }), await version(api, partyId));
    expect((await api.getFillingSite(ref)).acceptedDangerousGoodsCodes).toEqual([]);
  });
});

describe('F-08 a F-11: zonas', () => {
  it('añade una zona, no repite su código y no supera la capacidad del lugar (422)', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const [packing] = await api.listFillingSites(partyId, establishmentId, 'active');
    if (packing === undefined) throw new Error('sin lugar');
    const ref: FillingSiteRef = { partyId, establishmentId, fillingSiteId: packing.id };
    await api.addFillingZone(ref, { code: 'd', name: 'Andén D', maxSimultaneousContainers: 1, observations: null }, await version(api, partyId));
    await expectProblem(api.addFillingZone(ref, { code: 'A', name: 'Otro', maxSimultaneousContainers: null, observations: null }, await version(api, partyId)), 409, 'filling_zone.code_not_unique');
    await expectProblem(api.addFillingZone(ref, { code: 'E', name: 'Grande', maxSimultaneousContainers: 9, observations: null }, await version(api, partyId)), 422, 'filling_zone.capacity_exceeds_site');
    expect((await api.getFillingSite(ref)).zones.map((zone) => zone.code)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('desactiva y reactiva una zona; dos veces es 409', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const [packing] = await api.listFillingSites(partyId, establishmentId, 'active');
    const zone = packing?.zones.find((item) => item.code === 'C');
    if (packing === undefined || zone === undefined) throw new Error('sin zona');
    const ref = { partyId, establishmentId, fillingSiteId: packing.id, zoneId: zone.id };
    await expectProblem(api.deactivateFillingZone(ref, await version(api, partyId)), 409, 'filling_zone.already_inactive');
    await api.reactivateFillingZone(ref, await version(api, partyId));
    await api.changeFillingZone(ref, { name: 'Andén C renovado', maxSimultaneousContainers: 1, observations: null }, await version(api, partyId));
    expect((await api.getFillingSite(ref)).zones.find((item) => item.id === zone.id)).toMatchObject({ name: 'Andén C renovado', status: 'Active' });
  });

  it('F-11: una zona que ya no cabe en el lugar no vuelve (422), y con el socio suspendido tampoco (409)', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    const [packing] = await api.listFillingSites(partyId, establishmentId, 'active');
    const site = store.fillingSites.get(packing?.id ?? '');
    const zone = site?.zones.find((item) => item.code === 'C');
    if (site === undefined || zone === undefined) throw new Error('sin zona');
    const ref = { partyId, establishmentId, fillingSiteId: site.id, zoneId: zone.id };
    site.maxSimultaneousContainers = 4;
    zone.maxSimultaneousContainers = 5;
    await expectProblem(api.reactivateFillingZone(ref, await version(api, partyId)), 422, 'filling_zone.capacity_exceeds_site');
    zone.maxSimultaneousContainers = 4;
    await api.suspendParty(partyId, { reason: null }, await version(api, partyId));
    await expectProblem(api.reactivateFillingZone(ref, await version(api, partyId)), 409, 'party.not_active');
  });
});

describe('F-12 a F-14: consultas transversales', () => {
  it('F-12 exige partyId o code (422 validation.filter_required) y busca por prefijo sin Party', async () => {
    const api = gateway();
    await expectProblem(api.searchFillingSites({ partyId: null, code: null, establishmentId: null, status: null, limit: 20, cursor: null }), 422, 'validation.filter_required');
    const page = await api.searchFillingSites({ partyId: null, code: 'cancha', establishmentId: null, status: null, limit: 20, cursor: null });
    expect(page.items.map((item) => item.code)).toEqual(['CANCHA-ANTIGUA', 'CANCHA-EMBARQUE']);
  });

  it('F-12 con partyId y code es exacto y pagina por cursor', async () => {
    const store = new MdmMockStore();
    const { partyId } = plant(store, 'CONCENTRADOS-DEL-CENTRO', 'PLANTA-PASCO');
    const api = gateway(null, store);
    expect((await api.searchFillingSites({ partyId, code: 'CANCHA', establishmentId: null, status: null, limit: 20, cursor: null })).items).toEqual([]);
    const first = await api.searchFillingSites({ partyId, code: null, establishmentId: null, status: null, limit: 1, cursor: null });
    expect(first.hasMore).toBe(true);
    const second = await api.searchFillingSites({ partyId, code: null, establishmentId: null, status: null, limit: 1, cursor: first.nextCursor });
    expect([...first.items, ...second.items].map((item) => item.code)).toEqual(['CANCHA-ANTIGUA', 'CANCHA-EMBARQUE']);
  });

  it('F-13 omite lo que no existe y rechaza más de 50 ids (400)', async () => {
    const api = gateway();
    const ids = ['f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000999'];
    expect((await api.getFillingSitesBatch(ids)).items.map((item) => item.code)).toEqual(['PACKING-1']);
    const many = Array.from({ length: 51 }, (_, index) => `f1000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
    expect(await problemOf(api.getFillingSitesBatch(many))).toEqual({ status: 400, code: 'validation.failed', errors: { ids: ['validation.too_many_ids'] } });
  });

  it('F-14 encuentra los lugares por el lugar de Geografía del establecimiento y 404 si no existe', async () => {
    const store = new MdmMockStore();
    const { partyId } = plant(store, 'PISCOS-DEL-SUR', 'ICA');
    const geoPlaceId = store.parties.get(partyId)?.establishments[0]?.address.geoPlaceId ?? null;
    if (geoPlaceId === null) throw new Error('sin lugar');
    const api = gateway(null, store);
    expect((await api.listFillingSitesByPlace(geoPlaceId, { limit: 20, cursor: null })).items.map((item) => item.code)).toEqual(['BODEGA-DESPACHO']);
    await expectProblem(api.listFillingSitesByPlace('00000000-0000-4000-8000-000000000000', { limit: 20, cursor: null }), 404, 'common.not_found');
  });
});

describe('autorización supuesta (party.maintain, G-622)', () => {
  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'])('%s lee pero no escribe lugares (403)', async (role) => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(role, store);
    expect(await api.listFillingSites(partyId, establishmentId, null)).toHaveLength(2);
    await expectProblem(api.openFillingSite(partyId, establishmentId, open(), await version(api, partyId)), 403, 'auth.forbidden');
  });

  it.each<MdmRole>(['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'])('%s mantiene lugares y zonas, incluido el cierre', async (role) => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(role, store);
    const created = await api.openFillingSite(partyId, establishmentId, open(), await version(api, partyId));
    const ref = { partyId, establishmentId, fillingSiteId: created.id };
    await api.addFillingZone(ref, { code: 'A', name: 'Andén A', maxSimultaneousContainers: null, observations: null }, await version(api, partyId));
    await api.closeFillingSite(ref, await version(api, partyId));
    expect((await api.getFillingSite(ref)).status).toBe('Closed');
  });

  it('cuerpo estricto: un campo no declarado (también dentro de location) es 400', async () => {
    const store = new MdmMockStore();
    const { partyId, establishmentId } = plant(store, 'AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const api = gateway(null, store);
    // Aserción justificada: la prueba envía a propósito un campo que el contrato no declara.
    const body = open({ location: { latitude: 0, longitude: 0, geofenceRadiusMeters: null, altitude: 3 } as unknown as FillingSiteInput['location'] });
    expect(await problemOf(api.openFillingSite(partyId, establishmentId, body, await version(api, partyId)))).toEqual({
      status: 400,
      code: 'validation.failed',
      errors: { 'location.altitude': ['validation.field_not_allowed'] },
    });
  });
});
