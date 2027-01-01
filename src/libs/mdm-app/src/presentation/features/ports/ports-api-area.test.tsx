import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/**
 * Puertos con `mdm-api` detrás (D-077, D-117): la búsqueda, la ficha, el alta a mano y las importaciones hablan solo con la API, y no se
 * ofrece lo que esta aún no sirve. Las respuestas son las que dio la API de verdad en su prueba de extremo a extremo.
 */

const OWNER = 'RESPONSABLE_MDM';
const PORT_ID = '2afe8e31-1840-418e-8d58-b865679046b1';
const COUNTRY_ID = '23ca55aa-a2ce-5446-b2ae-2dce017eada3';
const IMPORT_ID = '97bd998f-9d2e-4708-836b-deef107b6e81';
const LICENSE = { redistribution: 'InternalOnly', attributionText: null };
const SOURCE = { code: 'UNECE', version: '2026-1' };
const TRADE = {
  unLocode: 'ECGYE', functions: ['SEAPORT', 'AIRPORT'], uneceStatus: 'AI', uneceStatusDate: '2004-01-01', iataCode: null, usableInTradeDocuments: true, origin: 'Unece',
  siteCode: null, siteKind: null, siteCount: 0,
};
const PORT = {
  id: PORT_ID, type: 'TradeLocation', status: 'Active', countryCode: 'EC', level: null, officialName: 'Guayaquil', canonicalCode: { schemeCode: 'UN-LOCODE', value: 'ECGYE' },
  parentId: COUNTRY_ID, path: 'EC/ECGYE', displayPath: 'Guayaquil › Ecuador', version: 1,
};
const PATH = {
  ...PORT, levelLabel: null, validTo: null, isCurrent: true,
  ancestors: [{ id: COUNTRY_ID, type: 'Country', status: 'Active', level: 0, officialName: 'Ecuador', canonicalCode: { schemeCode: 'ISO-3166-1-A2', value: 'EC' } }],
};
const CODE = {
  codeId: '998e46c1-b6b9-4081-91cb-6309e50dc57c', schemeCode: 'UN-LOCODE', value: 'ECGYE', authority: 'UNECE', isCanonical: true, validTo: null, isCurrent: true, source: SOURCE, license: LICENSE,
};
const BATCH = {
  id: IMPORT_ID, sourceCode: 'UNECE', sourceVersion: '2026-1', dataCutoffDate: '2026-06-01', format: 'UNLOCODE_CSV', countryCode: null, fileName: 'unlocode.csv',
  fileSha256: '741b7d80bb7057643a88676da0ad70ba13b884628c5cc116393f847ba5ff73e7', fileSizeBytes: 106, status: 'ReadyForReview',
  counts: { added: 2, changed: 0, removed: 0, successionProposed: 0, errors: 0, pendingDecisions: 0, applied: 0, failed: 0 },
  uploadedAt: '2026-12-26T03:18:11.246+00:00', uploadedBy: 'ana', decidedAt: null, decidedBy: null, decisionReason: null, failureReason: null, version: 3,
};
const DIFF = {
  id: '6595bfcf-18ef-4f39-9a79-5a020868401c', lineNumber: 1, kind: 'Added', targetPlaceId: null, schemeCode: 'UN-LOCODE', codeValue: 'ECGYE', before: null,
  after: { officialName: 'Guayaquil', countryCode: 'EC', functions: ['SEAPORT', 'AIRPORT'], uneceStatus: 'AI', uneceStatusDate: '2004-01-01', iataCode: null, latitude: -2.166667, longitude: -79.833333, origin: 'Unece', status: 'Active' },
  requiresDecision: false, decision: null, decidedBy: null, applyStatus: 'Pending', applyError: null,
};
const cursorPage = (items: readonly unknown[]) => ({ items, nextCursor: null, hasMore: false });

const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/geo/countries': {
    items: [{ placeId: COUNTRY_ID, alpha2: 'EC', alpha3: 'ECU', numeric: '218', officialName: 'Ecuador', englishName: null, status: 'Active', levelCount: 0, version: 1 }],
  },
  '/api/mdm/geo/trade-locations': cursorPage([{ ...PORT, matchedName: null, redactedSchemes: [], tradeLocation: TRADE }]),
  '/api/mdm/geo/places/resolve': { place: PATH, resolution: { matchedCode: CODE, placeStatus: 'Active', successors: [] } },
  [`/api/mdm/geo/places/${PORT_ID}`]: {
    ...PATH, names: [], codes: [CODE], geoReference: { latitude: -2.166667, longitude: -79.833333, precision: 'Locality', source: SOURCE, license: LICENSE },
    tradeLocation: TRADE, successions: [], childCount: 0, license: LICENSE, redactedSchemes: [], createdAt: '2026-12-26T03:18:18.689+00:00', createdBy: 'bruno', updatedAt: null, updatedBy: null,
  },
  '/api/mdm/geo/imports': cursorPage([BATCH]),
  [`/api/mdm/geo/imports/${IMPORT_ID}`]: BATCH,
  [`/api/mdm/geo/imports/${IMPORT_ID}/diffs`]: cursorPage([DIFF]),
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly ifMatch: string | null;
  readonly body?: unknown;
}

const sent: Sent[] = [];

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  const sentBody = typeof init?.body === 'string' ? { body: JSON.parse(init.body) as unknown } : {};
  sent.push({ method, path: url.pathname, ifMatch: new Headers(init?.headers).get('If-Match'), ...sentBody });
  const headers = { 'Content-Type': 'application/json' };
  if (method === 'POST' && url.pathname === '/api/mdm/geo/trade-locations') return Promise.resolve(new Response(JSON.stringify({ id: PORT_ID, version: 1 }), { status: 201, headers }));
  if (method === 'PUT' || /\/(de|re)activate$/.test(url.pathname)) return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"2"' } }));
  if (method === 'POST') return Promise.resolve(new Response(JSON.stringify({ id: IMPORT_ID, status: 'Approved', version: 4 }), { status: 202, headers }));
  const body = SERVED[url.pathname];
  return Promise.resolve(body === undefined ? new Response(null, { status: 404 }) : new Response(JSON.stringify(body), { status: 200, headers }));
}

const unserved = (): string[] => sent.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/mdm/') && SERVED[path] === undefined).map(({ path }) => path);

let polyfill: ReturnType<typeof installDialogPolyfill>;

describe('puertos con mdm-api', () => {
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

  it('la búsqueda muestra los puertos de la API y ofrece importar y el alta a mano', async () => {
    renderMdm({ partyApi: true, path: '/mdm/ports?country=EC', role: OWNER });
    expect((await screen.findAllByText('Guayaquil')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Importar UN/LOCODE' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo puerto' })).toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('un puerto nuevo cuelga del país si MDM no tiene sus divisiones, y se envía a la API (TL-02)', async () => {
    const { user } = renderMdm({ partyApi: true, path: '/mdm/ports?country=EC', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Nuevo puerto' }));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('combobox', { name: /País/ }));
    await user.click(await within(sheet).findByRole('option', { name: 'Ecuador' }));
    expect(await within(sheet).findByText(/el puerto colgará del país/)).toBeInTheDocument();
    await user.type(within(sheet).getByRole('textbox', { name: /UN\/LOCODE/ }), 'GYE');
    await user.type(within(sheet).getByRole('textbox', { name: /Nombre oficial/ }), 'Guayaquil');
    await user.click(within(sheet).getByRole('checkbox', { name: 'Puerto' }));
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /Estado UNECE/ }), 'AI');
    await user.type(within(sheet).getByRole('textbox', { name: /Motivo/ }), 'UNECE aún no lo publica');
    await user.click(within(sheet).getByRole('button', { name: 'Dar de alta' }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({
      path: '/api/mdm/geo/trade-locations', ifMatch: null, body: { unLocode: 'ECGYE', parentId: COUNTRY_ID, functions: ['SEAPORT'], uneceStatus: 'AI', sourceCode: 'UNECE', reason: 'UNECE aún no lo publica' },
    }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Guayaquil' })).toBeInTheDocument();
  });

  it('un puerto se corrige y se desactiva con la versión que se leyó (TL-04, PL-09)', async () => {
    const { user } = renderMdm({ partyApi: true, path: '/mdm/ports/ECGYE', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Editar' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText(/no se cambian a mano/)).toBeInTheDocument();
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /Estado UNECE/ }), 'RQ');
    await user.type(within(sheet).getByRole('textbox', { name: /Motivo/ }), 'UNECE lo revisa');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'PUT')).toMatchObject({
      path: `/api/mdm/geo/trade-locations/${PORT_ID}/trade-attributes`, ifMatch: '"1"', body: { functions: ['SEAPORT', 'AIRPORT'], uneceStatus: 'RQ', iataCode: null, reason: 'UNECE lo revisa' },
    }));
    await user.click(await screen.findByRole('button', { name: 'Desactivar' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `/api/mdm/geo/places/${PORT_ID}/deactivate`, ifMatch: '"1"' }));
    expect(unserved()).toEqual([]);
  });

  it('la ficha se lee entera, sin los lugares propios, y su lugar se abre en Geografía', async () => {
    renderMdm({ partyApi: true, path: '/mdm/ports/ECGYE', role: OWNER });
    expect(await screen.findByRole('heading', { level: 1, name: 'Guayaquil' })).toBeInTheDocument();
    expect(screen.getByText('Importado de UNECE 2026-1', { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lugares propios' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver en Geografía' })).toHaveAttribute('href', `/mdm/geography/places/${PORT_ID}`);
    expect(unserved()).toEqual([]);
  });

  it('G-732: a un tenant cliente no se le ofrece importar ni aprobar, aunque su rol pueda', async () => {
    const list = renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: '/mdm/ports?country=EC', role: OWNER });
    expect((await screen.findAllByText('Guayaquil')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Importar UN\/LOCODE|Nuevo puerto/ })).not.toBeInTheDocument();
    list.unmount();
    renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: `/mdm/ports/imports/${IMPORT_ID}`, role: OWNER });
    expect(await screen.findByText('Esta importación la aprueba el responsable de MDM.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar importación' })).not.toBeInTheDocument();
  });

  it('un cambio de estado UNECE se lee con su significado, y sin estado lo dice (G-760)', async () => {
    const rejected = { ...DIFF, kind: 'Changed', before: { uneceStatus: 'AI' }, after: { uneceStatus: 'RR' } };
    const blank = { ...rejected, id: 'aaaaaaaa-18ef-4f39-9a79-5a020868401c', before: { uneceStatus: 'UR' }, after: { uneceStatus: null } };
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      return url.includes(`/imports/${IMPORT_ID}/diffs`) ? Promise.resolve(new Response(JSON.stringify(cursorPage([rejected, blank])), { status: 200, headers: { 'Content-Type': 'application/json' } })) : answer(input, init);
    }));
    renderMdm({ partyApi: true, path: `/mdm/ports/imports/${IMPORT_ID}`, role: OWNER });
    expect(await screen.findByRole('cell', { name: 'RR · Solicitud rechazada' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'UR · A pedido de un usuario, sin aprobar' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Sin estado' })).toBeInTheDocument();
  });

  it('un aviso de la importación dice por qué no se carga, aunque no sea de un solo lugar (G-760)', async () => {
    const applyError = 'MDM no tiene activo el país XZ: no se cargan sus 2 lugares.';
    const notice = { ...DIFF, kind: 'Error', schemeCode: null, codeValue: null, after: null, applyStatus: 'Skipped', applyError };
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      return url.includes(`/imports/${IMPORT_ID}/diffs`) ? Promise.resolve(new Response(JSON.stringify(cursorPage([notice])), { status: 200, headers: { 'Content-Type': 'application/json' } })) : answer(input, init);
    }));
    renderMdm({ partyApi: true, path: `/mdm/ports/imports/${IMPORT_ID}`, role: OWNER });
    expect(await screen.findByText(applyError)).toBeInTheDocument();
  });

  it('aprobar una importación manda la versión que se revisó', async () => {
    const { user } = renderMdm({ partyApi: true, path: `/mdm/ports/imports/${IMPORT_ID}`, role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Aprobar importación' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^Aprobar/ }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ method: 'POST', path: `/api/mdm/geo/imports/${IMPORT_ID}/approve`, ifMatch: '"3"' }));
    expect(unserved()).toEqual([]);
  });
});
