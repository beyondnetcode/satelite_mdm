import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DETAIL_TEXTS as DETAIL, SERVICES_TEXTS as T } from './texts.ts';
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

const PARTY_ID = '0196f000-0000-7000-8000-000000000001';
const ASSIGNMENT = {
  id: '0196f000-0000-7000-8000-000000000025', serviceId: SERVICE_ID, serviceVersion: 3, usageKind: 'SALE', partyId: PARTY_ID, partyCode: 'REAL_SAC', businessUnitCode: 'DEPOT', status: 'Active',
  displayStatus: 'Current', validFrom: '2026-01-01', validTo: null, asOf: '2026-12-31', isCurrent: true, isEffective: true, endedAt: null, endedBy: null, endReason: null,
  createdAt: '2026-12-31T10:00:00Z', createdBy: 'ana',
};
const UNIT = {
  id: '0196f000-0000-7000-8000-000000000026', partyId: PARTY_ID, partyVersion: 2, partyRoleId: '0196f000-0000-7000-8000-000000000027', businessUnitCode: 'DEPOT', businessUnitName: 'Depósito de la API',
  businessUnitIsActive: true, status: 'Active', displayStatus: 'Current', validFrom: '2026-01-01', validTo: null, asOf: '2026-12-31', isCurrent: true, isEffective: true, effectiveness: 'full',
  observations: null, systems: [], endedAt: null, endedBy: null, createdAt: '2026-12-31T10:00:00Z', createdBy: 'ana', updatedAt: null, updatedBy: null,
};
const COMPANY = {
  id: PARTY_ID, code: 'REAL_SAC', type: 'ORGANIZATION', legalName: 'Real S.A.C.', tradeName: null, status: 'Active', primaryIdentifier: null, roleTypeCodes: ['INTERNAL_COMPANY'], version: 2, updatedAt: null,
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
  '/api/mdm/parties': { items: [COMPANY], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 },
  [`/api/mdm/parties/${PARTY_ID}/business-units`]: { items: [UNIT] },
  '/api/mdm/catalogs/business-units': { items: [{ ...ENTRY, createdAt: '2026-12-31T10:00:00Z', createdBy: 'ana', code: 'DEPOT', name: 'Depósito de la API' }], catalogVersion: 1 },
  '/api/mdm/business-unit-assignments': { items: [{ ...UNIT, partyCode: 'REAL_SAC', partyLegalName: 'Real S.A.C.', partyStatus: 'Active' }], nextCursor: null, hasMore: false },
  [`${PATH}/usages/SALE/assignments`]: { items: [ASSIGNMENT] },
  '/api/mdm/service-usage-assignments': { items: [{ ...ASSIGNMENT, serviceCode: 'DIST-API', serviceStatus: 'Draft' }], nextCursor: null, hasMore: false },
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly ifMatch: string | null;
  readonly body: unknown;
}

const sent: Sent[] = [];

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, query: url.searchParams, ifMatch: new Headers(init?.headers).get('If-Match'), body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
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

  it('por empresa y unidad, los servicios salen de la API; la sede no se ofrece y un enlace que la trae la ignora', async () => {
    open(`/mdm/services?company=${PARTY_ID}&business-unit=DEPOT&establishment=0196f000-0000-7000-8000-000000000099`);
    expect(await screen.findByRole('link', { name: /DIST-API/ })).toBeInTheDocument();
    const query = sent.find(({ path }) => path === '/api/mdm/service-usage-assignments')?.query;
    expect([query?.get('partyId'), query?.get('businessUnitCode'), query?.get('establishmentId') ?? null]).toEqual([PARTY_ID, 'DEPOT', null]);
    for (const label of [T.sheet, T.companyChip, T.unitChip]) expect(screen.getByRole('button', { name: new RegExp(label) }), label).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(T.siteChip) })).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('quien no ve organizaciones no elige empresa ni sábana, y un enlace que las trae las ignora', async () => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_SERVICIOS', path: `/mdm/services?q=dist&sheet=yes&company=${PARTY_ID}` });
    expect(await screen.findByText('Distribución de la API')).toBeInTheDocument();
    for (const label of PLACE_FILTERS()) expect(screen.queryByRole('button', { name: new RegExp(label) }), label).not.toBeInTheDocument();
    expect(sent.some(({ path }) => path === '/api/mdm/parties' || path === '/api/mdm/service-usage-assignments')).toBe(false);
  });

  it('asociar elige la unidad y la empresa en la API y escribe con la versión del servicio', async () => {
    const { user } = open(`/mdm/services/${SERVICE_ID}/business-units`);
    expect(await screen.findByText('REAL_SAC')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Asociar/ }));
    const sheet = await screen.findByRole('dialog');
    await user.selectOptions(await within(sheet).findByRole('combobox', { name: /Unidad de negocio/ }), 'DEPOT');
    const company = within(sheet).getByRole('combobox', { name: /Empresa/ });
    await within(company).findByRole('option', { name: /Real S\.A\.C\./ });
    await user.selectOptions(company, UNIT.id);
    await user.click(within(sheet).getByRole('button', { name: /^Asociar/ }));
    await waitFor(() =>
      expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `${PATH}/usages/SALE/assignments`, ifMatch: '"3"', body: { partyId: PARTY_ID, businessUnitCode: 'DEPOT', validTo: null } }),
    );
    expect(unserved()).toEqual([]);
  });

  it('quien ve servicios y no organizaciones asocia una empresa y vincula con un sistema, sin pedir los socios', async () => {
    const reduced = { id: UNIT.id, partyId: PARTY_ID, partyCode: 'REAL_SAC', partyLegalName: 'Real S.A.C.', businessUnitCode: 'DEPOT', validFrom: '2026-01-01', validTo: null };
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const response = answer(input, init);
      return sent.at(-1)?.path === '/api/mdm/business-unit-assignments'
        ? Promise.resolve(new Response(JSON.stringify({ items: [reduced], nextCursor: null, hasMore: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        : response;
    }));
    const { user, unmount } = renderMdm({ partyApi: true, role: 'RESPONSABLE_SERVICIOS', path: `/mdm/services/${SERVICE_ID}/business-units` });
    await user.click(await screen.findByRole('button', { name: /Asociar/ }));
    const sheet = await screen.findByRole('dialog');
    await user.selectOptions(await within(sheet).findByRole('combobox', { name: /Unidad de negocio/ }), 'DEPOT');
    const company = within(sheet).getByRole('combobox', { name: /Empresa/ });
    await within(company).findByRole('option', { name: /Real S\.A\.C\./ });
    await user.selectOptions(company, UNIT.id);
    await user.click(within(sheet).getByRole('button', { name: /^Asociar/ }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `${PATH}/usages/SALE/assignments`, body: { partyId: PARTY_ID, businessUnitCode: 'DEPOT' } }));
    unmount();

    renderMdm({ partyApi: true, role: 'RESPONSABLE_SERVICIOS', path: `/mdm/services/${SERVICE_ID}/references` });
    await user.click(await screen.findByRole('button', { name: 'Vincular con un sistema externo' }));
    expect(await within(await screen.findByRole('dialog')).findAllByText(/SAP de la API/)).not.toHaveLength(0);
    expect(sent.some(({ path }) => path.startsWith('/api/mdm/parties'))).toBe(false);
  });

  it('terminar una asociación escribe en la API con la versión del servicio', async () => {
    const { user } = open(`/mdm/services/${SERVICE_ID}/business-units`);
    await user.click(await screen.findByRole('button', { name: /REAL_SAC/, expanded: false }));
    await user.click(await screen.findByRole('menuitem', { name: /Terminar/ }));
    await user.click(await screen.findByRole('button', { name: /^Terminar/ }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `${PATH}/usages/SALE/assignments/${ASSIGNMENT.id}/end`, ifMatch: '"3"' }));
    expect(unserved()).toEqual([]);
  });

  it('la ficha tiene todas sus pestañas, y una dirección desconocida no existe', async () => {
    const { unmount } = open(`/mdm/services/${SERVICE_ID}/usages`);
    await screen.findByRole('heading', { level: 1, name: 'DIST-API' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent.replace(/\s*\(?\d+\)?$/, ''))).toEqual(['Datos', 'Usos y tributación', DETAIL.tabAssignments, 'Referencias externas', 'Historial']);
    expect(await screen.findByText(/Gravado de la API/)).toBeInTheDocument();
    unmount();
    open(`/mdm/services/${SERVICE_ID}/otra`);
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

  describe('D-138: la relectura no cambia la versión con la que se guarda', () => {
    const REQUESTED = { requestedBy: 'otra-persona', requestedAt: '2026-12-31T10:00:00Z', comment: null, editedBy: [] };
    const THEIRS = 'Nombre que puso otra persona';
    const UNANSWERED = 'No recibimos respuesta del servidor y no sabemos si se guardó.';

    /** Un servidor con su versión: la primera escritura se pierde y, mientras tanto, otra persona guarda la versión 4. */
    function serveWithLostWrite(activationRequest: unknown) {
      let current = { ...SERVICE, activationRequest, activationPending: activationRequest !== null };
      let lost = false;
      vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const response = answer(input, init);
        const last = sent.at(-1);
        if (last?.method === 'GET') return last.path === PATH ? Promise.resolve(Response.json(current)) : response;
        if (!lost) {
          lost = true;
          current = { ...current, name: THEIRS, version: 4 };
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        if (last?.ifMatch === `"${String(current.version)}"`) return response;
        const problem = { type: 'about:blank', title: 'Cambió', status: 412, code: 'precondition.failed' };
        return Promise.resolve(new Response(JSON.stringify(problem), { status: 412, headers: { 'Content-Type': 'application/problem+json' } }));
      }));
    }
    const versions = (): Array<string | null> => sent.filter(({ method }) => method !== 'GET').map(({ ifMatch }) => ifMatch);

    it.each([
      ['editar', null, 'Editar', 'Guardar'],
      ['aprobar', REQUESTED, DETAIL.approve, /^Aprobar/],
    ])('%s: repetir tras la relectura envía la versión de apertura y recibe 412; después, la nueva', async (_case, request, openName, confirmName) => {
      serveWithLostWrite(request);
      const { user } = open(`/mdm/services/${SERVICE_ID}`);
      await user.click(await screen.findByRole('button', { name: openName }));
      const dialog = await screen.findByRole('dialog');
      const confirm = within(dialog).getByRole('button', { name: confirmName });
      await waitFor(() => expect(confirm).toBeEnabled());
      await user.click(confirm);
      expect(await within(dialog).findByText(UNANSWERED)).toBeInTheDocument();
      expect((await screen.findAllByText(THEIRS)).length).toBeGreaterThan(0);

      await user.click(confirm);
      await waitFor(() => expect(versions()).toEqual(['"3"', '"3"']));
      expect(await within(dialog).findByText(DETAIL.conflict)).toBeInTheDocument();

      await user.click(confirm);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(versions()).toEqual(['"3"', '"3"', '"4"']);
    });
  });

  it('sin mdm-api detrás, sigue completa en el simulador', async () => {
    renderMdm({ role: 'RESPONSABLE_MDM', path: '/mdm/services' });
    for (const label of PLACE_FILTERS()) expect(await screen.findByRole('button', { name: new RegExp(label) }), label).toBeInTheDocument();
    expect(sent.filter(({ path }) => path.startsWith('/api/mdm/'))).toEqual([]);
  });
});
