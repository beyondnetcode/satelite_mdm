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
  address: { line1: 'Av. Real 100', line2: null, geoPlaceId: null, geoPlace: null, ubigeo: '150101', department: 'Lima', province: 'Lima', district: 'Lima', postalCode: null, countryCode: 'PE', reference: null },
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
  // `INTERNAL_COMPANY` abre «Unidades de negocio» en el simulador: aquí no debe aparecer.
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

/** Rutas que la API sirve hoy; cualquier otra responde `404`, como el servidor. */
const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/parties': { items: [SUMMARY], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 },
  [`/api/mdm/parties/${PARTY_ID}`]: PARTY,
  [`/api/mdm/parties/${PARTY_ID}/establishments`]: { items: [SITE] },
  '/api/mdm/catalogs/party-role-types': { items: [ROLE_TYPE] },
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
  const body = SERVED[url.pathname];
  return Promise.resolve(body === undefined ? new Response(null, { status: 404 }) : new Response(JSON.stringify(body), { status: 200, headers }));
}

/** Solo lo que va a MDM: la cabecera de la suite pregunta por su cuenta a `ssm-api`. */
const toApi = (): Sent[] => sent.filter(({ path }) => path.startsWith('/api/mdm/'));

const unserved = (): string[] => toApi().filter(({ method, path }) => method === 'GET' && SERVED[path] === undefined).map(({ path }) => path);

const party = (section: string) => `/mdm/socios-de-negocio/${PARTY_ID}?seccion=${section}`;

describe('socios de negocio con mdm-api', () => {
  beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);
  beforeEach(() => {
    sent.length = 0;
    vi.stubGlobal('fetch', vi.fn(answer));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('la lista muestra los socios de la API y no pide el filtro por unidad de negocio, que aún no admite', async () => {
    renderMdm({ partyApi: true, path: '/mdm/socios-de-negocio?q=real&unidad=DEPOSITO' });
    expect(await screen.findByText('Real S.A.C.')).toBeInTheDocument();
    const list = sent.find(({ path }) => path === '/api/mdm/parties');
    expect(list?.query.get('search')).toBe('real');
    expect(list?.query.has('businessUnitCode')).toBe(false);
    expect(unserved()).toEqual([]);
  });

  it('la ficha no pinta lo que la API aún no guarda, y un enlace a esas secciones cae en «Datos generales»', async () => {
    renderMdm({ partyApi: true, path: party('relaciones') });
    await screen.findByRole('heading', { level: 1, name: 'REAL_SAC' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent.replace(/\s*\(\d+\)$/, ''))).toEqual(['Datos generales', 'Identificadores', 'Roles', 'Establecimientos', 'Historial']);
    expect(screen.getByRole('tab', { name: /Datos generales/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Ubicación de la organización')).not.toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('el historial sale de la ficha, sin pedir relaciones ni referencias', async () => {
    renderMdm({ partyApi: true, path: party('historial') });
    expect(await screen.findByText('El historial completo no está disponible.')).toBeInTheDocument();
    expect(unserved()).toEqual([]);
  });

  it('al editar una sede no propone un lugar del simulador y guarda la dirección como texto', async () => {
    const { user } = renderMdm({ partyApi: true, path: party('establecimientos') });
    await user.click(await screen.findByRole('button', { name: /CENTRAL/, expanded: false }));
    await user.click(await screen.findByRole('menuitem', { name: /Editar/ }));
    const dialog = await screen.findByRole('dialog');
    const city = await within(dialog).findByLabelText(/Ciudad/);
    expect(city).toHaveValue('Lima');
    await user.clear(city);
    await user.type(city, 'Miraflores');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(sent.some(({ method }) => method === 'PUT')).toBe(true));
    const put = sent.find(({ method }) => method === 'PUT');
    expect(put?.path).toBe(`/api/mdm/parties/${PARTY_ID}/establishments/${SITE_ID}`);
    expect(put?.body).toMatchObject({ address: { district: 'Miraflores', countryCode: 'PE' } });
    expect((put?.body as { address: object }).address).not.toHaveProperty('geoPlaceId');
    expect(unserved()).toEqual([]);
  });

  it('el alta no pide la ubicación propia, que la API rechaza', async () => {
    renderMdm({ partyApi: true, path: '/mdm/socios-de-negocio/nuevo' });
    expect(await screen.findByRole('button', { name: /Registrar/ })).toBeInTheDocument();
    expect(screen.queryByText('Ubicación de la organización')).not.toBeInTheDocument();
  });

  it('los tipos de rol salen de la API y no se editan', async () => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: '/mdm/tipos-de-rol' });
    expect(await screen.findByText('Empresa del grupo (API)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nuevo tipo/ })).not.toBeInTheDocument();
  });

  it('las demás áreas siguen en el simulador: no llaman a la API', async () => {
    renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path: '/mdm/tipos-de-contacto' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de contacto' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(1));
    expect(toApi()).toEqual([]);
  });

  it('sin mdm-api detrás, los socios siguen en el simulador', async () => {
    renderMdm({ path: '/mdm/socios-de-negocio?q=org' });
    await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(1));
    expect(toApi()).toEqual([]);
  });
});
