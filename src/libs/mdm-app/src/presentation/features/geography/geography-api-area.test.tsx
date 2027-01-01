import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/**
 * Geografía con `mdm-api` detrás (D-079): lugares, sucesiones y zonas postales hablan solo con la API, y no se ofrece lo que esta aún no
 * sirve (vencer códigos, el punto, el nombre y la escalera de un país, y las sedes por lugar). La API omite los campos nulos, y aquí también faltan.
 */

const OWNER = 'RESPONSABLE_MDM';
const ENDING = '11111111-1111-4111-8111-111111111111';
const KEPT = '22222222-2222-4222-8222-222222222222';
const COUNTRY = '33333333-3333-4333-8333-333333333333';
const PARTY = '44444444-4444-4444-8444-444444444444';
const SITE = '55555555-5555-4555-8555-555555555555';
const LOCATION = '66666666-6666-4666-8666-666666666666';
const SUCCESSION = '77777777-7777-4777-8777-777777777777';
const ZONE = '88888888-8888-4888-8888-888888888888';
const AT = '2026-12-26T14:00:00.000+00:00';
const LICENSE = { redistribution: 'InternalOnly' };

const ref = (id: string, officialName: string, value: string) => ({ id, type: 'AdministrativeDivision', level: 3, officialName, canonicalCode: { schemeCode: 'UBIGEO-INEI', value }, status: 'Active' });
const summary = { id: SUCCESSION, type: 'Merge', status: 'Approved', legalAct: 'Ley de prueba', effectiveOn: '2099-01-01', participantCount: 2, appliedParticipantCount: 0, affectedAddressCount: 2, version: 2 };
const page = (items: readonly unknown[]) => ({ items, hasMore: false });
const affected = { currentPlaceId: ENDING, candidatePlaceIds: [KEPT], reviewStatus: 'Pending', version: 1 };

const found = (id: string, officialName: string, value: string, level: number) => ({ ...ref(id, officialName, value), level, countryCode: 'PE', parentId: COUNTRY, path: `PE/${value}`, displayPath: `${officialName} › Perú`, redactedSchemes: [], version: 1 });

const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/geo/countries': { items: [{ alpha2: 'PE', alpha3: 'PER', numeric: '604', placeId: COUNTRY, officialName: 'Perú', status: 'Active' }] },
  '/api/mdm/geo/countries/PE': {
    alpha2: 'PE', alpha3: 'PER', numeric: '604', placeId: COUNTRY, officialName: 'Perú', status: 'Active', levelCount: 0, version: 4, codes: [], territorialSchema: { declared: false, levelCount: 0 },
    createdAt: AT, createdBy: 'carga', updatedAt: null, updatedBy: null,
  },
  '/api/mdm/geo/code-schemes': {
    items: [{ code: 'INEI-ALTERNO', name: 'Código alterno', authority: 'INEI', appliesTo: ['AdministrativeDivision'], valuePattern: '^[0-9]{4}$', maxLength: 4, prefixRule: 'None', isCanonical: false, defaultSourceCode: 'INEI', isActive: true, codeCount: 0, version: 1 }],
  },
  '/api/mdm/geo/sources': { items: ['INEI', 'ISO'].map((code) => ({ code, authority: code, licenseName: 'Sin confirmar', redistribution: 'InternalOnly', version: 1 })) },
  '/api/mdm/geo/places': { ...page([found(KEPT, 'Provincia correcta', '1502', 2)]), page: 1, pageSize: 20, totalCount: 1, totalPages: 1 },
  '/api/mdm/geo/successions': page([{ ...summary, status: 'Proposed' }]),
  [`/api/mdm/geo/successions/${SUCCESSION}`]: {
    ...summary,
    participants: [
      { id: SITE, place: ref(ENDING, 'Distrito que termina', '159901'), role: 'Predecessor', continues: false, attempts: 5, failedAt: AT, failureReason: 'geo.place.has_children' },
      { id: LOCATION, place: ref(KEPT, 'Distrito que queda', '159902'), role: 'Predecessor', continues: true, attempts: 0 },
    ],
    proposedAt: AT, proposedBy: 'ana', decidedAt: AT, decidedBy: 'bruno',
  },
  [`/api/mdm/geo/successions/${SUCCESSION}/affected-addresses`]: page([
    { ...affected, reviewId: SITE, ownerType: 'Establishment', partyId: PARTY, establishmentId: SITE, code: 'SEDE-1' },
    { ...affected, reviewId: LOCATION, ownerType: 'Location', locationId: LOCATION, code: 'PLANTA-1' },
  ]),
  [`/api/mdm/geo/places/${ENDING}`]: {
    ...ref(ENDING, 'Distrito que termina', '159901'), countryCode: 'PE', parentId: COUNTRY, path: 'PE/159901', displayPath: 'Distrito que termina › Perú', version: 7, levelLabel: 'Distrito', isCurrent: true,
    ancestors: [], names: [{ nameId: SITE, name: 'Distrito que termina', languageCode: 'es', kind: 'Official', isPreferred: true, isCurrent: true, source: { code: 'INEI' }, license: LICENSE }],
    codes: [{ codeId: LOCATION, schemeCode: 'UBIGEO-INEI', value: '159901', authority: 'INEI', isCanonical: true, isCurrent: true, source: { code: 'INEI' }, license: LICENSE }],
    successions: [{ successionId: SUCCESSION, type: 'Merge', status: 'Approved', role: 'Predecessor', effectiveOn: '2099-01-01' }], childCount: 0, license: LICENSE, redactedSchemes: [], createdAt: AT, createdBy: 'carga', updatedAt: null, updatedBy: null,
  },
  '/api/mdm/geo/postal-zones': page([
    { id: ZONE, countryCode: 'PE', code: '15074', validFrom: '2020-01-01', isCurrent: true, places: [ref(KEPT, 'Distrito que queda', '159902')], source: { code: 'ORG' }, license: LICENSE, version: 3, createdAt: AT, createdBy: 'ana', updatedAt: null, updatedBy: null },
  ]),
};
/** Lo que la pantalla pide y la prueba no describe porque no la cambia: el nombre del socio y la escalera del país. */
const OPTIONAL = [`/api/mdm/parties/${PARTY}`, '/api/mdm/geo/countries/PE/territorial-schema', '/api/mdm/geo/countries/PE/address-format'];
/** Las altas responden el identificador de lo creado; los demás cambios, solo la versión. */
const CREATES = ['/api/mdm/geo/places', '/api/mdm/geo/countries', `/api/mdm/geo/places/${ENDING}/codes`];

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly ifMatch: string | null;
  readonly body: unknown;
}

const sent: Sent[] = [];

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, ifMatch: new Headers(init?.headers).get('If-Match'), body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
  if (method === 'POST' && CREATES.includes(url.pathname)) return Promise.resolve(new Response(JSON.stringify({ id: ENDING, version: 8 }), { status: 201, headers: { 'Content-Type': 'application/json', ETag: '"8"' } }));
  if (method !== 'GET') return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"2"' } }));
  const body = SERVED[url.pathname];
  return Promise.resolve(body === undefined ? new Response(null, { status: 404 }) : new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

const unserved = (): string[] => sent.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/mdm/') && SERVED[path] === undefined && !OPTIONAL.includes(path)).map(({ path }) => path);
const written = () => sent.find(({ method }) => method !== 'GET');

/** Elige una opción de un campo de selección, cuando ya se cargó. */
async function pick(user: ReturnType<typeof renderMdm>['user'], field: string, option: string | RegExp): Promise<void> {
  const select = await screen.findByRole('combobox', { name: field });
  await user.selectOptions(select, await within(select).findByRole('option', { name: option }));
}

let polyfill: ReturnType<typeof installDialogPolyfill>;

describe('Geografía con mdm-api', () => {
  beforeAll(() => {
    polyfill = installDialogPolyfill();
  });
  afterAll(() => {
    polyfill.uninstall();
  });
  beforeEach(() => {
    sent.length = 0;
    vi.stubGlobal('fetch', vi.fn(answer));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('la portada enlaza a sucesiones y zonas postales y ofrece las altas', async () => {
    renderMdm({ partyApi: true, path: '/mdm/geography', role: OWNER });
    expect(await screen.findByRole('link', { name: 'Zonas postales' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo país' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo lugar' })).toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('la ficha del lugar ofrece lo que la API sirve, y no vencer códigos ni fijar el punto', async () => {
    renderMdm({ partyApi: true, path: `/mdm/geography/places/${ENDING}`, role: OWNER });
    for (const name of ['Corregir nombre', 'Agregar código', 'Mover de lugar superior', 'Desactivar lugar', 'Agregar nombre']) {
      expect(await screen.findByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Fusión' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Vencer|punto/ })).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('a un tenant cliente no se le ofrece registrar ni cambiar lugares, aunque su rol pueda', async () => {
    const list = renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: '/mdm/geography', role: OWNER });
    await screen.findByRole('link', { name: 'Zonas postales' });
    expect(screen.queryByRole('button', { name: /Nuevo (lugar|país)/ })).not.toBeInTheDocument();
    list.unmount();
    renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: `/mdm/geography/places/${ENDING}`, role: OWNER });
    await screen.findByRole('link', { name: 'Fusión' });
    expect(screen.queryByRole('button', { name: /Corregir|Agregar|Mover|Desactivar/ })).not.toBeInTheDocument();
  });

  it('registrar una localidad la cuelga del lugar elegido, sin código', async () => {
    const { user } = renderMdm({ partyApi: true, path: '/mdm/geography', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Provincia{Enter}');
    await pick(user, 'Lugar superior (obligatorio)', /Provincia correcta/);
    await pick(user, 'Tipo de ubicación (obligatorio)', 'Localidad');
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Centro poblado nuevo');
    await user.click(screen.getByRole('button', { name: 'Registrar lugar' }));
    await waitFor(() => expect(written()).toMatchObject({ method: 'POST', path: '/api/mdm/geo/places', body: { type: 'Locality', parentId: KEPT, officialName: 'Centro poblado nuevo', sourceCode: 'ORG' } }));
    expect(written()?.body).not.toHaveProperty('canonicalCode.value');
  });

  it('registrar un país avisa que nace sin escalera y manda sus tres códigos', async () => {
    const { user } = renderMdm({ partyApi: true, path: '/mdm/geography', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Nuevo país' }));
    expect(screen.getByText(/nace sin escalera territorial/)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Uruguay');
    await user.type(screen.getByRole('textbox', { name: 'ISO alfa-2 (obligatorio)' }), 'UY');
    await user.type(screen.getByRole('textbox', { name: 'ISO alfa-3 (obligatorio)' }), 'URY');
    await user.type(screen.getByRole('textbox', { name: 'ISO numérico (obligatorio)' }), '858');
    await user.click(screen.getByRole('button', { name: 'Registrar país' }));
    await waitFor(() => expect(written()).toMatchObject({ method: 'POST', path: '/api/mdm/geo/countries', body: { alpha2: 'UY', alpha3: 'URY', numeric: '858', officialName: 'Uruguay', sourceCode: 'ISO' } }));
  });

  it('mover, agregar código y desactivar mandan la versión del lugar', async () => {
    const { user } = renderMdm({ partyApi: true, path: `/mdm/geography/places/${ENDING}`, role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Mover de lugar superior' }));
    const move = await screen.findByRole('dialog');
    await user.type(within(move).getByRole('combobox', { name: /Nuevo lugar superior/ }), 'Provincia');
    await user.click(await screen.findByRole('option', { name: /Provincia correcta/ }));
    await user.type(within(move).getByRole('textbox', { name: /Motivo/ }), 'Cargado en otra provincia');
    await user.click(within(move).getByRole('button', { name: 'Mover' }));
    await waitFor(() => expect(written()).toEqual({ method: 'POST', path: `/api/mdm/geo/places/${ENDING}/move`, ifMatch: '"7"', body: { newParentId: KEPT, reason: 'Cargado en otra provincia' } }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    sent.length = 0;
    await user.click(screen.getByRole('button', { name: 'Agregar código' }));
    await pick(user, 'Sistema de códigos (obligatorio)', 'Código alterno');
    await user.type(screen.getByRole('textbox', { name: 'Código (obligatorio)' }), '1234');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(written()).toMatchObject({ path: `/api/mdm/geo/places/${ENDING}/codes`, ifMatch: '"7"', body: { schemeCode: 'INEI-ALTERNO', value: '1234', sourceCode: 'INEI' } }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    sent.length = 0;
    await user.click(screen.getByRole('button', { name: 'Desactivar lugar' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).queryByText(/Sedes que usan este lugar/)).not.toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar lugar' }));
    await waitFor(() => expect(written()).toMatchObject({ path: `/api/mdm/geo/places/${ENDING}/deactivate`, ifMatch: '"7"' }));
  });

  it('el país se desactiva, pero no cambia de nombre ni declara su escalera', async () => {
    const { user } = renderMdm({ partyApi: true, path: '/mdm/geography/countries/PE', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Desactivar país' }));
    expect(screen.queryByRole('button', { name: /Cambiar nombre|escalera/ })).not.toBeInTheDocument();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desactivar país' }));
    await waitFor(() => expect(written()).toMatchObject({ path: `/api/mdm/geo/places/${COUNTRY}/deactivate`, ifMatch: '"4"' }));
    expect(unserved()).toEqual([]);
  });

  it('decidir sobre una dirección manda la versión de su decisión, no la de la sucesión', async () => {
    const { user } = renderMdm({ partyApi: true, path: `/mdm/geography/successions/${SUCCESSION}`, role: OWNER });
    expect(await screen.findByRole('link', { name: 'PLANTA-1' })).toHaveAttribute('href', '/mdm/sites?q=PLANTA-1');
    await user.click(screen.getByRole('button', { name: 'Decidir SEDE-1' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(written()).toEqual({ method: 'POST', path: `/api/mdm/geo/successions/${SUCCESSION}/affected-addresses/${SITE}/resolve`, ifMatch: '"1"', body: { decision: 'Reassign', targetPlaceId: KEPT } }),
    );
    expect(unserved()).toEqual([]);
  });

  it('un lugar que no se pudo aplicar se reintenta con la versión de la sucesión', async () => {
    const { user } = renderMdm({ partyApi: true, path: `/mdm/geography/successions/${SUCCESSION}`, role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Reintentar Distrito que termina' }));
    await waitFor(() => expect(written()).toMatchObject({ path: `/api/mdm/geo/successions/${SUCCESSION}/participants/${SITE}/retry`, ifMatch: '"2"' }));
  });

  it('las zonas postales y las sucesiones se listan desde la API', async () => {
    const { unmount } = renderMdm({ partyApi: true, path: '/mdm/geography/postal-zones?country=PE', role: OWNER });
    expect(await screen.findByText('15074')).toBeInTheDocument();
    unmount();
    renderMdm({ partyApi: true, path: '/mdm/geography/successions', role: OWNER });
    expect(await screen.findByRole('link', { name: 'Fusión' })).toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });
});
