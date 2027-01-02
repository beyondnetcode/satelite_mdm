import { describe, expect, it } from 'vitest';
import {
  EMPTY_PLACE_CURSOR_QUERY,
  EMPTY_PLACE_QUERY,
  parsePlace,
  parsePlaceCursorPage,
  type CorrespondenceQuery,
  type PlaceQuery,
  type TradeLocationQuery,
} from '@mdm/contracts';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

const PROVINCE_ID = '90000000-0000-4000-8000-000000000003';
const PORT_ID = '90000000-0000-4000-8000-000000000006';
const FIJI = { alpha2: 'FJ', alpha3: 'FJI', numeric: '242', officialName: 'Fiyi', englishName: null, validFrom: null, sourceCode: 'ISO', sourceVersion: null };

function gateway(store = new MdmMockStore()) {
  return new MockMdmGateway({ store, clock: fixedClock('2026-10-26'), actor: 'geo.test' });
}

function placeQuery(overrides: Partial<PlaceQuery> = {}): PlaceQuery {
  return { ...EMPTY_PLACE_QUERY, ...overrides };
}

describe('MockMdmGateway — geografía', () => {
  it('lee países, ficha, escalera y resolución con jerarquía completa', async () => {
    const mock = gateway();
    const countries = await mock.listCountries({ status: null, search: null });
    // Perú con su escalera y los demás países de las sedes y esquemas de ejemplo, sin escalera declarada.
    expect(countries.items.map((country) => country.alpha2)).toEqual(['AR', 'BO', 'BR', 'CL', 'CN', 'CO', 'EC', 'US', 'PE']);
    expect(countries.items).toHaveLength(9);
    expect(countries.items.find((country) => country.alpha2 === 'CL')).toMatchObject({ officialName: 'Chile', levelCount: 0, status: 'Active' });
    expect(countries.items.find((country) => country.alpha2 === 'PE')).toMatchObject({ officialName: 'Perú', levelCount: 3 });
    expect(await mock.getAddressFormat('PE')).toMatchObject({ isGeneric: false, requiredFields: ['line1', 'locality'], labels: { locality: 'Distrito' }, version: 1 });
    expect(await mock.getAddressFormat('CL')).toMatchObject({ isGeneric: true, requiredFields: ['line1'], version: 0 });
    await expect(mock.getAddressFormat('ZZ')).rejects.toMatchObject({ problem: { status: 404 } });
    await expect(mock.getTerritorialSchema('CL')).rejects.toMatchObject({ problem: { status: 404, code: 'geo.country.schema_not_declared' } });
    expect((await mock.getCountry('PE')).territorialSchema).toMatchObject({ declared: true, levelCount: 3 });
    expect((await mock.getTerritorialSchema('PE')).levels[2]).toMatchObject({ localLabel: 'Distrito', placeCount: 1874 });
    const place = await mock.getPlace('90000000-0000-4000-8000-000000000004');
    expect(place.displayPath).toBe('Miraflores › Lima › Lima › Perú');
    expect(place.path).toBe('PE/15/1501/150122');
    const resolved = await mock.resolvePlace({ scheme: 'UBIGEO-INEI', value: '1501', asOf: null });
    expect(resolved.place.id).toBe(PROVINCE_ID);
    expect(resolved.resolution.matchedCode.isCurrent).toBe(true);
  });

  it('filtra, normaliza y pagina búsquedas; limita los barridos amplios', async () => {
    const mock = gateway();
    const page = await mock.searchPlaces(placeQuery({ name: 'lima', countryCode: 'PE', page: 1, pageSize: 1 }));
    expect(page.totalCount).toBe(5);
    expect(page.items).toHaveLength(1);
    expect(page.totalPages).toBe(5);
    expect(page.items[0]?.officialName).toBe('Lima');
    await expect(mock.searchPlaces(placeQuery({ name: 'ima', nameMatch: 'contains' }))).rejects.toMatchObject({
      problem: { code: 'validation.search_too_broad', status: 400 },
    });
    await expect(mock.searchPlaces(placeQuery({ page: 0 }))).rejects.toMatchObject({
      problem: { code: 'validation.failed', status: 400 },
    });
  });

  it('devuelve errores contractuales para recursos, escalera y resolución ambiguos o ausentes', async () => {
    const mock = gateway();
    await expect(mock.getCountry('XX')).rejects.toMatchObject({ problem: { code: 'common.not_found', status: 404 } });
    await expect(mock.resolvePlace({ scheme: null, value: 'no-existe', asOf: null })).rejects.toMatchObject({
      problem: { code: 'common.not_found', status: 404 },
    });
    mock.store.geoCountries.get('PE')!.schema = null;
    await expect(mock.getTerritorialSchema('PE')).rejects.toMatchObject({
      problem: { code: 'geo.country.schema_not_declared', status: 404 },
    });
  });

  it('registra cualquier país con escalera opcional y permite construir su árbol después', async () => {
    const mock = new MockMdmGateway({
      store: new MdmMockStore(),
      clock: fixedClock('2026-10-26'),
      actor: 'geo.responsable',
      role: 'RESPONSABLE_MDM',
    });
    const country = await mock.registerCountry({
      alpha2: 'FJ',
      alpha3: 'FJI',
      numeric: '242',
      officialName: 'Fiyi',
      englishName: 'Fiji',
      validFrom: null,
      sourceCode: 'ISO',
      sourceVersion: 'demo',
    });
    expect((await mock.getCountry('FJ')).territorialSchema).toMatchObject({
      declared: false,
      levelCount: 0,
    });
    expect(await mock.getPlace(country.id)).toMatchObject({
      type: 'Country',
      canonicalCode: { schemeCode: 'ISO-3166-1-A2', value: 'FJ' },
    });
    await mock.declareTerritorialSchema('FJ', {
      levels: [{
        order: 1,
        canonicalLabel: 'ADM1',
        localLabel: 'División',
        canonicalSchemeCode: 'ISO-3166-2',
        isAddressLevel: true,
      }],
      usesPostalCode: false,
      postalCodePattern: null,
    });
    const division = await mock.registerPlace({
      type: 'AdministrativeDivision',
      parentId: country.id,
      canonicalCode: { schemeCode: 'ISO-3166-2', value: 'FJ-C' },
      officialName: 'División Central',
      languageCode: 'es',
      validFrom: null,
      sourceCode: 'ISO',
      sourceVersion: 'demo',
    });
    expect(await mock.getPlace(division.id)).toMatchObject({
      levelLabel: 'División',
      displayPath: 'División Central › Fiyi',
    });
    await expect(mock.registerCountry({
      alpha2: 'FJ',
      alpha3: 'FJI',
      numeric: '242',
      officialName: 'Fiyi repetido',
      englishName: null,
      validFrom: null,
      sourceCode: 'ISO',
      sourceVersion: null,
    })).rejects.toMatchObject({ problem: { code: 'geo.code.duplicate', status: 409 } });
  });

  it('no deja al analista registrar países: es del responsable (D-116)', async () => {
    const analyst = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-26'), role: 'ANALISTA_DATOS_MAESTROS' });
    await expect(analyst.registerCountry(FIJI)).rejects.toMatchObject({ problem: { status: 403, code: 'auth.forbidden' } });
  });

  it('el responsable de Geografía registra países', async () => {
    const owner = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-26'), role: 'RESPONSABLE_GEOGRAFIA' });
    const created = await owner.registerCountry(FIJI);
    expect((await owner.getCountry('FJ')).placeId).toBe(created.id);
  });

  it('registra una localidad sin código canónico con el segmento de su nombre (D-1044)', async () => {
    const mock = gateway();
    const locality = (officialName: string, parentId = '90000000-0000-4000-8000-000000000004') => mock.registerPlace({
      type: 'Locality',
      parentId,
      canonicalCode: null,
      officialName,
      languageCode: 'es',
      validFrom: null,
      sourceCode: 'ORG',
      sourceVersion: null,
    });
    const created = await locality('Asentamiento de prueba');
    const place = await mock.getPlace(created.id);
    expect(place).toMatchObject({
      type: 'Locality',
      level: null,
      levelLabel: null,
      canonicalCode: null,
      displayPath: 'Asentamiento de prueba › Miraflores › Lima › Lima › Perú',
      path: 'PE/15/1501/150122/ASENTAMIENTO-DE-PRUEBA',
    });
    expect(parsePlace(place, '$')).toMatchObject({ ok: true });

    // Mismo nombre normalizado bajo el mismo padre: 409; otro nombre con el mismo segmento: sufijo -2.
    await expect(locality('ASENTAMIENTO  DE PRUEBA')).rejects.toMatchObject({ problem: { status: 409, code: 'geo.place.name_duplicate' } });
    const sibling = await locality('Asentamiento-de-prueba');
    expect((await mock.getPlace(sibling.id)).path).toBe('PE/15/1501/150122/ASENTAMIENTO-DE-PRUEBA-2');
    // Una localidad no cuelga de otra ni lleva código canónico.
    await expect(locality('Barrio', created.id)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.place.parent_level_invalid' } });
    await expect(mock.registerPlace({
      type: 'Locality',
      parentId: '90000000-0000-4000-8000-000000000004',
      canonicalCode: { schemeCode: 'MDM-INTERNAL', value: 'X' },
      officialName: 'Otra',
      languageCode: 'es',
      validFrom: null,
      sourceCode: 'ORG',
      sourceVersion: null,
    })).rejects.toMatchObject({ problem: { status: 422, code: 'geo.scheme.not_applicable' } });
  });

  it('la semilla trae una localidad sin código bajo Carabayllo (D-1044)', async () => {
    const page = await gateway().searchPlaces({ ...EMPTY_PLACE_QUERY, name: 'Punchauca' });
    expect(page.items).toEqual([expect.objectContaining({ type: 'Locality', canonicalCode: null, path: 'PE/15/1501/150106/PUNCHAUCA' })]);
  });

  it('bajo un padre desactivado, primero se dice lo que el valor no admite y después su estado (D-117)', async () => {
    const mock = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-26'), role: 'RESPONSABLE_MDM' });
    const common = { languageCode: 'es', validFrom: null, sourceCode: 'ORG', sourceVersion: null, officialName: 'Lugar de prueba' };
    const parent = await mock.registerPlace({ ...common, type: 'AdministrativeDivision', parentId: PROVINCE_ID, canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150198' } });
    await mock.deactivatePlace(parent.id, { reason: null }, 1);
    const inside = { ...common, type: 'AdministrativeDivision' as const, parentId: parent.id, canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '15019801' } };
    await expect(mock.registerPlace(inside)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.place.parent_level_invalid' } });
    await expect(mock.registerPlace({ ...common, type: 'Locality', parentId: parent.id, canonicalCode: null })).rejects.toMatchObject({ problem: { status: 409, code: 'geo.place.parent_inactive' } });
    const port = { parentId: parent.id, officialName: 'Puerto', nameWithoutDiacritics: null, geoReference: null, functions: ['SEAPORT' as const], uneceStatus: 'RQ' as const, uneceStatusDate: '2026-10-01', iataCode: null, sourceCode: 'UNECE', sourceVersion: null, reason: 'Prueba' };
    await expect(mock.registerTradeLocation({ ...port, unLocode: 'CLZZZ' })).rejects.toMatchObject({ problem: { status: 422, code: 'geo.code.country_mismatch' } });
    await expect(mock.registerTradeLocation({ ...port, unLocode: 'PEZZZ' })).rejects.toMatchObject({ problem: { status: 409, code: 'geo.place.parent_inactive' } });
  });

  it('un lugar no se reactiva mientras lo que lo contiene sigue desactivado (D-117)', async () => {
    const mock = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-26'), role: 'ANALISTA_DATOS_MAESTROS' });
    const common = { languageCode: 'es', validFrom: null, sourceCode: 'ORG', sourceVersion: null };
    const district = await mock.registerPlace({ ...common, type: 'AdministrativeDivision', parentId: PROVINCE_ID, canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150198' }, officialName: 'Distrito' });
    const inside = await mock.registerPlace({ ...common, type: 'Locality', parentId: district.id, canonicalCode: null, officialName: 'Anexo' });
    await mock.deactivatePlace(inside.id, { reason: null }, 1);
    await mock.deactivatePlace(district.id, { reason: null }, 1);
    await expect(mock.reactivatePlace(inside.id, { reason: null }, 2)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.place.parent_inactive' } });
    await mock.reactivatePlace(district.id, { reason: null }, 2);
    expect((await mock.reactivatePlace(inside.id, { reason: null }, 2)).version).toBe(3);
  });

  it('aplica If-Match, incrementa versión y conserva auditoría en escrituras del lugar', async () => {
    let today = '2026-10-25';
    const mock = new MockMdmGateway({
      store: new MdmMockStore(),
      clock: { today: () => today, now: () => `${today}T15:00:00.000+00:00` },
      actor: 'geo.test',
      role: 'ANALISTA_DATOS_MAESTROS',
    });
    const request = {
      type: 'AdministrativeDivision',
      parentId: PROVINCE_ID,
      canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150199' },
      officialName: 'Distrito de prueba',
      languageCode: null,
      validFrom: null,
      sourceCode: 'INEI',
      sourceVersion: 'demo',
    } as const;
    const created = await mock.registerPlace(request);
    expect(created.version).toBe(1);
    today = '2026-10-26';
    const nameChanged = await mock.correctOfficialName(created.id, {
      languageCode: 'es',
      officialName: 'Distrito de prueba corregido',
      reason: 'Corrección de demostración',
    }, created.version);
    expect(nameChanged.version).toBe(2);
    const record = await mock.getPlace(created.id);
    expect(record).toMatchObject({ version: 2, officialName: 'Distrito de prueba corregido', updatedBy: 'geo.test' });
    await expect(mock.deactivatePlace(created.id, { reason: 'Baja' }, 1)).rejects.toMatchObject({
      problem: { code: 'precondition.failed', status: 412 },
    });
    const inactive = await mock.deactivatePlace(created.id, { reason: 'Baja' }, 2);
    expect(inactive.version).toBe(3);
    const active = await mock.reactivatePlace(created.id, { reason: 'Reactivación' }, 3);
    expect(active.version).toBe(4);
    const historicalName = await mock.searchPlaces(placeQuery({ name: 'Distrito de prueba', countryCode: 'PE', asOf: '2026-10-25' }));
    expect(historicalName.items.some((item) => item.id === created.id)).toBe(true);

    const consultant = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-26'), role: 'CONSULTOR' });
    await expect(consultant.registerPlace(request)).rejects.toMatchObject({
      problem: { status: 403, code: 'auth.forbidden' },
    });
  });

  it('mantiene la versión independiente de la escalera y protege niveles ya utilizados', async () => {
    const mock = gateway();
    const schema = {
      levels: [
        { order: 1, canonicalLabel: 'ADM1' as const, localLabel: 'Departamento', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: false },
        { order: 2, canonicalLabel: 'ADM2' as const, localLabel: 'Provincia', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: false },
        { order: 3, canonicalLabel: 'ADM3' as const, localLabel: 'Distrito', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: true },
      ],
      usesPostalCode: true,
      postalCodePattern: '^[0-9]{5}$',
    };
    await expect(mock.changeTerritorialSchema('PE', schema, 1)).resolves.toEqual({ version: 2 });
    expect((await mock.getCountry('PE')).version).toBe(1);
    await expect(mock.changeTerritorialSchema('PE', schema, 1)).rejects.toMatchObject({
      problem: { code: 'precondition.failed', status: 412 },
    });
    await expect(mock.changeTerritorialSchema('PE', { ...schema, levels: schema.levels.slice(0, 2) }, 2)).rejects.toMatchObject({
      problem: { code: 'geo.country.level_in_use', status: 409 },
    });
  });

  it('conserva identidad del código, expira con versión y no permite alta duplicada', async () => {
    const mock = gateway();
    const placeId = '90000000-0000-4000-8000-000000000004';
    const added = await mock.addPlaceCode(placeId, {
      schemeCode: 'ISO-3166-2', value: 'PE-MIR', validFrom: '2024-03-01', sourceCode: 'ISO', sourceVersion: null,
    }, 1);
    expect(added.version).toBe(2);
    expect((await mock.getPlace(placeId)).codes.find((code) => code.codeId === added.id)?.isCanonical).toBe(false);
    await expect(mock.addPlaceCode(PROVINCE_ID, {
      schemeCode: 'ISO-3166-2', value: 'PE-MIR', validFrom: null, sourceCode: 'ISO', sourceVersion: null,
    }, 1)).rejects.toMatchObject({ problem: { code: 'geo.code.duplicate', status: 409 } });
    await expect(mock.expirePlaceCode(placeId, added.id, { validTo: '2026-10-25', reason: null }, 2)).resolves.toEqual({ version: 3 });
    const resolved = await mock.resolvePlace({ scheme: 'ISO-3166-2', value: 'PE-MIR', asOf: null });
    expect(resolved.resolution.matchedCode.isCurrent).toBe(false);
  });

  it('escribe códigos y correspondencias en sus agregados propios y registra lugares propios sin subir al padre', async () => {
    const mock = gateway();
    const parentBefore = await mock.getPlace(PORT_ID);
    const site = await mock.registerSite(PORT_ID, { siteCode: 'PECLL-DT02', officialName: 'Depósito 2', siteKind: 'TemporaryWarehouse', geoReference: null });
    expect(site.version).toBe(1);
    expect((await mock.getPlace(PORT_ID)).version).toBe(parentBefore.version);
    expect((await mock.getPlace(PORT_ID)).tradeLocation?.siteCount).toBe(2);
    expect((await mock.listSites(PORT_ID)).items.map((item) => item.tradeLocation.siteCode)).toEqual(['PECLL-DT02', 'PECLL-DT01']);

    const correspondence = await mock.registerCorrespondence({
      from: { schemeCode: 'UBIGEO-INEI', value: '15' },
      to: { schemeCode: 'ISO-3166-1-A2', value: 'PE' },
      kind: 'PartOf',
      validFrom: null,
      note: 'Relación de demostración',
      sourceCode: 'INEI',
    });
    expect(correspondence.version).toBe(1);
    const query: CorrespondenceQuery = { scheme: null, value: null, kind: null, currentOnly: true, page: 1, pageSize: 20 };
    expect((await mock.listCorrespondences(query)).totalCount).toBe(1);
    expect((await mock.expireCorrespondence(correspondence.id, { validTo: null, reason: null }, 1)).version).toBe(2);
  });

  it('expone los filtros de comercio y catálogos, y rechaza códigos no admitidos', async () => {
    const mock = gateway();
    const query: TradeLocationQuery = {
      countryCode: 'PE', unLocode: 'PE', name: null, functions: ['SEAPORT'], uneceStatus: 'AA',
      usableInTradeDocuments: true, origin: null, includeSites: false, asOf: null, limit: 20, cursor: null,
    };
    const results = await mock.searchTradeLocations(query);
    expect(results.items.map((item) => item.tradeLocation.unLocode)).toEqual(['PECLL']);
    expect((await mock.listCodeSchemes({ countryCode: 'PE', appliesTo: 'AdministrativeDivision', includeInactive: false })).items.map((item) => item.code)).toContain('UBIGEO-INEI');
    expect((await mock.listSources()).items.map((item) => item.code)).toContain('INEI');

    const miraflores = await mock.getPlace('90000000-0000-4000-8000-000000000004');
    await expect(mock.addPlaceCode(miraflores.id, {
      schemeCode: 'UBIGEO-INEI', value: 'texto', validFrom: null, sourceCode: 'INEI', sourceVersion: null,
    }, miraflores.version)).rejects.toMatchObject({ problem: { code: 'geo.code.invalid_format', status: 422 } });
  });
});

describe('MockMdmGateway — PL-01 por cursor (G-773)', () => {
  it('recorre los distritos del Perú por cursor, sin repetir ni saltar, con el orden de la búsqueda por número', async () => {
    const mock = gateway();
    const filters = { ...EMPTY_PLACE_CURSOR_QUERY, countryCode: 'PE', type: 'AdministrativeDivision' as const, level: 3 };
    const byNumber = await mock.searchPlaces(placeQuery({ countryCode: 'PE', type: 'AdministrativeDivision', level: 3, pageSize: 100 }));

    const first = await mock.searchPlacesByCursor({ ...filters, limit: 100 });
    const second = await mock.searchPlacesByCursor({ ...filters, limit: 100, cursor: first.nextCursor });

    expect(parsePlaceCursorPage(first, '$').ok).toBe(true);
    expect(first.items).toHaveLength(100);
    expect(first.hasMore).toBe(true);
    expect(first.items.map((item) => item.id)).toEqual(byNumber.items.map((item) => item.id));
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(200);
  });

  it('la última página no trae cursor ni «hay más»', async () => {
    const mock = gateway();
    const page = await mock.searchPlacesByCursor({ ...EMPTY_PLACE_CURSOR_QUERY, countryCode: 'PE', level: 1, limit: 200 });

    expect(page.items.length).toBeGreaterThan(0);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });

  it('rechaza el límite fuera de rango y un cursor ilegible o de otros filtros', async () => {
    const mock = gateway();
    const peru = { ...EMPTY_PLACE_CURSOR_QUERY, countryCode: 'PE', level: 3, limit: 10 };
    const page = await mock.searchPlacesByCursor(peru);

    await expect(mock.searchPlacesByCursor({ ...peru, limit: 0 })).rejects.toMatchObject({ problem: { status: 422, code: 'validation.limit_out_of_range' } });
    await expect(mock.searchPlacesByCursor({ ...peru, limit: 201 })).rejects.toMatchObject({ problem: { status: 422, code: 'validation.limit_out_of_range' } });
    await expect(mock.searchPlacesByCursor({ ...peru, cursor: 'roto' })).rejects.toMatchObject({ problem: { status: 400, code: 'validation.cursor_invalid' } });
    await expect(mock.searchPlacesByCursor({ ...peru, level: 2, cursor: page.nextCursor })).rejects.toMatchObject({ problem: { status: 400, code: 'validation.cursor_invalid' } });
  });
});

