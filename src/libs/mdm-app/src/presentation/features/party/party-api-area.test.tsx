import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PARTY_PAGE_PRELOAD_TIMEOUT, preloadPartyPage } from '../../../testing/party-fixtures.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/**
 * Socios de negocio con `mdm-api` detrás (D-074, G-741): sus pantallas hablan solo con la API y no pintan lo que esta aún no
 * guarda; el resto de MDM sigue en el simulador.
 */

const PARTY_ID = '0196f000-0000-7000-8000-000000000001';
const SITE_ID = '0196f000-0000-7000-8000-000000000002';
const COUNTRY_ID = '0196f000-0000-7000-8000-000000000010';
const DEPARTMENT_ID = '0196f000-0000-7000-8000-000000000011';
const PROVINCE_ID = '0196f000-0000-7000-8000-000000000012';
const DISTRICTS = { Lima: '0196f000-0000-7000-8000-000000000013', Miraflores: '0196f000-0000-7000-8000-000000000014' } as const;
const IDENTIFIER = {
  identifierId: '0196f000-0000-7000-8000-000000000003',
  countryCode: 'PE',
  schemeCode: 'RUC',
  value: '20100130204',
  isPrimary: true,
  validFrom: '2026-01-01',
  validTo: null,
  isCurrent: true,
};
const SITE = {
  id: SITE_ID,
  partyId: PARTY_ID,
  code: 'CENTRAL',
  kindCode: 'OFFICE',
  name: 'Oficina central',
  taxEstablishmentCode: null,
  isPrincipal: true,
  isActive: true,
  isClosed: false,
  closedAt: null,
  closedBy: null,
  address: { line1: 'Av. Real 100', line2: null, geoPlaceId: DISTRICTS.Lima, geoPlace: { id: DISTRICTS.Lima, officialName: 'Lima', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150101' } }, ubigeo: '150101', department: 'Lima', province: 'Lima', district: 'Lima', postalCode: null, countryCode: 'PE', reference: null },
  purposes: [{ purposeCode: 'BILLING', isDefault: true }],
};
const PARTY = {
  id: PARTY_ID,
  type: 'ORGANIZATION',
  code: 'REAL_SAC',
  legalName: 'Real S.A.C.',
  tradeName: null,
  status: 'Active',
  version: 3,
  createdAt: '2026-12-25T10:00:00Z',
  createdBy: 'ana',
  updatedAt: null,
  updatedBy: null,
  identifiers: [IDENTIFIER],
  // `INTERNAL_COMPANY` abre «Unidades de negocio».
  roles: [
    {
      roleId: '0196f000-0000-7000-8000-000000000004',
      roleTypeCode: 'INTERNAL_COMPANY',
      status: 'Active',
      validFrom: '2026-01-01',
      validTo: null,
      isCurrent: true,
      companyPartyId: null,
      companyParty: null,
    },
  ],
  establishments: [SITE],
  classifications: [],
};
const SUMMARY = {
  id: PARTY_ID,
  type: 'ORGANIZATION',
  code: 'REAL_SAC',
  legalName: 'Real S.A.C.',
  tradeName: null,
  status: 'Active',
  primaryIdentifier: IDENTIFIER,
  currentRoleTypeCodes: ['INTERNAL_COMPANY'],
  version: 3,
  updatedAt: null,
};
const ROLE_TYPE = {
  code: 'INTERNAL_COMPANY',
  name: 'Empresa del grupo (API)',
  description: null,
  unEdifact3035Code: null,
  allowedPartyTypes: ['ORGANIZATION'],
  requiresFiscalIdentifier: false,
  allowsBusinessUnits: true,
  isActive: true,
  version: 1,
  createdAt: '2026-12-25T10:00:00Z',
  createdBy: 'mdm',
  updatedAt: null,
  updatedBy: null,
};

const AUDIT = { createdAt: '2026-12-25T10:00:00Z', createdBy: 'mdm', updatedAt: null, updatedBy: null };
const UNIT = { ...AUDIT, code: 'DEPOT', name: 'Depósito de la API', description: null, isActive: true, version: 1 };
const ASSIGNMENT = {
  ...AUDIT, id: '0196f000-0000-7000-8000-000000000017', partyId: PARTY_ID, partyVersion: 3, partyRoleId: PARTY.roles[0]?.roleId, businessUnitCode: UNIT.code, businessUnitName: UNIT.name, businessUnitIsActive: true,
  validFrom: '2026-01-01', validTo: null, status: 'Active', displayStatus: 'Current', asOf: '2026-12-31', isCurrent: true, isEffective: true, effectiveness: 'full', observations: null, systems: [], endedAt: null, endedBy: null,
};
const FILLING_SITE = {
  ...AUDIT, id: '0196f000-0000-7000-8000-000000000020', partyId: PARTY_ID, establishmentId: SITE_ID, code: 'P1', name: 'Planta de la API', kindCode: 'PACKING_PLANT', status: 'Active',
  validFrom: '2026-01-01', validTo: null, isCurrent: true, location: null, locationId: null, accessReference: null, maxSimultaneousContainers: 4, acceptsReefer: false,
  acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: [], scheduleNotes: null, observations: null, closedAt: null, closedBy: null, zones: [],
};
const KIND = {
  ...AUDIT, code: 'PARENT_OF', name: 'Matriz de (API)', fromLabel: 'Matriz', toLabel: 'Filial', isActive: true,
  fromRoleTypeCodes: [], toRoleTypeCodes: [], fromRoleRequired: false, toRoleRequired: false, version: 1,
};
const RELATIONSHIP = {
  ...AUDIT, id: '0196f000-0000-7000-8000-000000000018', fromPartyId: PARTY_ID, toPartyId: '0196f000-0000-7000-8000-000000000019',
  fromParty: { code: 'REAL_SAC', legalName: 'Real S.A.C.' }, toParty: { code: 'FILIAL', legalName: 'Filial real S.A.' },
  kindCode: 'PARENT_OF', validFrom: '2026-01-01', validTo: '2026-02-01', isCurrent: false, status: 'Ended', version: 2,
};
const reference = (externalKey: string, syncStatus: string) => ({
  ...AUDIT, id: `0196f000-0000-7000-8000-0000000000${externalKey}`, systemCode: 'SAP', systemInstance: null, externalObjectType: 'PLANT', externalKey,
  mdmObjectType: 'ESTABLISHMENT', mdmObjectId: SITE_ID, partyId: PARTY_ID, syncStatus, lastSyncedVersion: null, reconciled: true, version: 1,
});
const LICENSE = { redistribution: 'InternalOnly', attributionText: null };
const LEVEL_NAMES = ['Departamento', 'Provincia', 'Distrito'] as const;
const levelOf = (order: 1 | 2 | 3) => ({
  order,
  canonicalLabel: `ADM${String(order)}`,
  localLabel: LEVEL_NAMES[order - 1],
  canonicalSchemeCode: 'UBIGEO-INEI',
  isAddressLevel: order === 3,
  placeCount: 1,
});
const ref = (id: string, level: number, officialName: string, value: string | null) => ({
  id,
  type: level === 0 ? 'Country' : 'AdministrativeDivision',
  status: 'Active',
  level,
  officialName,
  canonicalCode: value === null ? null : { schemeCode: 'UBIGEO-INEI', value },
});
const summary = (place: ReturnType<typeof ref>, parentId: string, path: string) => ({
  ...place, countryCode: 'PE', matchedName: null, parentId, path, displayPath: place.officialName, redactedSchemes: [], version: 1,
});
const DEPARTMENT = summary(ref(DEPARTMENT_ID, 1, 'Lima', '15'), COUNTRY_ID, 'PE/15');
const PROVINCE = summary(ref(PROVINCE_ID, 2, 'Lima', '1501'), DEPARTMENT_ID, 'PE/15/1501');
const LIMA = summary(ref(DISTRICTS.Lima, 3, 'Lima', '150101'), PROVINCE_ID, 'PE/15/1501/150101');
const MIRAFLORES = summary(ref(DISTRICTS.Miraflores, 3, 'Miraflores', '150122'), PROVINCE_ID, 'PE/15/1501/150122');
const pageOf = (items: readonly unknown[]) => ({ items, page: 1, pageSize: 100, totalCount: items.length, totalPages: 1 });

/** PL-01 según el padre que se pide, como hace la cascada. */
function placesUnder(query: URLSearchParams) {
  const parent = query.get('parentId');
  if (parent === PROVINCE_ID) return pageOf([LIMA, MIRAFLORES]);
  return pageOf(parent === DEPARTMENT_ID ? [PROVINCE] : [DEPARTMENT]);
}

/** Rutas que la API sirve hoy; cualquier otra responde `404`, como el servidor. */
const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/geo/countries': { items: [{ alpha2: 'PE', alpha3: 'PER', numeric: '604', placeId: '33333333-3333-4333-8333-333333333333', officialName: 'Perú', status: 'Active' }] },
  '/api/mdm/parties': { items: [SUMMARY], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 },
  [`/api/mdm/parties/${PARTY_ID}`]: PARTY,
  [`/api/mdm/parties/${PARTY_ID}/establishments`]: { items: [SITE] },
  '/api/mdm/geo/countries/PE/territorial-schema': { ...AUDIT, countryCode: 'PE', levels: [levelOf(1), levelOf(2), levelOf(3)], usesPostalCode: true, postalCodePattern: '^[0-9]{5}$', version: 1 },
  '/api/mdm/geo/countries/PE/address-format': {
    countryCode: 'PE',
    isGeneric: false,
    lineOrder: [['line1'], ['line2'], ['locality', 'postalCode'], ['administrativeArea']],
    requiredFields: ['line1', 'locality'],
    labels: { line1: 'Dirección', line2: 'Complemento', locality: 'Distrito', administrativeArea: 'Provincia y departamento', postalCode: 'Código postal' },
    version: 1,
  },
  '/api/mdm/geo/places': placesUnder,
  // Al editar una dirección propia se mira si ya hay un sitio en ella (LO-10).
  '/api/mdm/locations/duplicate-candidates': { items: [], hasMore: false },
  [`/api/mdm/geo/places/${DISTRICTS.Lima}`]: {
    ...AUDIT, ...LIMA, levelLabel: 'Distrito', validFrom: null, validTo: null, isCurrent: true,
    names: [], geoReference: null, tradeLocation: null, successions: [], childCount: 0, license: LICENSE,
    codes: [{ codeId: '0196f000-0000-7000-8000-000000000015', schemeCode: 'UBIGEO-INEI', value: '150101', authority: 'INEI', isCanonical: true, validTo: null, isCurrent: true, source: { code: 'INEI', version: null }, license: LICENSE }],
    ancestors: [ref(COUNTRY_ID, 0, 'Perú', null), ref(DEPARTMENT_ID, 1, 'Lima', '15'), ref(PROVINCE_ID, 2, 'Lima', '1501')],
  },
  [`/api/mdm/parties/${PARTY_ID}/establishments/${SITE_ID}/filling-sites`]: { items: [FILLING_SITE] },
  '/api/mdm/catalogs/filling-site-kinds': { items: [{ code: 'PACKING_PLANT', name: 'Planta de empaque (propuesta)', isActive: true }] },
  '/api/mdm/catalogs/party-role-types': { items: [ROLE_TYPE] },
  '/api/mdm/catalogs/external-systems': {
    items: [{ ...AUDIT, id: '0196f000-0000-7000-8000-000000000016', code: 'SAP', name: 'SAP de la API', description: null, origin: 'GROUP', acceptsReferences: true, instances: [], objectTypes: [{ code: 'PLANT', name: 'Centro', isActive: true, appliesTo: ['PARTY'] }], isActive: true, version: 1 }],
  },
  '/api/mdm/catalogs/business-units': { items: [UNIT], catalogVersion: 1 },
  '/api/mdm/catalogs/relationship-kinds': { items: [KIND] },
  [`/api/mdm/parties/${PARTY_ID}/business-units`]: { items: [ASSIGNMENT] },
  '/api/mdm/party-relationships': { items: [RELATIONSHIP], page: 1, pageSize: 100, totalCount: 1, totalPages: 1 },
  '/api/mdm/external-references': pageOf([reference('41', 'Linked'), { ...reference('42', 'Unlinked'), updatedAt: '2026-12-30T10:00:00Z', updatedBy: 'ana' }]),
  '/api/mdm/service-usage-assignments': {
    items: [{
      id: '0196f000-0000-7000-8000-000000000095', serviceId: '0196f000-0000-7000-8000-000000000096', serviceVersion: 3, serviceCode: 'DIST-API', serviceStatus: 'Active', usageKind: 'SALE',
      partyId: PARTY_ID, partyCode: 'REAL_SAC', businessUnitCode: 'DEPOT', status: 'Active', displayStatus: 'Current', validFrom: '2026-01-01', validTo: null, asOf: '2026-12-31', isCurrent: true,
      isEffective: true, endedAt: null, endedBy: null, endReason: null, createdAt: '2026-12-31T10:00:00Z', createdBy: 'ana',
    }],
    nextCursor: null, hasMore: false,
  },
  '/api/mdm/business-unit-assignments': { items: [{ ...ASSIGNMENT, partyCode: 'REAL_SAC', partyLegalName: 'Real S.A.C.', partyStatus: 'Active' }], nextCursor: null, hasMore: false },
  '/api/mdm/catalogs/identifier-schemes': { items: [] },
  '/api/mdm/catalogs/party-classification-schemes': { items: [] },
  '/api/mdm/catalogs/establishment-kinds': { items: [{ code: 'OFFICE', name: 'Oficina', isSupported: true, isActive: true }] },
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: unknown;
}

const sent: Sent[] = [];

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, query: url.searchParams, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
  const headers = { 'Content-Type': 'application/json' };
  if (method === 'PUT') return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"4"' } }));
  const served = SERVED[url.pathname];
  const body = typeof served === 'function' ? (served as (query: URLSearchParams) => unknown)(url.searchParams) : served;
  return Promise.resolve(body === undefined ? new Response(null, { status: 404 }) : new Response(JSON.stringify(body), { status: 200, headers }));
}

/** Solo lo que va a MDM: la cabecera de la suite pregunta por su cuenta a `ssm-api`. */
const toApi = (): Sent[] => sent.filter(({ path }) => path.startsWith('/api/mdm/'));

const unserved = (): string[] => toApi().filter(({ method, path }) => method === 'GET' && SERVED[path] === undefined).map(({ path }) => path);

const party = (section: string) => `/mdm/business-partners/${PARTY_ID}?section=${section}`;

describe('socios de negocio con mdm-api', () => {
  beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);
  beforeEach(() => {
    sent.length = 0;
    vi.stubGlobal('fetch', vi.fn(answer));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('la lista muestra los socios de la API y le pide el filtro por unidad de negocio', async () => {
    renderMdm({ partyApi: true, path: '/mdm/business-partners?q=real&business-unit=DEPOT' });
    expect(await screen.findByText('Real S.A.C.')).toBeInTheDocument();
    const list = sent.find(({ path }) => path === '/api/mdm/parties');
    expect(list?.query.get('search')).toBe('real');
    expect(list?.query.getAll('businessUnitCode')).toEqual(['DEPOT']);
    expect(unserved()).toEqual([]);
  });

  it('la ficha no pinta lo que la API aún no guarda, y un enlace a esas secciones cae en «Datos generales»', async () => {
    renderMdm({ partyApi: true, path: party('contacts') });
    await screen.findByRole('tab', { name: /Unidades de negocio/ });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent.replace(/\s*\(\d+\)$/, ''))).toEqual(['Datos generales', 'Identificadores', 'Roles', 'Unidades de negocio', 'Establecimientos', 'Relaciones', 'Historial']);
    expect(screen.getByRole('tab', { name: /Datos generales/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Ubicación de la organización')).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('el historial cuenta las relaciones terminadas y las referencias desvinculadas de la API', async () => {
    renderMdm({ partyApi: true, path: party('history') });
    expect(await screen.findByText(/FILIAL · Filial real S\.A\./)).toBeInTheDocument();
    expect(screen.getByText(/Referencia externa .*42.* desvinculada/)).toBeInTheDocument();
    expect(screen.queryByText(/Referencia externa .*41/)).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('la sede enseña sus códigos externos y al cerrarla dice cuántos siguen vinculados', async () => {
    const { user } = renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: party('establishments') });
    expect(await screen.findByText(/SAP.*PLANT.*41/)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /CENTRAL/, expanded: false }));
    await user.click(await screen.findByRole('menuitem', { name: /Cerrar/ }));
    expect(await screen.findByText(/Tiene \d referencias? externas? vinculadas?/)).toBeInTheDocument();
    expect(toApi().some(({ path, query }) => path === '/api/mdm/external-references' && query.get('mdmObjectId') === SITE_ID)).toBe(true);
    expect(unserved()).toEqual([]);
  });

  it('las unidades de negocio salen de la API, con los servicios de cada una', async () => {
    const { user } = renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: party('business-units') });
    expect(await screen.findByText('Depósito de la API')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Asignar unidad de negocio/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /Ver servicios/ }));
    expect(await screen.findByText(/DIST-API/)).toBeInTheDocument();
    const query = toApi().find(({ path }) => path === '/api/mdm/service-usage-assignments')?.query;
    expect([query?.get('partyId'), query?.get('businessUnitCode')]).toEqual([PARTY_ID, 'DEPOT']);
    expect(unserved()).toEqual([]);
  });

  it('quien no puede ver servicios no los ve en las unidades', async () => {
    renderMdm({ partyApi: true, role: 'GESTOR_ORGANIZACIONES', path: party('business-units') });
    expect(await screen.findByText('Depósito de la API')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver servicios/ })).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('las relaciones salen de la API y se pueden iniciar', async () => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: party('relationships') });
    expect(await screen.findByRole('link', { name: 'FILIAL · Filial real S.A.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nueva relación/ })).toBeEnabled();
    expect(unserved()).toEqual([]);
  });

  it.each([
    ['business-units', 'Depósito de la API'],
    ['relationship-types', 'Matriz de (API)'],
  ])('el catálogo %s sale de la API', async (path, name) => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: `/mdm/${path}` });
    expect(await screen.findByText(name)).toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('al editar una sede elige el lugar en Geografía de la API y envía su identificador, no sus nombres', async () => {
    const { user } = renderMdm({ partyApi: true, path: party('establishments') });
    await user.click(await screen.findByRole('button', { name: /CENTRAL/, expanded: false }));
    await user.click(await screen.findByRole('menuitem', { name: /Editar/ }));
    const dialog = await screen.findByRole('dialog');
    const district = await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' });
    await waitFor(() => expect(district).toHaveDisplayValue('Lima'));
    await user.selectOptions(district, await within(district).findByRole('option', { name: 'Miraflores' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(sent.some(({ method }) => method === 'PUT')).toBe(true));
    const put = sent.find(({ method }) => method === 'PUT');
    expect(put?.path).toBe(`/api/mdm/parties/${PARTY_ID}/establishments/${SITE_ID}`);
    const { address } = put?.body as { address: Record<string, unknown> };
    expect(address).toMatchObject({ geoPlaceId: DISTRICTS.Miraflores, countryCode: 'PE' });
    for (const name of ['ubigeo', 'department', 'province', 'district', 'localityText', 'administrativeAreaText']) expect(address[name] ?? null, name).toBeNull();
    expect(unserved()).toEqual([]);
  });

  it('D-138: si un guardado se queda sin respuesta, lo dice, vuelve a pedir la ficha y no cierra el formulario aunque nada responda', async () => {
    const { user } = renderMdm({ partyApi: true, path: party('establishments') });
    await user.click(await screen.findByRole('button', { name: /CENTRAL/, expanded: false }));
    await user.click(await screen.findByRole('menuitem', { name: /Editar/ }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(async () => expect(await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' })).toHaveDisplayValue('Lima'));
    sent.length = 0;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => answer(input, init).then(() => Promise.reject(new TypeError('Failed to fetch')))));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('No recibimos respuesta del servidor y no sabemos si se guardó.')).toBeInTheDocument();
    await waitFor(() => expect(toApi().some(({ method, path }) => method === 'GET' && path === `/api/mdm/parties/${PARTY_ID}`)).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(dialog).getByText('No recibimos respuesta del servidor y no sabemos si se guardó.')).toBeInTheDocument();
    expect(screen.queryByText(/No se guardó nada/)).not.toBeInTheDocument();
    expect(toApi().filter(({ method }) => method === 'PUT')).toHaveLength(1);
  });

  it('D-118: los lugares de llenado salen de la API y se editan, sin ofrecer los IMO que aún no tiene (G-801)', async () => {
    const { user } = renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: party('establishments') });
    await user.click(await screen.findByRole('button', { name: /^CENTRAL · / }));
    await user.click(await screen.findByRole('tab', { name: 'Lugares de llenado' }));
    expect(await screen.findByText('Planta de la API')).toBeInTheDocument();
    expect(screen.getByText('Sí, sin precisar qué IMO')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir lugar de llenado' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Más acciones del lugar P1' }));
    await user.click(await screen.findByRole('menuitem', { name: /Editar/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('checkbox', { name: /peligrosa/ })).toBeChecked();
    expect(within(dialog).queryByText(/IMO admitidos/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(sent.some(({ method }) => method === 'PUT')).toBe(true));
    const put = sent.find(({ method }) => method === 'PUT');
    expect(put?.path).toBe(`/api/mdm/parties/${PARTY_ID}/establishments/${SITE_ID}/filling-sites/${FILLING_SITE.id}`);
    expect(put?.body).toMatchObject({ acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: [] });
    expect(unserved()).toEqual([]);
  });

  it('el alta no pide la ubicación propia, que la API rechaza', async () => {
    renderMdm({ partyApi: true, path: '/mdm/business-partners/new' });
    expect(await screen.findByRole('button', { name: /Registrar/ })).toBeInTheDocument();
    expect(screen.queryByText('Ubicación de la organización')).not.toBeInTheDocument();
  });

  it('los tipos de rol salen de la API y no se editan', async () => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: '/mdm/role-types' });
    expect(await screen.findByText('Empresa del grupo (API)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nuevo tipo/ })).not.toBeInTheDocument();
  });

  it('los sistemas externos salen de la API y se mantienen, con las unidades que los usan', async () => {
    const { user } = renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: '/mdm/external-systems' });
    expect(await screen.findByText('SAP de la API')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /SAP de la API/ }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Editar', 'Desactivar', 'Ver unidades que lo usan']);
    await user.click(screen.getByRole('menuitem', { name: 'Ver unidades que lo usan' }));
    expect(await screen.findByRole('link', { name: 'Real S.A.C.' })).toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('G-741: a un tenant cliente no se le ofrecen las unidades de negocio ni los tipos de relación, y sí sus sistemas', async () => {
    const entries = async (tenantType: 'EXTERNAL' | 'INTERNAL') => {
      const view = renderMdm({ partyApi: true, tenantType, path: '/mdm/external-systems', role: 'RESPONSABLE_MDM' });
      expect(await screen.findByText('SAP de la API')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Nuevo sistema/ })).toBeInTheDocument();
      const names = screen.getAllByRole('link').map((link) => link.textContent);
      view.unmount();
      return ['Unidades de negocio', 'Tipos de relación', 'Sistemas'].filter((name) => names.includes(name));
    };
    expect(await entries('INTERNAL')).toEqual(['Unidades de negocio', 'Tipos de relación', 'Sistemas']);
    expect(await entries('EXTERNAL')).toEqual(['Sistemas']);

    const units = renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: '/mdm/business-units', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByText(/Las unidades de negocio las mantiene quien administra/)).toBeInTheDocument();
    units.unmount();
    renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: '/mdm/relationship-types', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByText(/Esta pantalla es para quien administra los catálogos/)).toBeInTheDocument();
  });

  it('las demás áreas siguen en el simulador: no llaman a la API', async () => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: '/mdm/contact-types' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de contacto' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(1));
    expect(toApi()).toEqual([]);
  });

  it('sin mdm-api detrás, los socios siguen en el simulador', async () => {
    renderMdm({ path: '/mdm/business-partners?q=org' });
    await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(1));
    expect(toApi()).toEqual([]);
  });
});
