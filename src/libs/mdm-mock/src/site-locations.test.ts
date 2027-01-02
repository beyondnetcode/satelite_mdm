import { hasProblemCode, type MdmErrorCode, type RegisterSiteLocationRequest, type SiteLocationInput } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { MdmMockStore, MockMdmGateway } from './index.ts';

const INPUT: SiteLocationInput = {
  name: 'Patio norte',
  locationTypeCode: 'CONTAINER_YARD',
  countryCode: 'PE',
  geoPlaceId: null,
  address: null,
  point: { latitude: -11.95, longitude: -77.12, elevationMeters: null, precision: 'Exact', source: 'Manual', sourceCode: null, capturedAt: null },
  parentLocationId: null,
  validFrom: null,
  validTo: null,
};

function setup() {
  const store = new MdmMockStore();
  const gateway = new MockMdmGateway({ store, latencyMs: 0 });
  const siteOf = (code: string) => {
    const site = [...store.siteLocations.values()].find((item) => item.code === code);
    if (site === undefined) throw new Error(`Falta ${code}`);
    return site;
  };
  const register = (fields: Partial<RegisterSiteLocationRequest> = {}) => gateway.registerSiteLocation({ ...INPUT, code: 'PATIO-NORTE', ...fields });
  return { store, gateway, siteOf, register };
}

async function expectCode(action: Promise<unknown>, code: MdmErrorCode): Promise<void> {
  const error: unknown = await action.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(hasProblemCode(error, code), `${code}: ${String(error)}`).toBe(true);
}

describe('Ubicaciones del simulador, con las reglas de mdm-api (API-MDM-007)', () => {
  it('registra con el código normalizado; repetido, 409', async () => {
    const { gateway, register } = setup();
    const { id } = await register({ code: ' patio-norte ' });
    await expect(gateway.getSiteLocation(id)).resolves.toMatchObject({ code: 'PATIO-NORTE', version: 1, isUsable: true });
    await expectCode(register(), 'location.code_not_unique');
  });

  it('exige decir dónde está, y un tipo y un padre que existan', async () => {
    const { register } = setup();
    await expectCode(register({ point: null }), 'validation.failed');
    await expectCode(register({ locationTypeCode: 'NADA' }), 'location.type_unknown');
    await expectCode(register({ parentLocationId: '00000000-0000-4000-8000-000000000000' }), 'location.parent_not_found');
  });

  it('el país no cambia, la dirección no se quita y no hay ciclos', async () => {
    const { gateway, siteOf, register } = setup();
    const { id: child } = await register({ parentLocationId: siteOf('ALM-LURIN').id });
    const parent = await gateway.getSiteLocation(siteOf('ALM-LURIN').id);
    const same: SiteLocationInput = { ...INPUT, name: parent.name, geoPlaceId: parent.geoPlaceId, address: parent.address === null ? null : { line1: parent.address.line1, line2: null, localityText: null, administrativeAreaText: null, postalCode: null, reference: null } };
    await expectCode(gateway.changeSiteLocation(parent.id, { ...same, countryCode: 'CL', geoPlaceId: null }, parent.version), 'location.country_immutable');
    await expectCode(gateway.changeSiteLocation(parent.id, { ...same, address: null }, parent.version), 'location.address_cannot_be_removed');
    await expectCode(gateway.changeSiteLocation(parent.id, { ...same, parentLocationId: child }, parent.version), 'location.parent_cycle');
    await expectCode(gateway.changeSiteLocation(parent.id, same, 99), 'precondition.failed');
  });

  it('propone puntos sin guardar nada, y el elegido conserva su fuente y su licencia (LO-12)', async () => {
    const { store, gateway, register } = setup();
    const before = store.siteLocations.size;
    const address = { line1: 'Av. Argentina 100', localityText: null, administrativeAreaText: null, postalCode: null };
    const { items, license } = await gateway.proposeSiteLocationPoints({ countryCode: 'PE', geoPlaceId: null, address });
    expect(items.map((item) => item.precision)).toEqual(['Address', 'Locality']);
    expect(store.siteLocations.size).toBe(before);
    await expect(gateway.proposeSiteLocationPoints({ countryCode: 'EC', geoPlaceId: null, address })).resolves.toMatchObject({ items: [] });
    await expectCode(gateway.proposeSiteLocationPoints({ countryCode: 'PE', geoPlaceId: null, address: { ...address, line1: ' ' } }), 'validation.failed');

    const point = { latitude: -12.05, longitude: -77.04, elevationMeters: null, precision: 'Address', source: 'Geocoded', sourceCode: license.sourceCode, capturedAt: null } as const;
    const { id } = await register({ point });
    await expect(gateway.getSiteLocation(id)).resolves.toMatchObject({ point: { source: 'Geocoded', sourceCode: license.sourceCode, license } });
    await expectCode(register({ code: 'B', point: { ...point, sourceCode: null } }), 'validation.failed');
    await expectCode(register({ code: 'B', point: { ...point, source: 'Manual' } }), 'validation.failed');
    await expectCode(register({ code: 'B', point: { ...point, sourceCode: 'OTRA' } }), 'location.point_source_not_storable');
  });

  it('al cambiar la dirección quita el punto geocodificado para la anterior (G-766)', async () => {
    const { gateway, register, siteOf } = setup();
    const lines = { line1: 'Av. Argentina 100', line2: null, localityText: null, administrativeAreaText: null, postalCode: null, reference: null };
    const { geoPlaceId } = await gateway.getSiteLocation(siteOf('ALM-LURIN').id);
    const body = { ...INPUT, geoPlaceId, address: lines, point: { latitude: -12.05, longitude: -77.04, elevationMeters: null, precision: 'Address', source: 'Geocoded', sourceCode: 'SIMULADOR', capturedAt: '2026-01-01T00:00:00Z' } } as const;
    const { id } = await register(body);

    await gateway.changeSiteLocation(id, { ...body, address: { ...lines, reference: 'Puerta 3' } }, 1);
    await expect(gateway.getSiteLocation(id)).resolves.toMatchObject({ point: { source: 'Geocoded' } });
    await gateway.changeSiteLocation(id, { ...body, address: { ...lines, line1: 'Av. Argentina 200' } }, 2);
    await expect(gateway.getSiteLocation(id)).resolves.toMatchObject({ point: null });
  });

  it('un identificador vigente no vale para dos ubicaciones; terminado, sí', async () => {
    const { gateway, siteOf, register } = setup();
    const { id } = await register();
    const gln = { scheme: 'GLN', value: '7750000000014', externalSystemId: null, validFrom: '2026-11-01', validTo: null } as const;
    await expectCode(gateway.addSiteLocationIdentifier(id, gln, 1), 'location.identifier.duplicate');
    await expectCode(gateway.addSiteLocationIdentifier(id, { ...gln, value: '7750000000018' }, 1), 'validation.failed');
    await expectCode(gateway.addSiteLocationIdentifier(id, { ...gln, scheme: 'ERP' }, 1), 'validation.failed');
    const { id: locationId, version, identifiers } = siteOf('ALM-LURIN');
    const ref = { locationId, identifierId: identifiers[0]?.identifierId ?? '' };
    await gateway.endSiteLocationIdentifier(ref, { validTo: '2026-10-31', reason: null }, version);
    await expectCode(gateway.endSiteLocationIdentifier(ref, { validTo: '2026-10-31', reason: null }, version + 1), 'location.identifier.already_ended');
    await expect(gateway.addSiteLocationIdentifier(id, gln, 1)).resolves.toMatchObject({ version: 2 });
  });

  it('el código de un ERP es de un sistema del catálogo, activo y que admite referencias', async () => {
    const { store, gateway, register } = setup();
    const { id } = await register();
    const erp = store.externalSystems.get('ERP');
    if (erp === undefined) throw new Error('Falta ERP');
    const plant = { scheme: 'ERP', value: 'PLT-1', externalSystemId: erp.id, validFrom: null, validTo: null } as const;
    await expectCode(gateway.addSiteLocationIdentifier(id, { ...plant, externalSystemId: '00000000-0000-4000-8000-000000000000' }, 1), 'external_reference.system_unknown');
    erp.acceptsReferences = false;
    await expectCode(gateway.addSiteLocationIdentifier(id, plant, 1), 'external_reference.system_not_referenceable');
    erp.isActive = false;
    await expectCode(gateway.addSiteLocationIdentifier(id, plant, 1), 'external_reference.system_inactive');
    Object.assign(erp, { isActive: true, acceptsReferences: true });
    await expect(gateway.addSiteLocationIdentifier(id, plant, 1)).resolves.toMatchObject({ version: 2 });
  });

  it('una inactiva no admite usos nuevos y la conserva quien ya la usa', async () => {
    const { store, gateway, siteOf } = setup();
    const site = siteOf('ALM-LURIN');
    await gateway.deactivateSiteLocation(site.id, { reason: null }, site.version);
    await expectCode(gateway.deactivateSiteLocation(site.id, { reason: null }, site.version), 'location.already_inactive');
    const party = [...store.parties.values()].find((item) => item.code === 'ALMACENES-PACIFICO-SUR');
    const used = party?.establishments.find((item) => item.code === 'LURIN');
    if (party === undefined || used === undefined) throw new Error('Falta LURIN');
    const input = { kindCode: used.kindCode, name: 'Lurín', taxEstablishmentCode: null, isPrincipal: false } as const;
    await expect(gateway.changeEstablishment(party.id, used.id, { ...input, locationId: site.id }, party.version)).resolves.toMatchObject({ version: party.version + 1 });
    await expectCode(gateway.openEstablishment(party.id, { ...input, code: 'OTRO', locationId: site.id }, party.version), 'establishment.location_not_usable');
    const address = { line1: 'Otra 1', line2: null, geoPlaceId: null, ubigeo: null, department: null, province: null, district: null, postalCode: null, countryCode: 'PE', reference: null };
    await expectCode(gateway.changeEstablishment(party.id, used.id, { ...input, address }, party.version), 'establishment.location_required');
  });

  it('sin dirección no sirve para un establecimiento', async () => {
    const { store, gateway, register } = setup();
    const { id } = await register();
    const party = [...store.parties.values()].find((item) => item.code === 'ALMACENES-PACIFICO-SUR');
    if (party === undefined) throw new Error('Falta la empresa');
    const request = { code: 'NORTE', kindCode: 'BRANCH', name: 'Norte', taxEstablishmentCode: null, isPrincipal: false, locationId: id };
    await expectCode(gateway.openEstablishment(party.id, request, party.version), 'establishment.location_without_address');
    await expectCode(gateway.openEstablishment(party.id, { ...request, locationId: '00000000-0000-4000-8000-000000000000' }, party.version), 'establishment.location_not_found');
  });

  it('parecidas: por nombre, dirección o punto, primero la que más coincide', async () => {
    const { gateway, siteOf } = setup();
    const site = siteOf('ALM-LURIN');
    const none = { countryCode: 'PE', name: null, geoPlaceId: null, line1: null, point: null, excludeId: null };
    const { items, hasMore } = await gateway.findSimilarSiteLocations({ ...none, name: 'almacen lurin', geoPlaceId: site.geoPlaceId, line1: 'antigua panamericana sur KM 0' });
    expect(hasMore).toBe(false);
    expect(items[0]).toMatchObject({ location: { code: 'ALM-LURIN' }, matchedBy: ['NAME', 'ADDRESS'] });
    await expect(gateway.findSimilarSiteLocations({ ...none, point: { latitude: -12.2745, longitude: -76.867 } })).resolves.toMatchObject({ items: [{ matchedBy: ['POINT'] }] });
    await expectCode(gateway.findSimilarSiteLocations(none), 'validation.failed');
  });

  it('parecidas: muchas vecinas en el mismo punto no ocultan la más cercana ni la del mismo nombre', async () => {
    const { gateway, register } = setup();
    const at = (latitude: number) => ({ ...INPUT.point!, latitude, longitude: -72.5 });
    for (let i = 0; i < 12; i += 1) await register({ code: `A-${String(i).padStart(2, '0')}`, name: `Vecina ${i}`, point: at(-16.4995) });
    await register({ code: 'Y-CERCA', name: 'Otra', point: at(-16.5) });
    await register({ code: 'Z-LEJOS', name: 'Almacén único', point: at(-15.5) });
    const query = { countryCode: 'PE', name: 'almacen unico', geoPlaceId: null, line1: null, point: { latitude: -16.5, longitude: -72.5 }, excludeId: null };
    const { items, hasMore } = await gateway.findSimilarSiteLocations(query);
    expect(hasMore).toBe(true);
    expect(items.map((item) => item.location.code)).toEqual(['Z-LEJOS', 'Y-CERCA', 'A-00', 'A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06', 'A-07']);
  });

  it('la lista exige un filtro y busca por identificador', async () => {
    const { gateway } = setup();
    const none = { search: null, locationTypeCode: null, countryCode: null, geoPlaceId: null, status: null, identifier: null, limit: 50, cursor: null };
    await expectCode(gateway.listSiteLocations(none), 'validation.filter_required');
    await expect(gateway.listSiteLocations({ ...none, identifier: { scheme: 'GLN', value: '7750000000014' } })).resolves.toMatchObject({ items: [{ code: 'ALM-LURIN' }], hasMore: false });
  });
});
