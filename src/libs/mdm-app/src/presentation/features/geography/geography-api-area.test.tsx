import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/**
 * Geografía con `mdm-api` detrás (D-079): lugares, sucesiones y zonas postales hablan solo con la API, y no se ofrece lo que esta aún no
 * sirve (altas, códigos, mover, punto y sedes por lugar). La API omite los campos nulos, y aquí también faltan.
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

const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/geo/countries': { items: [{ alpha2: 'PE', alpha3: 'PER', numeric: '604', placeId: COUNTRY, officialName: 'Perú', status: 'Active' }] },
  '/api/mdm/geo/code-schemes': { items: [] },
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
const OPTIONAL = [`/api/mdm/parties/${PARTY}`, '/api/mdm/geo/countries/PE/territorial-schema'];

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
  if (method !== 'GET') return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"2"' } }));
  const body = SERVED[url.pathname];
  return Promise.resolve(body === undefined ? new Response(null, { status: 404 }) : new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

const unserved = (): string[] => sent.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/mdm/') && SERVED[path] === undefined && !OPTIONAL.includes(path)).map(({ path }) => path);
const written = () => sent.find(({ method }) => method !== 'GET');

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

  it('la portada enlaza a sucesiones y zonas postales y no ofrece altas', async () => {
    renderMdm({ partyApi: true, path: '/mdm/geography', role: OWNER });
    expect(await screen.findByRole('link', { name: 'Zonas postales' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nuevo (lugar|país)/ })).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('la ficha del lugar solo ofrece cambiar sus nombres', async () => {
    renderMdm({ partyApi: true, path: `/mdm/geography/places/${ENDING}`, role: OWNER });
    expect(await screen.findByRole('button', { name: 'Corregir nombre' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar nombre' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fusión' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Agregar código|Mover|Desactivar|punto/ })).not.toBeInTheDocument();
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
