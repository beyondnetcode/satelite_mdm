import { EMPTY_PLACE_CURSOR_QUERY, MdmContractError, MdmNetworkError, MdmProblemError, withResponseValidation, type MdmGateway } from '@mdm/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpMdmGateway } from './http-mdm-gateway.ts';
import { buildQuery, createHttpTransport, parseEtagVersion } from './http-transport.ts';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function harness(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const call = { url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init: init ?? {} };
    calls.push(call);
    return Promise.resolve(respond(call));
  };
  const gateway: MdmGateway = createHttpMdmGateway(createHttpTransport({ baseUrl: '/api/mdm', fetchFn }));
  return { calls, gateway };
}

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' }, ...init });
const noContent = (etag: string) => new Response(null, { status: 204, headers: { ETag: etag } });

describe('transporte', () => {
  it('serializa la consulta: omite lo ausente y repite las listas', () => {
    expect(buildQuery({ a: 'x y', b: null, c: undefined, d: '', e: false, f: 0, g: ['u', 'v'] })).toBe('?a=x+y&e=false&f=0&g=u&g=v');
    expect(buildQuery({ a: null })).toBe('');
    expect(buildQuery(undefined)).toBe('');
  });

  it('lee la versión de un ETag fuerte y rechaza el resto', () => {
    expect(parseEtagVersion('"7"')).toBe(7);
    expect(parseEtagVersion('W/"7"')).toBeNull();
    expect(parseEtagVersion('7')).toBeNull();
    expect(parseEtagVersion('"0"')).toBeNull();
    expect(parseEtagVersion(null)).toBeNull();
  });
});

describe('cliente HTTP de MdmGateway', () => {
  it('lista Parties con la consulta del contrato y sin los filtros vacíos', async () => {
    const { calls, gateway } = harness(() => json({ items: [] }));
    await gateway.listParties(
      { search: 'Acme', roleTypeCode: null, roleTypeCodes: [], asOf: null, status: 'Active', type: null, identifier: { countryCode: 'PE', schemeCode: 'RUC', value: '20100412447' }, sortBy: 'code', sortOrder: 'asc', page: 2, pageSize: 20 },
      { signal: new AbortController().signal },
    );
    expect(calls[0]?.url).toBe('/api/mdm/parties?search=Acme&status=Active&countryCode=PE&schemeCode=RUC&identifierValue=20100412447&sortBy=code&sortOrder=asc&page=2&pageSize=20');
    expect(calls[0]?.init.method).toBe('GET');
    expect(calls[0]?.init.credentials).toBe('same-origin');
  });

  it('lista Parties con varios roles repetidos, asOf e include=roles (P-01 0.3.0)', async () => {
    const { calls, gateway } = harness(() => json({ items: [] }));
    await gateway.listParties(
      { search: null, roleTypeCode: null, roleTypeCodes: ['CARRIER', 'CUSTOMER'], asOf: '2026-10-28', include: ['roles'], status: null, type: null, identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 },
      { signal: new AbortController().signal },
    );
    expect(calls[0]?.url).toBe('/api/mdm/parties?roleTypeCode=CARRIER&roleTypeCode=CUSTOMER&asOf=2026-10-28&include=roles&sortBy=code&sortOrder=asc&page=1&pageSize=20');
  });

  it('lista Parties por cursor con los mismos filtros, limit y cursor en vez de página (P-01, ADR-0261, G-571)', async () => {
    const { calls, gateway } = harness(() => json({ items: [], nextCursor: null, hasMore: false }));
    await gateway.listPartiesByCursor(
      { search: 'Acme', roleTypeCode: 'CARRIER', roleTypeCodes: [], asOf: null, status: null, type: null, identifier: null, sortBy: 'legalName', sortOrder: 'desc', limit: 50, cursor: 'abc' },
      { signal: new AbortController().signal },
    );
    expect(calls[0]?.url).toBe('/api/mdm/parties?search=Acme&roleTypeCode=CARRIER&sortBy=legalName&sortOrder=desc&limit=50&cursor=abc');
  });

  it('P-16 devuelve la lista sola (la API responde { items })', async () => {
    const { calls, gateway } = harness(() => json({ items: [] }));
    await expect(gateway.listEstablishments('p1', 'active')).resolves.toEqual([]);
    expect(calls[0]?.url).toBe('/api/mdm/parties/p1/establishments?status=active');
  });

  it('F-01 a F-15 y C-26 (0.23.0): lugares y zonas bajo el establecimiento con If-Match, sin nulos, y las lecturas transversales', async () => {
    const { calls, gateway } = harness((call) =>
      call.init.method === 'GET' ? json({ items: [], nextCursor: null, hasMore: false }) : call.init.method === 'POST' && /\/(filling-sites|zones)$/.test(call.url) ? json({ id: 'x', version: 2 }, { status: 201 }) : noContent('"8"'),
    );
    const site = { partyId: 'p1', establishmentId: 'e1', fillingSiteId: 's1' };
    const zone = { ...site, zoneId: 'z1' };
    const input = { name: 'Packing 1', kindCode: 'PACKING_PLANT', validFrom: null, validTo: null, location: { latitude: -14.0678, longitude: -75.7286, geofenceRadiusMeters: null }, accessReference: null, maxSimultaneousContainers: 4, acceptsReefer: true, acceptsDangerousGoods: false, scheduleNotes: null, observations: null };
    await expect(gateway.listFillingSites('p1', 'e1', 'active')).resolves.toEqual([]);
    await gateway.getFillingSite(site);
    await gateway.openFillingSite('p1', 'e1', { code: 'PACKING-1', ...input }, 7);
    await gateway.changeFillingSite(site, input, 7);
    await gateway.deactivateFillingSite(site, { reason: null }, 7);
    await gateway.reactivateFillingSite(site, { reason: null }, 7);
    await gateway.closeFillingSite(site, 7);
    await gateway.addFillingZone(site, { code: 'A', name: 'Andén A', maxSimultaneousContainers: null, observations: null }, 7);
    await gateway.changeFillingZone(zone, { name: 'Andén A', maxSimultaneousContainers: 2, observations: null }, 7);
    await gateway.deactivateFillingZone(zone, 7);
    await gateway.reactivateFillingZone(zone, 7);
    await gateway.getFillingZone(zone);
    await gateway.searchFillingSites({ partyId: 'p1', code: 'PACKING-1', establishmentId: null, status: null, limit: 20, cursor: null });
    await gateway.getFillingSitesBatch(['a', 'b']);
    await gateway.listFillingSitesByPlace('g1', { limit: 50, cursor: 'c' });
    await gateway.listFillingSiteKinds();
    const base = '/api/mdm/parties/p1/establishments/e1/filling-sites';
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ['GET', `${base}?status=active`],
      ['GET', `${base}/s1`],
      ['POST', base],
      ['PUT', `${base}/s1`],
      ['POST', `${base}/s1/deactivate`],
      ['POST', `${base}/s1/reactivate`],
      ['DELETE', `${base}/s1`],
      ['POST', `${base}/s1/zones`],
      ['PUT', `${base}/s1/zones/z1`],
      ['POST', `${base}/s1/zones/z1/deactivate`],
      ['POST', `${base}/s1/zones/z1/reactivate`],
      ['GET', `${base}/s1/zones/z1`],
      ['GET', '/api/mdm/filling-sites?partyId=p1&code=PACKING-1&limit=20'],
      ['GET', '/api/mdm/filling-sites/batch?ids=a&ids=b'],
      ['GET', '/api/mdm/filling-sites/by-place/g1?limit=50&cursor=c'],
      ['GET', '/api/mdm/catalogs/filling-site-kinds?includeInactive=true'],
    ]);
    // Cuerpo estricto (D-053): lo nulo no viaja; la ubicación, completa.
    expect(JSON.parse(typeof calls[2]?.init.body === 'string' ? calls[2].init.body : 'null')).toEqual({ code: 'PACKING-1', name: 'Packing 1', kindCode: 'PACKING_PLANT', location: { latitude: -14.0678, longitude: -75.7286 }, maxSimultaneousContainers: 4, acceptsReefer: true, acceptsDangerousGoods: false });
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBe('"7"');
  });

  it('F-03, F-04 y F-02 (0.26.0): los IMO admitidos viajan en el cuerpo, también vacíos, y la respuesta los lee', async () => {
    const read = {
      id: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
      partyId: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c12',
      establishmentId: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13',
      code: 'PACKING-1',
      name: 'Packing 1',
      kindCode: 'PACKING_PLANT',
      status: 'Active',
      validFrom: '2026-11-04',
      isCurrent: true,
      acceptsReefer: false,
      acceptsDangerousGoods: true,
      acceptedDangerousGoodsCodes: ['3', '8'],
      zones: [],
      createdAt: '2026-11-04T15:00:00.000+00:00',
      createdBy: 'prueba',
      updatedAt: null,
      updatedBy: null,
    };
    const { calls, gateway } = harness((call) => (call.init.method === 'GET' ? json(read) : call.init.method === 'POST' ? json({ id: 'x', version: 2 }, { status: 201 }) : noContent('"8"')));
    const ref = { partyId: read.partyId, establishmentId: read.establishmentId, fillingSiteId: read.id };
    const input = { name: 'Packing 1', kindCode: 'PACKING_PLANT', validFrom: null, validTo: null, location: null, accessReference: null, maxSimultaneousContainers: null, acceptsReefer: false, acceptsDangerousGoods: true, scheduleNotes: null, observations: null };
    await gateway.openFillingSite('p1', 'e1', { code: 'PACKING-1', ...input, acceptedDangerousGoodsCodes: ['3', '8'] }, 7);
    await gateway.changeFillingSite(ref, { ...input, acceptedDangerousGoodsCodes: [] }, 8);
    const body = (index: number): unknown => JSON.parse(typeof calls[index]?.init.body === 'string' ? calls[index].init.body : 'null');
    expect(body(0)).toMatchObject({ acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['3', '8'] });
    expect(body(1)).toMatchObject({ acceptedDangerousGoodsCodes: [] });
    await expect(withResponseValidation(gateway).getFillingSite(ref)).resolves.toMatchObject({ acceptedDangerousGoodsCodes: ['3', '8'] });
    // Un servidor anterior a 0.26.0 no emite la lista: se lee «sin precisar».
    const older = Object.fromEntries(Object.entries(read).filter(([key]) => key !== 'acceptedDangerousGoodsCodes'));
    const legacy = harness(() => json(older));
    await expect(withResponseValidation(legacy.gateway).getFillingSite(ref)).resolves.toMatchObject({ acceptedDangerousGoodsCodes: [] });
  });

  it('P-26 a P-29 y C-19 a C-23 (0.20.0): contactos bajo la Party con If-Match, sin nulos, y el catálogo por código', async () => {
    const { calls, gateway } = harness((call) => (call.init.method === 'GET' ? json({ items: [] }) : call.url.endsWith('/contacts') || call.url.endsWith('contact-types') ? json({ id: 'x', version: 2 }, { status: 201 }) : noContent('"8"')));
    await expect(gateway.listContacts('p1', { status: 'active', contactTypeCode: null })).resolves.toEqual([]);
    const body = { contactTypeCode: 'BILLING', fullName: 'Nombre Apellido', jobTitle: null, email: null, phone: '+51999999999', establishmentId: null, isPrimary: true, replacesPrimary: false, validFrom: null, validTo: null };
    await gateway.addContact('p1', body, 7);
    await gateway.changeContact('p1', 'c/1', body, 7);
    await gateway.deactivateContact('p1', 'c1', { reason: null }, 7);
    await gateway.listContactTypes({ includeInactive: true });
    await gateway.createContactType({ code: 'LEGAL', name: 'Legal', description: null });
    await gateway.changeContactType('LEGAL', { name: 'Legal', description: 'x' }, 1);
    await gateway.deactivateContactType('LEGAL', 2);
    await gateway.activateContactType('LEGAL', 3);
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ['GET', '/api/mdm/parties/p1/contacts?status=active'],
      ['POST', '/api/mdm/parties/p1/contacts'],
      ['PUT', '/api/mdm/parties/p1/contacts/c%2F1'],
      ['POST', '/api/mdm/parties/p1/contacts/c1/deactivate'],
      ['GET', '/api/mdm/catalogs/contact-types?includeInactive=true'],
      ['POST', '/api/mdm/catalogs/contact-types'],
      ['PUT', '/api/mdm/catalogs/contact-types/LEGAL'],
      ['POST', '/api/mdm/catalogs/contact-types/LEGAL/deactivate'],
      ['POST', '/api/mdm/catalogs/contact-types/LEGAL/activate'],
    ]);
    expect(calls[1]?.init.body).toBe('{"contactTypeCode":"BILLING","fullName":"Nombre Apellido","phone":"+51999999999","isPrimary":true,"replacesPrimary":false}');
    expect(new Headers(calls[1]?.init.headers).get('If-Match')).toBe('"7"');
    expect(calls[7]?.init.body).toBeUndefined();
  });

  it('PROP-MDM-006 §5.1: C-27 a C-31, BU-01 a BU-06 (If-Match de la Party, sin nulos) y P-01 con businessUnitCode repetido', async () => {
    const { calls, gateway } = harness((call) =>
      call.init.method === 'GET'
        ? json({ items: [], nextCursor: null, hasMore: false })
        : call.init.method === 'POST' && /\/(business-units)$/.test(call.url)
          ? json(call.url.includes('/catalogs/') ? { code: 'DEPOT', version: 1 } : { id: 'x', version: 8 }, { status: 201 })
          : noContent('"8"'),
    );
    await gateway.listBusinessUnits({ includeInactive: true });
    await gateway.createBusinessUnit({ code: 'DEPOT', name: 'Depósito', description: null });
    await gateway.changeBusinessUnit('DEPOT', { name: 'Depósito', description: null }, 1);
    await gateway.deactivateBusinessUnit('DEPOT', 2);
    await gateway.activateBusinessUnit('DEPOT', 3);
    await expect(gateway.listPartyBusinessUnits('p1', { status: 'current', asOf: null })).resolves.toEqual([]);
    await gateway.getPartyBusinessUnit('p1', 'a1');
    await gateway.assignBusinessUnit('p1', { businessUnitCode: 'DEPOT', validFrom: null, validTo: null, observations: null, systems: [{ systemCode: 'ERP', systemInstanceCode: 'PROD', addedOn: null }] }, 7);
    await gateway.changeBusinessUnitAssignment('p1', 'a1', { validTo: '2026-12-31', observations: null, systems: [], removedOn: '2026-11-05' }, 7);
    await gateway.endBusinessUnitAssignment('p1', 'a1', { validTo: null, reason: null }, 7);
    await gateway.searchBusinessUnitAssignments({ partyId: null, businessUnitCode: null, systemCode: 'ERP', systemInstanceCode: 'PROD', status: null, effectiveOnly: true, asOf: null, limit: 50, cursor: null });
    await gateway.listParties({ search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: null, identifier: null, businessUnitCodes: ['DEPOT', 'TRANSPORT'], sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 });
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ['GET', '/api/mdm/catalogs/business-units?includeInactive=true'],
      ['POST', '/api/mdm/catalogs/business-units'],
      ['PUT', '/api/mdm/catalogs/business-units/DEPOT'],
      ['POST', '/api/mdm/catalogs/business-units/DEPOT/deactivate'],
      ['POST', '/api/mdm/catalogs/business-units/DEPOT/activate'],
      ['GET', '/api/mdm/parties/p1/business-units?status=current'],
      ['GET', '/api/mdm/parties/p1/business-units/a1'],
      ['POST', '/api/mdm/parties/p1/business-units'],
      ['PUT', '/api/mdm/parties/p1/business-units/a1'],
      ['POST', '/api/mdm/parties/p1/business-units/a1/end'],
      ['GET', '/api/mdm/business-unit-assignments?systemCode=ERP&systemInstanceCode=PROD&effectiveOnly=true&limit=50'],
      ['GET', '/api/mdm/parties?businessUnitCode=DEPOT&businessUnitCode=TRANSPORT&sortBy=code&sortOrder=asc&page=1&pageSize=20'],
    ]);
    expect(calls[7]?.init.body).toBe('{"businessUnitCode":"DEPOT","systems":[{"systemCode":"ERP","systemInstanceCode":"PROD"}]}');
    expect(new Headers(calls[7]?.init.headers).get('If-Match')).toBe('"7"');
    expect(calls[9]?.init.body).toBe('{}');
  });

  it('solo las vistas previas, los ensayos y las propuestas de puntos se tratan como lecturas si no hay respuesta (D-138)', async () => {
    const { gateway } = harness(() => Promise.reject(new TypeError('Failed to fetch')));
    const file = new File(['x'], 'x.csv');
    const point = { countryCode: 'PE', geoPlaceId: null, address: { line1: 'Av. Real 100', line2: null, reference: null, postalCode: null, administrativeArea: null, locality: null, dependentLocality: null } };
    const outcomes = await Promise.all(
      [
        gateway.linkEstablishmentPlaces({ apply: false, expectedLinkable: null }, 50),
        gateway.proposeSiteLocationPoints(point as never),
        gateway.previewDangerousGoodsImport(file),
        gateway.importPortInstitutions({ file, dryRun: true }),
        gateway.linkEstablishmentPlaces({ apply: true, expectedLinkable: 1 }, 50),
        gateway.executeDangerousGoodsImport({ file, expectedSha256: 'a', expectedCatalogVersion: 1 }),
        gateway.importPortInstitutions({ file, dryRun: false }),
        gateway.registerParty({} as never),
        gateway.archiveParty('p1', 1),
      ].map((call: Promise<unknown>) => call.then(() => null, (error: unknown) => (error instanceof MdmNetworkError ? error.mayHaveSaved : error))),
    );
    expect(outcomes).toEqual([false, false, false, false, true, true, true, true, true]);
  });

  it('P-23 y P-24 (0.9.0): informe con `limit`; el enlace masivo sin If-Match, simulación por omisión y sin nulos en el cuerpo', async () => {
    const report = { dryRun: true, totalWithoutPlace: 0, linkableCount: 0, reviewCount: 0, linkedCount: 0, linkable: [], review: [], skipped: [] };
    const { calls, gateway } = harness(() => json(report));
    await expect(gateway.reportEstablishmentsWithoutPlace(200)).resolves.toEqual(report);
    await gateway.linkEstablishmentPlaces({ apply: false, expectedLinkable: null }, 50);
    await gateway.linkEstablishmentPlaces({ apply: true, expectedLinkable: 12 }, 50);
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ['GET', '/api/mdm/establishments/without-place?limit=200'],
      ['POST', '/api/mdm/establishments/place-link?limit=50'],
      ['POST', '/api/mdm/establishments/place-link?limit=50'],
    ]);
    expect(calls[1]?.init.body).toBe('{"apply":false}');
    expect(calls[2]?.init.body).toBe('{"apply":true,"expectedLinkable":12}');
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBeNull();
  });

  it('P-25 (0.12.0): sedes que usan un lugar, por cursor y con el id codificado; sin el cursor ausente', async () => {
    const page = { items: [], nextCursor: null, hasMore: false };
    const { calls, gateway } = harness(() => json(page));
    await expect(gateway.listEstablishmentsByPlace('l/1', { limit: 50, cursor: null })).resolves.toEqual(page);
    await gateway.listEstablishmentsByPlace('l/1', { limit: 50, cursor: 'abc_-' });
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ['GET', '/api/mdm/establishments/by-place/l%2F1?limit=50'],
      ['GET', '/api/mdm/establishments/by-place/l%2F1?limit=50&cursor=abc_-'],
    ]);
  });

  it('C-18 (0.13.0): impacto de cambiar las reglas de un tipo de rol, con las reglas propuestas como parámetros', async () => {
    const impact = { roleTypeCode: 'CUSTOMER', partyCount: 0, affectedCount: 0, items: [], nextCursor: null, hasMore: false };
    const { calls, gateway } = harness(() => json(impact));
    await expect(gateway.getRoleTypeImpact('CUSTOMER', { allowedPartyTypes: ['ORGANIZATION', 'PERSON'], requiresFiscalIdentifier: true, limit: 50, cursor: null })).resolves.toEqual(impact);
    await gateway.getRoleTypeImpact('A/B', { allowedPartyTypes: null, requiresFiscalIdentifier: null, limit: 10, cursor: 'xyz' });
    expect(calls.map((call) => call.url)).toEqual([
      '/api/mdm/catalogs/party-role-types/CUSTOMER/impact?allowedPartyTypes=ORGANIZATION&allowedPartyTypes=PERSON&requiresFiscalIdentifier=true&limit=50',
      '/api/mdm/catalogs/party-role-types/A%2FB/impact?limit=10&cursor=xyz',
    ]);
  });

  it('P-01 con countryCode solo (0.13.0): el país del socio de negocio, sin esquema ni valor', async () => {
    const { calls, gateway } = harness(() => json({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }));
    await gateway.listParties({ search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: null, identifier: null, countryCode: 'PE', sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 });
    expect(calls[0]?.url).toContain('countryCode=PE');
    expect(calls[0]?.url).not.toContain('schemeCode');
  });

  it('X-01 con reconciled (0.14.0): solo se envía si se filtra, para no cambiar la consulta anterior', async () => {
    const { calls, gateway } = harness(() => json({ items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 }));
    const base = { partyId: 'p-1', mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: 100 } as const;
    await gateway.listExternalReferences(base);
    await gateway.listExternalReferences({ ...base, reconciled: false });
    expect(calls[0]?.url).toBe('/api/mdm/external-references?partyId=p-1&page=1&pageSize=100');
    expect(calls[1]?.url).toBe('/api/mdm/external-references?partyId=p-1&reconciled=false&page=1&pageSize=100');
  });

  it('PL-01 por cursor: limit y cursor en lugar de page y pageSize, y solo lo que filtra', async () => {
    const { calls, gateway } = harness(() => json({ items: [], nextCursor: null, hasMore: false }));
    await gateway.searchPlacesByCursor({ ...EMPTY_PLACE_CURSOR_QUERY, countryCode: 'PE', level: 2, limit: 25, cursor: 'abc' });
    expect(calls[0]?.url).toBe('/api/mdm/geo/places?countryCode=PE&level=2&view=path&sortBy=name&sortOrder=asc&limit=25&cursor=abc');
  });

  it('escribe con If-Match entre comillas, sin nulos en el cuerpo, y devuelve la versión del ETag', async () => {
    const { calls, gateway } = harness(() => noContent('"8"'));
    const result = await gateway.renameParty('p/1', { legalName: 'Acme S.A.', tradeName: null }, 7);
    expect(result).toEqual({ version: 8 });
    expect(calls[0]?.url).toBe('/api/mdm/parties/p%2F1');
    expect(calls[0]?.init.method).toBe('PUT');
    expect(new Headers(calls[0]?.init.headers).get('If-Match')).toBe('"7"');
    expect(calls[0]?.init.body).toBe('{"legalName":"Acme S.A."}');
  });

  it('el alta devuelve el cuerpo del 201 y no envía If-Match', async () => {
    const { calls, gateway } = harness(() => json({ id: 'a1', version: 1 }, { status: 201 }));
    expect(await gateway.startRelationship({ fromPartyId: 'a', toPartyId: 'b', kindCode: 'PARENT_OF', validFrom: null, validTo: null })).toEqual({ id: 'a1', version: 1 });
    expect(new Headers(calls[0]?.init.headers).has('If-Match')).toBe(false);
  });

  it('el maestro de servicios conserva el null del cuerpo (S-14 quita el tipo de rol exigido)', async () => {
    const { calls, gateway } = harness(() => noContent('"3"'));
    await gateway.updateServiceUsage('s1', 'PURCHASE', { requiredSupplierRoleTypeCode: null }, 2);
    expect(calls[0]?.url).toBe('/api/mdm/services/s1/usages/PURCHASE');
    expect(calls[0]?.init.body).toBe('{"requiredSupplierRoleTypeCode":null}');
  });

  it('S-25 a S-28 (0.12.0): asociaciones bajo el uso con If-Match del servicio y consulta transversal sin lo ausente', async () => {
    const { calls, gateway } = harness((call) => {
      if (call.init.method === 'GET') return json({ items: [], nextCursor: null, hasMore: false });
      return call.url.endsWith('/end') ? noContent('"9"') : json({ id: 'a1', version: 8 }, { status: 201 });
    });
    await gateway.listServiceUsageAssignments('s1', 'SALE', { status: 'current', asOf: null });
    const created = await gateway.addServiceUsageAssignment('s1', 'SALE', { partyId: 'p1', businessUnitCode: 'DEPOT', validFrom: null, validTo: null }, 7);
    const ended = await gateway.endServiceUsageAssignment({ serviceId: 's1', usageKind: 'PURCHASE', assignmentId: 'a 1' }, { validTo: '2026-12-31', reason: null }, 8);
    await gateway.searchServiceUsageAssignments({ partyId: 'p1', businessUnitCode: null, establishmentId: null, usageKind: null, status: null, asOf: null, limit: 200, cursor: null });
    expect(calls.map((call) => `${call.init.method ?? 'GET'} ${call.url}`)).toEqual([
      'GET /api/mdm/services/s1/usages/SALE/assignments?status=current',
      'POST /api/mdm/services/s1/usages/SALE/assignments',
      'POST /api/mdm/services/s1/usages/PURCHASE/assignments/a%201/end',
      'GET /api/mdm/service-usage-assignments?partyId=p1&limit=200',
    ]);
    expect(new Headers(calls[1]?.init.headers).get('If-Match')).toBe('"7"');
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBe('"8"');
    expect(calls[1]?.init.body).toBe('{"partyId":"p1","businessUnitCode":"DEPOT","validFrom":null,"validTo":null}');
    expect(created).toEqual({ id: 'a1', version: 8 });
    expect(ended).toEqual({ version: 9 });
  });

  it('S-01 envía isIntegratedLogisticsService=true|false y lo omite con «Todos»; S-04 lo lleva en el cuerpo', async () => {
    const page = { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 };
    const { calls, gateway } = harness((call) => (call.init.method === 'GET' ? json(page) : noContent('"3"')));
    const query = { search: null, usageKind: null, usableOnly: false, status: null, activationPending: null, categoryCode: null, unitOfMeasureCode: null, includeTaxTreatments: false, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 } as const;
    await gateway.listServices({ ...query, isIntegratedLogisticsService: true });
    await gateway.listServices({ ...query, isIntegratedLogisticsService: false });
    await gateway.listServices({ ...query, isIntegratedLogisticsService: null });
    const update = { name: 'X', invoiceDescription: null, categoryCode: 'TRANSPORT', unitOfMeasureCode: 'CONTAINER', additionalDataProfileCode: null, isIntegratedLogisticsService: true, validFrom: null, validTo: null };
    await gateway.updateService('s1', update, 2);
    expect(calls.map((call) => call.url)).toEqual([
      '/api/mdm/services?isIntegratedLogisticsService=true&sortBy=code&sortOrder=asc&page=1&pageSize=20',
      '/api/mdm/services?isIntegratedLogisticsService=false&sortBy=code&sortOrder=asc&page=1&pageSize=20',
      '/api/mdm/services?sortBy=code&sortOrder=asc&page=1&pageSize=20',
      '/api/mdm/services/s1',
    ]);
    const body = calls[3]?.init.body;
    expect(typeof body === 'string' ? JSON.parse(body) : body).toEqual(update);
  });

  it('fichas de catálogo (C-32 a C-36): GET por código escapado en la ruta', async () => {
    const { calls, gateway } = harness(() => json({ code: 'X', name: 'X', isActive: true, version: 1 }));
    await gateway.getRoleType('CARRIER');
    await gateway.getIdentifierScheme('PE-RUC');
    await gateway.getContactType('BILLING');
    await gateway.getExternalSystem('ERP');
    await gateway.getBusinessUnit('A/B');
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'GET /api/mdm/catalogs/party-role-types/CARRIER',
      'GET /api/mdm/catalogs/identifier-schemes/PE-RUC',
      'GET /api/mdm/catalogs/contact-types/BILLING',
      'GET /api/mdm/catalogs/external-systems/ERP',
      'GET /api/mdm/catalogs/business-units/A%2FB',
    ]);
  });

  it('categorías y unidades de medida (SC-06 a SC-15): rutas por código, el PUT con el código y activar sin cuerpo', async () => {
    const { calls, gateway } = harness((call) =>
      call.init.method === 'GET' ? json({ code: 'CUSTOMS', name: 'Aduanas', isActive: true, version: 1 }) : call.init.method === 'POST' && /\/(service-categories|units-of-measure)$/.test(call.url) ? json({ code: 'SEALS', version: 1 }, { status: 201 }) : noContent('"4"'),
    );
    await gateway.getServiceCategory('CUSTOMS');
    await gateway.createServiceCategory({ code: 'SEALS', name: 'Precintos' });
    await expect(gateway.changeServiceCategory('SEALS', { code: 'SEALS', name: 'Precintos y sellos' }, 1)).resolves.toEqual({ version: 4 });
    await gateway.activateServiceCategory('SEALS', 2);
    await gateway.deactivateServiceCategory('SEALS', 3);
    await gateway.getUnitOfMeasure('DAY');
    await gateway.createUnitOfMeasure({ dimension: 'mass', measurementSystem: 'metric', conversion: { referenceUnEce20Code: 'KGM', factor: '1' }, code: 'KILOGRAM', name: 'Kilogramo', unEce20Code: 'KGM', taxCodes: [{ countryCode: 'PE', code: 'KGM' }] });
    await gateway.changeUnitOfMeasure('KILOGRAM', { dimension: 'mass', measurementSystem: 'metric', conversion: { referenceUnEce20Code: 'KGM', factor: '1' }, code: 'KILOGRAM', name: 'Kilogramo', unEce20Code: 'KGM', taxCodes: [{ countryCode: 'PE', code: 'KGM' }] }, 1);
    await gateway.activateUnitOfMeasure('KILOGRAM', 2);
    await gateway.deactivateUnitOfMeasure('KILOGRAM', 3);
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'GET /api/mdm/catalogs/service-categories/CUSTOMS',
      'POST /api/mdm/catalogs/service-categories',
      'PUT /api/mdm/catalogs/service-categories/SEALS',
      'POST /api/mdm/catalogs/service-categories/SEALS/activate',
      'POST /api/mdm/catalogs/service-categories/SEALS/deactivate',
      'GET /api/mdm/catalogs/units-of-measure/DAY',
      'POST /api/mdm/catalogs/units-of-measure',
      'PUT /api/mdm/catalogs/units-of-measure/KILOGRAM',
      'POST /api/mdm/catalogs/units-of-measure/KILOGRAM/activate',
      'POST /api/mdm/catalogs/units-of-measure/KILOGRAM/deactivate',
    ]);
    const unitBody = calls[7]?.init.body;
    expect(typeof unitBody === 'string' ? JSON.parse(unitBody) : unitBody).toEqual({ dimension: 'mass', measurementSystem: 'metric', conversion: { referenceUnEce20Code: 'KGM', factor: '1' }, code: 'KILOGRAM', name: 'Kilogramo', unEce20Code: 'KGM', taxCodes: [{ countryCode: 'PE', code: 'KGM' }] });
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBe('"1"');
    expect(new Headers(calls[1]?.init.headers).has('If-Match')).toBe(false);
    expect(calls[3]?.init.body).toBeUndefined();
  });

  it('catálogos tributarios (SC-16 a SC-27): país y código en la ruta, el PUT con el código y los tramos, activar sin cuerpo', async () => {
    const { calls, gateway } = harness((call) =>
      call.init.method === 'POST' && (call.url.endsWith('/tax-affectation-types') || call.url.endsWith('/detraction-codes'))
        ? json({ countryCode: 'PE', code: 'PE-99', version: 1 }, { status: 201 })
        : noContent('"3"'),
    );
    const key = { countryCode: 'PE', code: 'PE-99' };
    await expect(gateway.createTaxAffectationType({ code: 'PE-99', countryCode: 'PE', officialCode: '99', name: 'X' })).resolves.toEqual({ countryCode: 'PE', code: 'PE-99', version: 1 });
    await gateway.changeTaxAffectationType(key, { code: 'PE-99', name: 'Y' }, 1);
    await gateway.activateTaxAffectationType(key, 2);
    await gateway.deactivateTaxAffectationType(key, 3);
    await gateway.createDetractionCode({ code: 'PE-99', countryCode: 'PE', officialCode: '99', name: 'X', rates: [] });
    const rates = [{ ratePercent: 4, validFrom: '2026-12-01', validTo: null }];
    await expect(gateway.changeDetractionCode(key, { code: 'PE-99', name: 'Y', rates }, 1)).resolves.toEqual({ version: 3 });
    await gateway.activateDetractionCode(key, 2);
    await gateway.deactivateDetractionCode(key, 3);
    await gateway.verifyTaxAffectationType(key, 4);
    await gateway.verifyDetractionCode(key, 4);
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'POST /api/mdm/catalogs/tax-affectation-types',
      'PUT /api/mdm/catalogs/tax-affectation-types/PE/PE-99',
      'POST /api/mdm/catalogs/tax-affectation-types/PE/PE-99/activate',
      'POST /api/mdm/catalogs/tax-affectation-types/PE/PE-99/deactivate',
      'POST /api/mdm/catalogs/detraction-codes',
      'PUT /api/mdm/catalogs/detraction-codes/PE/PE-99',
      'POST /api/mdm/catalogs/detraction-codes/PE/PE-99/activate',
      'POST /api/mdm/catalogs/detraction-codes/PE/PE-99/deactivate',
      'POST /api/mdm/catalogs/tax-affectation-types/PE/PE-99/verify',
      'POST /api/mdm/catalogs/detraction-codes/PE/PE-99/verify',
    ]);
    const body = calls[5]?.init.body;
    expect(typeof body === 'string' ? JSON.parse(body) : body).toEqual({ code: 'PE-99', name: 'Y', rates });
    expect(calls[2]?.init.body).toBeUndefined();
  });

  it('tipos de operación y regímenes (API-MDM-005 OT y RG): rutas por código, PUT con el código y desactivar sin cuerpo', async () => {
    const { calls, gateway } = harness((call) =>
      call.init.method === 'GET' ? json({ items: [] }) : call.init.method === 'POST' && /\/operation-(types|regimes)$/.test(call.url) ? json({ code: 'EXPO-FRIO', version: 1 }, { status: 201 }) : noContent('"2"'),
    );
    const type = { code: 'EXPO-FRIO', name: 'Exportación refrigerada', regimeCode: 'EXPORT', customsCode: null, validFrom: '2026-11-03', validTo: null };
    await gateway.listOperationTypes({ includeInactive: true, asOf: null });
    await gateway.createOperationType(type);
    await expect(gateway.changeOperationType('EXPO-FRIO', type, 1)).resolves.toEqual({ version: 2 });
    await gateway.activateOperationType('BL-DIRECTO', 1);
    await gateway.deactivateOperationType('EXPO', { reason: null }, 2);
    await gateway.deactivateOperationType('IMPO', { reason: 'Duplicado' }, 2);
    await gateway.listOperationRegimes({ includeInactive: false, countryCode: 'PE' });
    await gateway.createOperationRegime({ code: 'CL-IMPORT', name: 'Importación', countryCode: 'CL', axis: 'CUSTOMS', validFrom: null, validTo: null });
    await gateway.changeOperationRegime('CABOTAGE', { code: 'CABOTAGE', name: 'Cabotaje', axis: 'COMMERCIAL', validFrom: '2026-11-01', validTo: null }, 1);
    await gateway.activateOperationRegime('CABOTAGE', 2);
    await gateway.deactivateOperationRegime('CABOTAGE', 2);
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'GET /api/mdm/logistics/operation-types?includeInactive=true',
      'POST /api/mdm/logistics/operation-types',
      'PUT /api/mdm/logistics/operation-types/EXPO-FRIO',
      'POST /api/mdm/logistics/operation-types/BL-DIRECTO/activate',
      'POST /api/mdm/logistics/operation-types/EXPO/deactivate',
      'POST /api/mdm/logistics/operation-types/IMPO/deactivate',
      'GET /api/mdm/logistics/operation-regimes?includeInactive=false&countryCode=PE',
      'POST /api/mdm/logistics/operation-regimes',
      'PUT /api/mdm/logistics/operation-regimes/CABOTAGE',
      'POST /api/mdm/logistics/operation-regimes/CABOTAGE/activate',
      'POST /api/mdm/logistics/operation-regimes/CABOTAGE/deactivate',
    ]);
    const body = calls[2]?.init.body;
    expect(typeof body === 'string' ? JSON.parse(body) : body).toEqual(type);
    expect(calls[4]?.init.body).toBeUndefined();
    expect(calls[5]?.init.body).toBe('{"reason":"Duplicado"}');
  });

  it('catálogos de contenedor (API-MDM-005 CT, CZ y CX): rutas por código, PUT con el código y sin TEU en el cuerpo', async () => {
    const { calls, gateway } = harness((call) =>
      call.init.method === 'GET' ? json({ items: [] }) : call.init.method === 'POST' && /\/container-[a-z]+$/.test(call.url) ? json({ code: 'X', version: 1 }, { status: 201 }) : noContent('"2"'),
    );
    const size = { code: '45', name: '45 pies', feet: 45, validFrom: null, validTo: null };
    await gateway.listContainerTypes({ includeInactive: true });
    await gateway.createContainerType({ code: 'OT', name: 'Techo abierto', isReefer: false, validFrom: null, validTo: null });
    await gateway.activateContainerType('RF', 1);
    await gateway.listContainerSizes({ includeInactive: false });
    await gateway.createContainerSize(size);
    await expect(gateway.changeContainerSize('45', size, 1)).resolves.toEqual({ version: 2 });
    await gateway.deactivateContainerSize('40', 3);
    await gateway.listContainerTechnologies({ includeInactive: true });
    await gateway.changeContainerTechnology('CA', { code: 'CA', name: 'Atmósfera controlada', validFrom: '2026-11-01', validTo: null }, 1);
    await gateway.deactivateContainerTechnology('CA', 2);
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'GET /api/mdm/logistics/container-types?includeInactive=true',
      'POST /api/mdm/logistics/container-types',
      'POST /api/mdm/logistics/container-types/RF/activate',
      'GET /api/mdm/logistics/container-sizes?includeInactive=false',
      'POST /api/mdm/logistics/container-sizes',
      'PUT /api/mdm/logistics/container-sizes/45',
      'POST /api/mdm/logistics/container-sizes/40/deactivate',
      'GET /api/mdm/logistics/container-technologies?includeInactive=true',
      'PUT /api/mdm/logistics/container-technologies/CA',
      'POST /api/mdm/logistics/container-technologies/CA/deactivate',
    ]);
    const body = calls[5]?.init.body;
    expect(typeof body === 'string' ? JSON.parse(body) : body).toEqual(size);
    expect(calls[2]?.init.body).toBeUndefined();
  });

  it('clases IMO (API-MDM-005 DG, DD y DI): el punto en la ruta, includeInactive siempre, motivo opcional y el libro en multipart', async () => {
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const result = { applied: false, sha256: 'a'.repeat(64), catalogVersion: 7, summary: { processed: 0, created: 0, updated: 0, unchanged: 0, rejected: 0, skipped: 0 }, rows: [] };
    const { calls, gateway } = harness((call) => {
      if (call.url.endsWith('/template')) return new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { headers: { 'Content-Type': xlsx } });
      if (/\/(preview|execute)$/.test(call.url)) return json(result);
      if (call.init.method === 'GET') return json({ items: [] });
      return call.init.method === 'POST' && call.url.endsWith('/dangerous-goods-divisions') ? json({ code: '2.4', version: 1 }, { status: 201 }) : noContent('"4"');
    });
    const validated = withResponseValidation(gateway);
    const division = { code: '2.1', classCode: '2', name: 'Gases inflamables', description: null, validFrom: null, validTo: null };
    await gateway.listDangerousGoodsClasses({ includeInactive: false });
    await gateway.changeDangerousGoodsClass('9', { code: '9', name: 'Varios', description: 'X', validFrom: null, validTo: null }, 3);
    await gateway.deactivateDangerousGoodsClass('7', { reason: 'Organización no opera material radiactivo' }, 2);
    await gateway.listDangerousGoodsDivisions({ classCode: '2', includeInactive: true });
    await expect(validated.createDangerousGoodsDivision({ ...division, code: '2.4' })).resolves.toEqual({ code: '2.4', version: 1 });
    await expect(gateway.changeDangerousGoodsDivision('2.1', division, 3)).resolves.toEqual({ version: 4 });
    await gateway.activateDangerousGoodsDivision('2.1', 4);
    await gateway.deactivateDangerousGoodsDivision('2.1', { reason: null }, 5);
    const template = await validated.downloadDangerousGoodsTemplate();
    const file = new File(['libro'], 'clases-imo.xlsx', { type: xlsx });
    await validated.previewDangerousGoodsImport(file);
    await validated.executeDangerousGoodsImport({ file, expectedSha256: 'a'.repeat(64), expectedCatalogVersion: 7 });
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'GET /api/mdm/logistics/dangerous-goods-classes?includeInactive=false',
      'PUT /api/mdm/logistics/dangerous-goods-classes/9',
      'POST /api/mdm/logistics/dangerous-goods-classes/7/deactivate',
      'GET /api/mdm/logistics/dangerous-goods-divisions?classCode=2&includeInactive=true',
      'POST /api/mdm/logistics/dangerous-goods-divisions',
      'PUT /api/mdm/logistics/dangerous-goods-divisions/2.1',
      'POST /api/mdm/logistics/dangerous-goods-divisions/2.1/activate',
      'POST /api/mdm/logistics/dangerous-goods-divisions/2.1/deactivate',
      'GET /api/mdm/logistics/dangerous-goods-imports/template',
      'POST /api/mdm/logistics/dangerous-goods-imports/preview',
      'POST /api/mdm/logistics/dangerous-goods-imports/execute',
    ]);
    const reason = calls[2]?.init.body;
    expect(typeof reason === 'string' ? JSON.parse(reason) : reason).toEqual({ reason: 'Organización no opera material radiactivo' });
    expect(calls[7]?.init.body).toBeUndefined();
    expect(template).toBeInstanceOf(Blob);
    expect(new Headers(calls[8]?.init.headers).get('Accept')).toBe(`${xlsx}, application/problem+json`);
    const execute = calls[10]?.init.body;
    expect(execute).toBeInstanceOf(FormData);
    if (!(execute instanceof FormData)) return;
    expect([execute.get('expectedSha256'), execute.get('expectedCatalogVersion')]).toEqual(['a'.repeat(64), '7']);
    expect(execute.get('file')).toBeInstanceOf(File);
    expect(new Headers(calls[10]?.init.headers).get('Content-Type')).toBeNull();
  });

  it('asociaciones puerto ↔ institución (PI-01 a PI-07): rutas por código, alta sin nulos, PUT con el nulo del GISIS y CSV tal cual', async () => {
    const { calls, gateway } = harness((call) => {
      if (call.url.includes('/imports')) return json({ dryRun: true, rows: 1, valid: 1, created: 0, errors: [] });
      if (call.init.method === 'GET') return json({ items: [], nextCursor: null, hasMore: false });
      return call.init.method === 'POST' && call.url.endsWith('/port-institutions') ? json({ code: 'PECLL-DPWORLD', version: 1 }, { status: 201 }) : noContent('"4"');
    });
    await gateway.listPortInstitutions({ search: 'dp world', unLocode: 'PECLL', institutionPartyId: null, status: 'active', limit: 50, cursor: null });
    await gateway.createPortInstitution({ portPlaceId: 'p1', institutionPartyId: 'i1', code: null, description: null, gisisNumber: 'PECLL-0046' });
    await expect(gateway.changePortInstitution('PECLL-DPWORLD', { code: 'PECLL-DPWORLD', description: 'Callao – DP World', gisisNumber: null }, 3)).resolves.toEqual({ version: 4 });
    await gateway.activatePortInstitution('PESVY-OPANDINA', 2);
    await gateway.deactivatePortInstitution('PECLL-APM', 1);
    const file = new File(['unLocode,institutionCode,code,description,gisisNumber\nPECLL,APM,,,'], 'asociaciones.csv', { type: 'application/vnd.ms-excel' });
    await expect(gateway.importPortInstitutions({ file, dryRun: true })).resolves.toMatchObject({ rows: 1 });
    await gateway.importPortInstitutions({ file, dryRun: false });
    expect(calls.map((call) => `${call.init.method ?? ''} ${call.url}`)).toEqual([
      'GET /api/mdm/logistics/port-institutions?search=dp+world&unLocode=PECLL&status=active&limit=50',
      'POST /api/mdm/logistics/port-institutions',
      'PUT /api/mdm/logistics/port-institutions/PECLL-DPWORLD',
      'POST /api/mdm/logistics/port-institutions/PESVY-OPANDINA/activate',
      'POST /api/mdm/logistics/port-institutions/PECLL-APM/deactivate',
      'POST /api/mdm/logistics/port-institutions/imports?dryRun=true',
      'POST /api/mdm/logistics/port-institutions/imports?dryRun=false',
    ]);
    expect(calls[1]?.init.body).toBe('{"portPlaceId":"p1","institutionPartyId":"i1","gisisNumber":"PECLL-0046"}');
    expect(calls[2]?.init.body).toBe('{"code":"PECLL-DPWORLD","description":"Callao – DP World","gisisNumber":null}');
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBe('"3"');
    expect(calls[3]?.init.body).toBeUndefined();
    const upload = calls[5]?.init;
    expect(upload?.body).toBeInstanceOf(Blob);
    expect(new Headers(upload?.headers).get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(new Headers(upload?.headers).get('If-Match')).toBeNull();
  });

  it('PI-07 con errores: el 422 import_invalid trae el informe en problem.importReport', async () => {
    const report = { dryRun: false, rows: 2, valid: 1, created: 0, errors: [{ line: 3, field: 'gisisNumber', code: 'logistics.port_institution.gisis_port_mismatch', message: 'El número GISIS PEPAI-0012 no es del puerto PECLL.' }] };
    const { gateway } = harness(() => json({ status: 422, code: 'logistics.port_institution.import_invalid', title: 'La carga tiene errores', ...report }, { status: 422 }));
    const error: unknown = await gateway.importPortInstitutions({ file: new Blob(['x']), dryRun: false }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MdmProblemError);
    expect(error instanceof MdmProblemError ? error.problem.importReport : null).toEqual(report);
  });

  it('declara la escalera territorial con If-None-Match y la cambia con If-Match', async () => {
    const { calls, gateway } = harness(() => noContent('"1"'));
    const schema = { levels: [], usesPostalCode: false, postalCodePattern: null };
    await gateway.declareTerritorialSchema('PE', schema);
    await gateway.changeTerritorialSchema('PE', schema, 1);
    expect(new Headers(calls[0]?.init.headers).get('If-None-Match')).toBe('*');
    expect(new Headers(calls[1]?.init.headers).get('If-Match')).toBe('"1"');
  });

  it('declara lo regional del país con If-None-Match, lo cambia con If-Match y pide las monedas inactivas (API-MDM-006)', async () => {
    const { calls, gateway } = harness(({ url }) => (url.includes('currencies') ? json({ items: [] }) : noContent('"1"')));
    const settings = { currencyCodes: ['CLP'], timeZones: ['America/Santiago'], formatLocale: 'es-CL', measurementSystem: 'metric', weekStart: 1, clockCycle: 'h23' } as const;
    await gateway.saveCountrySettings('CL', settings, null);
    await gateway.saveCountrySettings('CL', settings, 1);
    await gateway.listCurrencies({ includeInactive: true });
    expect(calls.map((call) => call.url)).toEqual(['/api/mdm/catalogs/regional-settings/CL', '/api/mdm/catalogs/regional-settings/CL', '/api/mdm/catalogs/currencies?includeInactive=true']);
    expect(new Headers(calls[0]?.init.headers).get('If-None-Match')).toBe('*');
    expect(new Headers(calls[1]?.init.headers).get('If-Match')).toBe('"1"');
  });

  it('RS-05 a RS-08: la moneda por su código, y con If-Match todo menos el alta', async () => {
    const { calls, gateway } = harness(({ init }) => (init.method === 'POST' && init.body !== undefined ? json({ code: 'GBP', version: 1 }, { status: 201 }) : noContent('"4"')));
    const input = { numericCode: '826', name: 'Libra', minorUnits: 2 };
    expect(await gateway.registerCurrency({ code: 'GBP', ...input })).toEqual({ code: 'GBP', version: 1 });
    expect(await gateway.changeCurrency('GBP', input, 3)).toEqual({ version: 4 });
    await gateway.deactivateCurrency('GBP', 3);
    await gateway.activateCurrency('GBP', 3);
    expect(calls.map((call) => `${String(call.init.method)} ${call.url}`)).toEqual([
      'POST /api/mdm/catalogs/currencies',
      'PUT /api/mdm/catalogs/currencies/GBP',
      'POST /api/mdm/catalogs/currencies/GBP/deactivate',
      'POST /api/mdm/catalogs/currencies/GBP/activate',
    ]);
    expect(calls.map((call) => new Headers(call.init.headers).get('If-Match'))).toEqual([null, '"3"', '"3"', '"3"']);
  });

  it('CO-04, SC-02 a SC-06 y SL-02 a SL-04: rutas por código codificado, If-Match en lo que cambia y sin nulos en el cuerpo', async () => {
    const { calls, gateway } = harness((call) => (call.init.method === 'POST' && !call.url.includes('activate') ? json({ id: '90000000-0000-4000-8000-000000000001', version: 1 }, { status: 201 }) : noContent('"4"')));
    const input = { name: 'Ubigeo INEI', authority: 'INEI', countryCode: null, appliesTo: ['AdministrativeDivision'] as const, valuePattern: '^[0-9]{6}$', maxLength: 6, prefixRule: 'ParentValue' as const, isCanonical: true, defaultSourceCode: 'INEI' };
    await gateway.updateCountry('PE', { officialName: 'Perú', englishName: null }, 3);
    await gateway.registerCodeScheme({ ...input, code: 'AR-INDEC' });
    await gateway.updateCodeScheme('UBIGEO/INEI', input, 3);
    await gateway.deactivateCodeScheme('UBIGEO-INEI', { reason: null }, 3);
    await gateway.activateCodeScheme('UBIGEO-INEI', { reason: 'Vuelve' }, 3);
    await gateway.registerSource({ code: 'INDEC', authority: 'INDEC', licenseName: 'Uso interno', licenseUrl: null, attributionText: null });
    await gateway.updateSourceLicense('INDEC', { licenseName: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', redistribution: 'RedistributableWithAttribution', attributionText: 'Fuente: INDEC', confirmedOn: '2026-11-04', evidenceRef: 'Correo del 2026-11-03' }, 3);
    expect(calls.map((call) => [call.init.method, call.url, new Headers(call.init.headers).get('If-Match')])).toEqual([
      ['PUT', '/api/mdm/geo/countries/PE', '"3"'],
      ['POST', '/api/mdm/geo/code-schemes', null],
      ['PUT', '/api/mdm/geo/code-schemes/UBIGEO%2FINEI', '"3"'],
      ['POST', '/api/mdm/geo/code-schemes/UBIGEO-INEI/deactivate', '"3"'],
      ['POST', '/api/mdm/geo/code-schemes/UBIGEO-INEI/activate', '"3"'],
      ['POST', '/api/mdm/geo/sources', null],
      ['PUT', '/api/mdm/geo/sources/INDEC/license', '"3"'],
    ]);
    expect(calls[0]?.init.body).toBe('{"officialName":"Perú"}');
    expect(calls[1]?.init.body).not.toContain('countryCode');
    expect(calls[3]?.init.body).toBe('{}');
    expect(calls[5]?.init.body).toBe('{"code":"INDEC","authority":"INDEC","licenseName":"Uso interno"}');
  });

  it('SC-03 y SL-03 leen un esquema y una fuente por su código', async () => {
    const { calls, gateway } = harness(() => json({}));
    await gateway.getCodeScheme('UN-LOCODE');
    await gateway.getSource('UNECE');
    expect(calls.map((call) => call.url)).toEqual(['/api/mdm/geo/code-schemes/UN-LOCODE', '/api/mdm/geo/sources/UNECE']);
  });

  it('reubica el lugar con POST /move y fija su punto de referencia con PUT, los dos con If-Match (PL-12 y PL-13)', async () => {
    const { calls, gateway } = harness(() => noContent('"4"'));
    await gateway.movePlace('pl1', { newParentId: 'pl2', reason: 'Error de carga' }, 3);
    await gateway.putGeoReference('pl1', { latitude: -12.1, longitude: -77, precision: 'Exact', sourceCode: 'INEI', sourceVersion: null }, 4);
    expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual(['POST /api/mdm/geo/places/pl1/move', 'PUT /api/mdm/geo/places/pl1/geo-reference']);
    expect(new Headers(calls[0]?.init.headers).get('If-Match')).toBe('"3"');
    expect(new Headers(calls[1]?.init.headers).get('If-Match')).toBe('"4"');
    expect(calls[0]?.init.body).toBe('{"newParentId":"pl2","reason":"Error de carga"}');
    expect(calls[1]?.init.body).toBe('{"latitude":-12.1,"longitude":-77,"precision":"Exact","sourceCode":"INEI"}');
  });

  it('pide la ficha del lugar completa y los resultados con su ruta', async () => {
    const { calls, gateway } = harness(() => json({}));
    await gateway.getPlace('pl1');
    await gateway.resolvePlace({ scheme: 'UBIGEO-INEI', value: '150101', asOf: null });
    expect(calls.map((call) => call.url)).toEqual(['/api/mdm/geo/places/pl1?view=full', '/api/mdm/geo/places/resolve?scheme=UBIGEO-INEI&value=150101&view=path']);
  });

  it('una escritura sin ETag ni versión en el cuerpo falla cerrada', async () => {
    const { gateway } = harness(() => new Response(null, { status: 204 }));
    await expect(gateway.archiveParty('p1', 3)).rejects.toBeInstanceOf(MdmContractError);
  });

  it('un Problem Details del contrato es MdmProblemError con su estado y código', async () => {
    const problem = { type: 'about:blank', title: 'Conflicto de versión', status: 412, code: 'precondition.failed', instance: 'req-9' };
    const { gateway } = harness(() => json(problem, { status: 412 }));
    const error = await gateway.suspendParty('p1', { reason: null }, 1).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(MdmProblemError);
    expect((error as MdmProblemError).problem.code).toBe('precondition.failed');
    expect((error as MdmProblemError).correlation).toBe('req-9');
  });

  it('un 401 del BFF sin Problem Details sigue siendo auth.unauthenticated', async () => {
    const { gateway } = harness(() => new Response('', { status: 401 }));
    const error = await gateway.getParty('p1').catch((caught: unknown) => caught);
    expect((error as MdmProblemError).problem).toMatchObject({ status: 401, code: 'auth.unauthenticated' });
  });

  it('un 503 del BFF y un fallo de red son MdmNetworkError; una petición cancelada no', async () => {
    const down = harness(() => new Response('<html>', { status: 503 }));
    await expect(down.gateway.getParty('p1')).rejects.toBeInstanceOf(MdmNetworkError);
    const offline = harness(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(offline.gateway.getParty('p1')).rejects.toBeInstanceOf(MdmNetworkError);
    const aborted = harness(() => {
      throw new DOMException('cancelada', 'AbortError');
    });
    await expect(aborted.gateway.getParty('p1')).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('una respuesta de éxito fuera de contrato no llega a la interfaz (frontera validada)', async () => {
    const { gateway } = harness(() => json({ id: 'no-es-un-uuid' }, { status: 201 }));
    await expect(withResponseValidation(gateway).registerParty({
      type: 'ORGANIZATION',
      code: 'ACME',
      legalName: 'Acme',
      tradeName: null,
      primaryIdentifier: { countryCode: 'PE', schemeCode: 'RUC', value: '20100412447', validFrom: null },
      roles: [],
    })).rejects.toBeInstanceOf(MdmContractError);
  });
});

/** Cuerpo JSON de una llamada: falla si no es texto. */
function jsonBody(call: Call | undefined): unknown {
  const body = call?.init.body;
  if (typeof body !== 'string') throw new Error('El cuerpo no es JSON');
  return JSON.parse(body);
}

/** `Blob.text()` no existe en jsdom: se lee con `FileReader`. */
function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('No se pudo leer'));
    reader.readAsText(blob);
  });
}

describe('cliente HTTP: puertos e importaciones (API-MDM-003 TL-01, TL-02, TL-04, IM-01 a IM-07)', () => {
  const PLACE = '7c1d9e2a-4b3f-4a6e-8d50-2e9f1a6c0c11';
  const BATCH = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

  it('TL-01 envía el filtro de origen y las funciones repetidas; TL-02 y TL-04 van a sus rutas con If-Match en la corrección', async () => {
    const { calls, gateway } = harness((call) => (call.init.method === 'PUT' ? noContent('"4"') : json({ items: [], id: PLACE, version: 1 }, { status: call.init.method === 'POST' ? 201 : 200 })));
    await gateway.searchTradeLocations({ countryCode: 'PE', unLocode: null, name: 'cal', functions: ['SEAPORT', 'AIRPORT'], uneceStatus: null, usableInTradeDocuments: true, origin: 'Manual', includeSites: false, asOf: null, limit: 25, cursor: 'abc' });
    expect(calls[0]?.url).toBe('/api/mdm/geo/trade-locations?countryCode=PE&name=cal&function=SEAPORT&function=AIRPORT&usableInTradeDocuments=true&origin=Manual&limit=25&cursor=abc');
    await gateway.registerTradeLocation({ unLocode: 'PEXYZ', officialName: 'X', nameWithoutDiacritics: null, parentId: PLACE, functions: ['SEAPORT'], uneceStatus: 'RQ', uneceStatusDate: '2026-11-03', iataCode: null, geoReference: null, sourceCode: 'UNECE', sourceVersion: null, reason: 'Motivo' });
    expect(calls[1]?.url).toBe('/api/mdm/geo/trade-locations');
    expect(jsonBody(calls[1])).toEqual({ unLocode: 'PEXYZ', officialName: 'X', parentId: PLACE, functions: ['SEAPORT'], uneceStatus: 'RQ', uneceStatusDate: '2026-11-03', sourceCode: 'UNECE', reason: 'Motivo' });
    await expect(gateway.updateTradeAttributes(PLACE, { functions: ['SEAPORT'], uneceStatus: 'AI', uneceStatusDate: null, iataCode: null, reason: 'Motivo' }, 3)).resolves.toEqual({ version: 4 });
    expect(calls[2]?.url).toBe(`/api/mdm/geo/trade-locations/${PLACE}/trade-attributes`);
    expect(jsonBody(calls[2])).toEqual({ functions: ['SEAPORT'], uneceStatus: 'AI', iataCode: null, reason: 'Motivo' });
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBe('"3"');
  });

  it('LO-12 envía la dirección en el cuerpo, nunca en la URL, y un 503 llega con su código', async () => {
    const license = { sourceCode: 'AMAZON_LOCATION', authority: 'Amazon Web Services', name: 'AWS Service Terms', url: 'https://aws.amazon.com/service-terms/', attributionText: 'Datos' };
    const request = { countryCode: 'PE', geoPlaceId: PLACE, address: { line1: 'Av. Argentina 100', localityText: null, administrativeAreaText: null, postalCode: null } };
    const { calls, gateway } = harness(() => json({ items: [{ latitude: -12.05, longitude: -77.13, precision: 'Address', label: 'Av. Argentina 100', isEstimated: false }], license }));
    await expect(withResponseValidation(gateway).proposeSiteLocationPoints(request)).resolves.toMatchObject({ items: [{ confidence: null }], license });
    expect(calls[0]?.url).toBe('/api/mdm/locations/point-proposals');
    expect(jsonBody(calls[0])).toMatchObject({ countryCode: 'PE', geoPlaceId: PLACE, address: { line1: 'Av. Argentina 100' } });
    const down = harness(() => new Response(JSON.stringify({ status: 503, title: 'x', code: 'geocoding.unavailable' }), { status: 503, headers: { 'Content-Type': 'application/problem+json' } }));
    await expect(down.gateway.proposeSiteLocationPoints(request)).rejects.toMatchObject({ problem: { status: 503, code: 'geocoding.unavailable' } });
  });

  it('IM-02 sube el archivo como multipart, sin Content-Type JSON, con los metadatos como parte JSON', async () => {
    const { calls, gateway } = harness(() => json({ id: BATCH, status: 'Received', version: 1 }, { status: 202 }));
    const file = new File(['PE,PEPAI'], 'loc252csv.csv');
    await expect(gateway.uploadImport({ file, metadata: { sourceCode: 'UNECE', sourceVersion: 'UN/LOCODE 2025-2', dataCutoffDate: '2025-12-31', format: 'UNLOCODE_CSV', countryCode: null } })).resolves.toMatchObject({ status: 'Received' });
    const body = calls[0]?.init.body;
    expect(body).toBeInstanceOf(FormData);
    expect(new Headers(calls[0]?.init.headers).get('Content-Type')).toBeNull();
    const metadata = (body as FormData).get('metadata');
    expect(metadata).toBeInstanceOf(Blob);
    expect(JSON.parse(await readBlob(metadata as Blob))).toEqual({ sourceCode: 'UNECE', sourceVersion: 'UN/LOCODE 2025-2', dataCutoffDate: '2025-12-31', format: 'UNLOCODE_CSV' });
    expect(((body as FormData).get('file') as File).name).toBe('loc252csv.csv');
  });

  describe('tiempo límite de IM-02', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('la subida no se corta a los 15 s, las demás peticiones sí, y espera como mucho 90 s', async () => {
      vi.useFakeTimers();
      // `AbortSignal.timeout` usa el reloj real: se reemplaza por uno que sigue el de la prueba.
      vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException('agotado', 'TimeoutError')), ms);
        return controller.signal;
      });
      const fetchFn: typeof fetch = (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('agotado', 'TimeoutError')));
        });
      const gateway = createHttpMdmGateway(createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => null, timeoutMs: 15_000 }));
      const outcomes: Record<string, unknown> = {};
      const metadata = { sourceCode: 'UNECE', sourceVersion: 'UN/LOCODE 2025-2', dataCutoffDate: '2025-12-31', format: 'UNLOCODE_CSV', countryCode: null } as const;
      void gateway.uploadImport({ file: new File(['PE,PEPAI'], 'loc252csv.csv'), metadata }).catch((error: unknown) => (outcomes.upload = error));
      void gateway.getImport(BATCH).catch((error: unknown) => (outcomes.read = error));
      void gateway.registerPostalZone({} as never).catch((error: unknown) => (outcomes.write = error));

      await vi.advanceTimersByTimeAsync(15_000);
      expect(outcomes.read).toMatchObject({ name: 'MdmNetworkError', timedOut: true });
      expect(outcomes.write).toMatchObject({ name: 'MdmNetworkError', timedOut: true });
      await vi.advanceTimersByTimeAsync(74_999);
      expect(outcomes.upload).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcomes.upload).toMatchObject({ name: 'MdmNetworkError', timedOut: true, correlation: 'mdm-http-upload-0001' });
    });
  });

  it('IM-01 envía la fuente y pagina por cursor; la página validada no tiene total', async () => {
    const { calls, gateway } = harness(() => json({ items: [], nextCursor: null, hasMore: false }));
    await expect(withResponseValidation(gateway).listImports({ status: null, sourceCode: 'UNECE', limit: 20, cursor: null })).resolves.toEqual({ items: [], nextCursor: null, hasMore: false });
    expect(calls[0]?.url).toBe('/api/mdm/geo/imports?sourceCode=UNECE&limit=20');
  });

  it('IM-04 a IM-07: filtros de diferencias, decisiones, aprobación (202) y rechazo con la versión del lote', async () => {
    const { calls, gateway } = harness((call) => {
      if (call.url.endsWith('/approve')) return json({ id: BATCH, status: 'Applying', version: 3 }, { status: 202 });
      if (call.init.method === 'POST') return noContent('"2"');
      return json({ items: [] });
    });
    await gateway.listImportDiffs(BATCH, { kind: 'Changed', requiresDecision: true, decision: null, applyStatus: null, limit: 25, cursor: null });
    expect(calls[0]?.url).toBe(`/api/mdm/geo/imports/${BATCH}/diffs?kind=Changed&requiresDecision=true&limit=25`);
    await gateway.decideImportDiffs(BATCH, { decisions: [{ diffId: PLACE, decision: 'Accept' }] }, 1);
    expect(calls[1]?.url).toBe(`/api/mdm/geo/imports/${BATCH}/diff-decisions`);
    await expect(gateway.approveImport(BATCH, { reason: null }, 2)).resolves.toMatchObject({ status: 'Applying' });
    expect(new Headers(calls[2]?.init.headers).get('If-Match')).toBe('"2"');
    await gateway.rejectImport(BATCH, { reason: 'Archivo equivocado' }, 3);
    expect(jsonBody(calls[3])).toEqual({ reason: 'Archivo equivocado' });
  });
});

describe('cliente HTTP: sucesiones, zonas postales y nombres (API-MDM-003 0.20.0, D-079)', () => {
  const SUCCESSION = '77777777-7777-4777-8777-777777777777';
  const OTHER = '88888888-8888-4888-8888-888888888888';
  const PLACE = '7c1d9e2a-4b3f-4a6e-8d50-2e9f1a6c0c11';
  const ifMatch = (call: Call | undefined) => new Headers(call?.init.headers).get('If-Match');

  it('SU-01 y PZ-01 envían solo los filtros con valor', async () => {
    const { calls, gateway } = harness(() => json({ items: [], hasMore: false }));
    await gateway.listSuccessions({ status: 'Proposed', type: null, placeId: null, effectiveFrom: null, effectiveTo: null, limit: 20, cursor: null });
    await gateway.listPostalZones({ countryCode: 'PE', code: '150', placeId: null, currentOnly: true, limit: 20, cursor: null });
    expect(calls.map(({ url }) => url)).toEqual(['/api/mdm/geo/successions?status=Proposed&limit=20', '/api/mdm/geo/postal-zones?countryCode=PE&code=150&currentOnly=true&limit=20']);
  });

  it('SU-04, SU-07 y SU-08 mandan cada una la versión que les toca', async () => {
    const { calls, gateway } = harness((call) =>
      call.url.endsWith('/approve') ? json({ successionId: SUCCESSION, status: 'Approved', version: 2, affectedAddresses: { totalCount: 0, otherTenantsCount: 3, items: [] } }) : noContent('"2"'),
    );
    await expect(withResponseValidation(gateway).approveSuccession(SUCCESSION, { reason: null }, 1)).resolves.toMatchObject({ affectedAddresses: { otherTenantsCount: 3, next: null } });
    await gateway.resolveAffectedAddress(SUCCESSION, OTHER, { decision: 'Keep', targetPlaceId: null, reason: null }, 1);
    await gateway.retrySuccessionParticipant(SUCCESSION, OTHER, { reason: null }, 4);
    expect(calls.map(({ url }) => url)).toEqual([
      `/api/mdm/geo/successions/${SUCCESSION}/approve`,
      `/api/mdm/geo/successions/${SUCCESSION}/affected-addresses/${OTHER}/resolve`,
      `/api/mdm/geo/successions/${SUCCESSION}/participants/${OTHER}/retry`,
    ]);
    expect(calls.map(ifMatch)).toEqual(['"1"', '"1"', '"4"']);
    expect(jsonBody(calls[1])).toEqual({ decision: 'Keep' });
  });

  it('PZ-04 reemplaza los lugares y PL-08 vence un nombre con la versión del lugar', async () => {
    const { calls, gateway } = harness(() => noContent('"6"'));
    await gateway.replacePostalZonePlaces(OTHER, [PLACE], 5);
    await gateway.expirePlaceName(PLACE, OTHER, { validTo: '2026-12-31', reason: null }, 5);
    expect(calls[0]).toMatchObject({ url: `/api/mdm/geo/postal-zones/${OTHER}/places`, init: { method: 'PUT' } });
    expect(jsonBody(calls[0])).toEqual({ placeIds: [PLACE] });
    expect(calls[1]).toMatchObject({ url: `/api/mdm/geo/places/${PLACE}/names/${OTHER}/expire`, init: { method: 'POST' } });
    expect(ifMatch(calls[1])).toBe('"5"');
  });

  it('una dirección afectada sin la versión de su decisión se rechaza: no habría con qué escribirla', async () => {
    const address = { reviewId: OTHER, ownerType: 'Location', locationId: OTHER, code: 'PLANTA', currentPlaceId: PLACE, candidatePlaceIds: [SUCCESSION], reviewStatus: 'Pending' };
    const query = { reviewStatus: null, limit: 20, cursor: null };
    const page = (item: object) => withResponseValidation(harness(() => json({ items: [item], hasMore: false })).gateway).listAffectedAddresses(SUCCESSION, query);
    await expect(page({ ...address, version: 1 })).resolves.toMatchObject({ items: [{ partyId: null, establishmentId: null, version: 1 }] });
    await expect(page(address)).rejects.toBeInstanceOf(MdmContractError);
  });
});
