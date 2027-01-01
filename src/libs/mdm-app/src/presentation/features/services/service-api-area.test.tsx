import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SERVICES_TEXTS as T } from './texts.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/** «Servicios» con `mdm-api` detrás (D-111, G-741): lee y escribe solo en ella y no pinta lo que aún no guarda. */

const SERVICE_ID = '0196f000-0000-7000-8000-000000000021';
const PATH = `/api/mdm/services/${SERVICE_ID}`;
const USAGE = { kind: 'SALE', status: 'Open', requiredSupplierRoleTypeCode: null };
const TREATMENT = { id: '0196f000-0000-7000-8000-000000000022', countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: '2026-01-01', validTo: null, isCurrent: true };
const SUMMARY = {
  id: SERVICE_ID,
  code: 'DIST-API',
  name: 'Distribución de la API',
  status: 'Draft',
  categoryCode: 'TRANSPORT',
  unitOfMeasureCode: 'DAY',
  additionalDataProfileCode: null,
  isIntegratedLogisticsService: false,
  validFrom: '2026-01-01',
  validTo: null,
  isCurrent: false,
  usages: [USAGE],
  activationPending: false,
  firstActivatedAt: null,
  version: 3,
  updatedAt: null,
};
const SERVICE = {
  ...SUMMARY,
  invoiceDescription: null,
  usages: [{ ...USAGE, everActivated: false, taxTreatments: [TREATMENT] }],
  activationRequest: null,
  activatedBy: null,
  activationRequestedBy: null,
  createdAt: '2026-12-31T10:00:00Z',
  createdBy: 'otra-persona',
  updatedBy: null,
};
const AUDIT = { createdAt: null, createdBy: null, updatedAt: null, updatedBy: null };
const ENTRY = { ...AUDIT, description: null, isActive: true, version: 1 };

const REFERENCE = {
  ...AUDIT, createdAt: '2026-12-31T10:00:00Z', createdBy: 'ana', id: '0196f000-0000-7000-8000-000000000023', systemCode: 'SAP', systemInstance: null, externalObjectType: 'SALES_SERVICE',
  externalKey: '400120', mdmObjectType: 'SERVICE', mdmObjectId: SERVICE_ID, syncStatus: 'Linked', lastSyncedVersion: null, reconciled: true, version: 5,
};
const SYSTEM = {
  ...ENTRY, createdAt: '2026-12-31T10:00:00Z', createdBy: 'ana', id: '0196f000-0000-7000-8000-000000000024', code: 'SAP', name: 'SAP de la API', origin: 'GROUP', acceptsReferences: true,
  instances: [], objectTypes: [{ code: 'SALES_SERVICE', name: 'Servicio de venta', isActive: true, appliesTo: ['SERVICE'] }],
};

const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/geo/countries': { items: [{ alpha2: 'PE', alpha3: 'PER', numeric: '604', placeId: '33333333-3333-4333-8333-333333333333', officialName: 'Perú', status: 'Active' }] },
  '/api/mdm/services': { items: [SUMMARY], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 },
  [PATH]: SERVICE,
  [`${PATH}/history`]: { items: [{ eventType: 'ServiceDrafted', version: 1, occurredAt: '2026-12-31T10:00:00Z', actor: 'otra-persona', reason: null, comment: null, usageKind: null, taxTreatmentId: null }], nextCursor: null, hasMore: false },
  [`${PATH}/external-references`]: { items: [REFERENCE] },
  '/api/mdm/catalogs/external-systems': { items: [SYSTEM] },
  '/api/mdm/catalogs/service-categories': { items: [{ ...ENTRY, code: 'TRANSPORT', name: 'Transporte de la API' }] },
  '/api/mdm/catalogs/units-of-measure': { items: [] },
  '/api/mdm/catalogs/tax-affectation-types': {
    items: [{ ...ENTRY, code: 'PE-10', name: 'Gravado de la API', countryCode: 'PE', officialCode: '10', seeded: true, firstActivatedAt: null, firstActivatedBy: null }],
  },
  '/api/mdm/catalogs/detraction-codes': { items: [] },
  '/api/mdm/catalogs/additional-data-profiles': { items: [] },
  '/api/mdm/catalogs/party-role-types': { items: [] },
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly ifMatch: string | null;
}

const sent: Sent[] = [];

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, query: url.searchParams, ifMatch: new Headers(init?.headers).get('If-Match') });
  if (method !== 'GET') return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"4"' } }));
  const body = SERVED[url.pathname];
  return Promise.resolve(body === undefined ? new Response(null, { status: 404 }) : new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

const unserved = (): string[] => sent.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/mdm/') && SERVED[path] === undefined).map(({ path }) => path);

/** Los filtros que dependen de a quién se ofrece el servicio; en el simulador sí están. */
const PLACE_FILTERS = (): readonly string[] => [T.sheet, T.companyChip, T.unitChip, T.siteChip];

const open = (path: string) => renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path });

describe('«Servicios» con mdm-api', () => {
  beforeEach(() => {
    sent.length = 0;
    vi.stubGlobal('fetch', vi.fn(answer));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('la lista sale de la API, sin sábana ni empresa, y un enlace que las trae las ignora', async () => {
    open('/mdm/services?q=dist&sheet=1&company=0196f000-0000-7000-8000-000000000001');
    expect(await screen.findByText('Distribución de la API')).toBeInTheDocument();
    expect(sent.find(({ path }) => path === '/api/mdm/services')?.query.get('search')).toBe('dist');
    for (const label of PLACE_FILTERS()) expect(screen.queryByRole('button', { name: new RegExp(label) }), label).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('la ficha no tiene la pestaña que la API aún no guarda, y su dirección no existe', async () => {
    const { unmount } = open(`/mdm/services/${SERVICE_ID}/usages`);
    await screen.findByRole('heading', { level: 1, name: 'DIST-API' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent.replace(/\s*\(?\d+\)?$/, ''))).toEqual(['Datos', 'Usos y tributación', 'Referencias externas', 'Historial']);
    expect(await screen.findByText(/Gravado de la API/)).toBeInTheDocument();
    unmount();
    open(`/mdm/services/${SERVICE_ID}/business-units`);
    await waitFor(() => expect(screen.queryByRole('tab')).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { level: 1, name: 'DIST-API' })).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('las referencias salen de la API, y desvincular una lleva la versión de la referencia', async () => {
    const { user } = open(`/mdm/services/${SERVICE_ID}/references`);
    expect(await screen.findByText('400120')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /400120/, expanded: false }));
    await user.click(await screen.findByRole('menuitem', { name: 'Desvincular' }));
    await user.click(await screen.findByRole('button', { name: /^Desvincular/ }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'DELETE')).toMatchObject({ path: `${PATH}/external-references/${REFERENCE.id}`, ifMatch: '"5"' }));
    expect(unserved()).toEqual([]);
  });

  it('vincular elige el sistema en el catálogo de la API', async () => {
    const { user } = open(`/mdm/services/${SERVICE_ID}/references`);
    await user.click(await screen.findByRole('button', { name: 'Vincular con un sistema externo' }));
    const sheet = await screen.findByRole('dialog');
    await user.type(await within(sheet).findByRole('textbox', { name: /Clave|Código/ }), '400121');
    await user.click(within(sheet).getByRole('button', { name: /^Vincular/ }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `${PATH}/external-references`, ifMatch: null }));
    expect(unserved()).toEqual([]);
  });

  it('pedir la activación escribe en la API con la versión que se vio', async () => {
    const { user } = open(`/mdm/services/${SERVICE_ID}`);
    await user.click(await screen.findByRole('button', { name: /Acciones/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Solicitar activación/ }));
    await user.click(await screen.findByRole('button', { name: /^Solicitar/ }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `${PATH}/activation-request`, ifMatch: '"3"' }));
    expect(unserved()).toEqual([]);
  });

  it('sin mdm-api detrás, sigue completa en el simulador', async () => {
    renderMdm({ role: 'RESPONSABLE_MDM', path: '/mdm/services' });
    for (const label of PLACE_FILTERS()) expect(await screen.findByRole('button', { name: new RegExp(label) }), label).toBeInTheDocument();
    expect(sent.filter(({ path }) => path.startsWith('/api/mdm/'))).toEqual([]);
  });
});
