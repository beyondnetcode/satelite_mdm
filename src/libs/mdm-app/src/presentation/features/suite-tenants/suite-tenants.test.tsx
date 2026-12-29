import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/** «Inquilinos» con `mdm-api` detrás (D-082): los tenants reales en solo lectura y la empresa del propio. */

const OWN_ID = '0196f000-0000-7000-8000-0000000000a1';
const OTHER_ID = '0196f000-0000-7000-8000-0000000000a2';
const PARTY_ID = '0196f000-0000-7000-8000-000000000001';
const LIST = '/api/mdm/suite-tenants';
const COMPANY = '/api/mdm/tenant-company';
const TAX_ID = { countryCode: 'PE', schemeCode: 'RUC', value: '20100130204' };

const OWN = { id: OWN_ID, code: 'DOUKAST', name: 'Doukast Perú', type: 'INTERNAL', status: 'ACTIVE', hasMdm: true, isOwn: true, region: { countryCode: 'PE', currencyCode: 'PEN', timeZone: 'America/Lima' }, syncedAt: '2026-12-29T10:00:00Z' };
const OTHER = { ...OWN, id: OTHER_ID, code: 'ACME', name: 'Acme', type: 'EXTERNAL', status: 'TRIAL', isOwn: false, region: null };
const UNLINKED = { tenantId: OWN_ID, partyId: null, code: null, legalName: null, tradeName: null, taxId: null, isCurrentCompany: false, version: null };
const LINKED = { ...UNLINKED, partyId: PARTY_ID, code: 'REAL_SAC', legalName: 'Real S.A.C.', taxId: TAX_ID, isCurrentCompany: true, version: 4 };
const SUMMARY = {
  id: PARTY_ID,
  type: 'ORGANIZATION',
  code: 'REAL_SAC',
  legalName: 'Real S.A.C.',
  tradeName: null,
  status: 'Active',
  primaryIdentifier: { identifierId: '0196f000-0000-7000-8000-000000000003', ...TAX_ID, isPrimary: true, validFrom: '2026-01-01', validTo: null, isCurrent: true },
  currentRoleTypeCodes: ['INTERNAL_COMPANY'],
  version: 3,
  updatedAt: null,
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: Headers;
  readonly body: unknown;
}

const sent: Sent[] = [];
let company: unknown = UNLINKED;
let writeStatus = 204;

function served(path: string, query: URLSearchParams): unknown {
  if (path === LIST) return query.get('cursor') === null ? { items: [OTHER], nextCursor: 'c1', hasMore: true } : { items: [OWN], nextCursor: null, hasMore: false };
  if (path === '/api/mdm/parties') return { items: [SUMMARY], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 };
  if (path === COMPANY) return company;
  return { [`${LIST}/${OWN_ID}`]: OWN, [`${LIST}/${OTHER_ID}`]: OTHER }[path];
}

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, query: url.searchParams, headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
  const problem = (status: number, code: string) => new Response(JSON.stringify({ title: 'x', status, code }), { status, headers: { 'Content-Type': 'application/problem+json' } });
  if (method !== 'GET') {
    if (writeStatus === 412) return Promise.resolve(problem(412, 'precondition.failed'));
    company = method === 'PUT' ? LINKED : UNLINKED;
    return Promise.resolve(new Response(null, { status: writeStatus, headers: method === 'PUT' ? { ETag: '"4"' } : {} }));
  }
  const body = served(url.pathname, url.searchParams);
  return Promise.resolve(body === undefined ? problem(404, 'common.not_found') : new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

const toApi = () => sent.filter(({ path }) => path.startsWith('/api/mdm/'));
const write = () => sent.find(({ method, path }) => method !== 'GET' && path === COMPANY);
const open = (path: string, role: 'RESPONSABLE_MDM' | 'ANALISTA_DATOS_MAESTROS' = 'RESPONSABLE_MDM') => renderMdm({ partyApi: true, role, path });
const own = `/mdm/inquilinos/${OWN_ID}`;

describe('inquilinos con mdm-api', () => {
  beforeEach(() => {
    sent.length = 0;
    company = UNLINKED;
    writeStatus = 204;
    vi.stubGlobal('fetch', vi.fn(answer));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lista los tenants reales al entrar, sigue con el cursor y no ofrece crear', async () => {
    const { user } = open('/mdm/inquilinos');
    expect(await screen.findByRole('link', { name: 'ACME' })).toHaveAttribute('href', expect.stringContaining(`/inquilinos/${OTHER_ID}`));
    expect(screen.queryByRole('button', { name: /Nuevo inquilino/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Nuevo inquilino/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver más' }));
    expect(await screen.findByRole('link', { name: 'DOUKAST' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ACME' })).toBeInTheDocument();
    expect(sent.filter(({ path }) => path === LIST).map(({ query }) => query.get('cursor'))).toEqual([null, 'c1']);
  });

  it.each(['/mdm/inquilinos', own])('ofrece administrarlos en la suite solo a quien puede (%s)', async (path) => {
    const allowed = renderMdm({ partyApi: true, role: 'RESPONSABLE_MDM', path, tenantAdminUrl: '/studio/plataforma/tenants' });
    expect(await screen.findByRole('link', { name: 'Administrar en la suite' })).toHaveAttribute('href', '/studio/plataforma/tenants');
    allowed.unmount();
    open(path);
    await screen.findByText(path === own ? 'Doukast Perú' : 'Acme');
    expect(screen.queryByRole('link', { name: 'Administrar en la suite' })).not.toBeInTheDocument();
  });

  it.each(['/mdm/inquilinos', own])('avisa a la vista de que se crean y se modifican en la suite (%s)', async (path) => {
    open(path);
    expect(await screen.findByText('Los inquilinos se crean y se modifican en la suite. MDM solo los consulta.')).toBeInTheDocument();
  });

  it('los filtros de la dirección llegan a la API, y un estado que no existe se ignora', async () => {
    const view = open('/mdm/inquilinos?q=ac&estado=TRIAL');
    await screen.findByRole('link', { name: 'ACME' });
    const query = sent.find(({ path }) => path === LIST)?.query;
    expect([query?.get('search'), query?.get('status')]).toEqual(['ac', 'TRIAL']);
    view.unmount();
    sent.length = 0;
    open('/mdm/inquilinos?estado=OTRO');
    await screen.findByRole('link', { name: 'ACME' });
    expect(sent.find(({ path }) => path === LIST)?.query.has('status')).toBe(false);
  });

  it('la ficha de otro tenant no pide ni muestra su empresa', async () => {
    open(`/mdm/inquilinos/${OTHER_ID}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'ACME' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Empresa del inquilino' })).not.toBeInTheDocument();
    expect(toApi().some(({ path }) => path === COMPANY)).toBe(false);
  });

  it('un tenant que el servidor no deja ver dice que no se encontró', async () => {
    open(`/mdm/inquilinos/${PARTY_ID}`);
    expect(await screen.findByText(/No encontramos este inquilino/)).toBeInTheDocument();
  });

  it('elige la empresa entre las del grupo y la vincula solo si aún no había', async () => {
    const { user } = open(own);
    await user.click(await screen.findByRole('button', { name: 'Elegir empresa' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'real');
    await user.click(await screen.findByRole('option', { name: /Real S\.A\.C\./ }));
    expect(sent.find(({ path }) => path === '/api/mdm/parties')?.query.getAll('roleTypeCode')).toEqual(['INTERNAL_COMPANY']);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('link', { name: 'REAL_SAC · Real S.A.C.' })).toBeInTheDocument();
    expect(write()).toMatchObject({ method: 'PUT', body: { partyId: PARTY_ID } });
    expect(write()?.headers.get('If-None-Match')).toBe('*');
    expect(write()?.headers.has('If-Match')).toBe(false);
  });

  it('sin elegir socio no escribe', async () => {
    const { user } = open(own);
    await user.click(await screen.findByRole('button', { name: 'Elegir empresa' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Guardar' }));
    expect((await screen.findAllByText('Elige un socio de negocio.')).length).toBeGreaterThan(0);
    expect(write()).toBeUndefined();
  });

  it('quita la empresa con la versión leída', async () => {
    company = LINKED;
    const { user } = open(own);
    await user.click(await screen.findByRole('button', { name: 'Quitar' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Quitar' }));
    expect(await screen.findByText('Sin empresa asociada.')).toBeInTheDocument();
    expect(write()?.method).toBe('DELETE');
    expect(write()?.headers.get('If-Match')).toBe('"4"');
  });

  it('si otra persona la cambió, lo avisa y no cierra', async () => {
    company = LINKED;
    writeStatus = 412;
    const { user } = open(own);
    await user.click(await screen.findByRole('button', { name: 'Quitar' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Quitar' }));
    expect(await within(dialog).findByRole('button', { name: /Recargar/ })).toBeInTheDocument();
  });

  it('avisa cuando el socio dejó de ser empresa del grupo', async () => {
    company = { ...LINKED, isCurrentCompany: false };
    open(own);
    expect(await screen.findByText('Este socio de negocio ya no está activo como empresa del grupo.')).toBeInTheDocument();
  });

  it.each([['/mdm/inquilinos', 'Inquilinos'], [own, 'DOUKAST']])('en %s, «Inquilinos» va en «Partes» y es el único destino activo (D-081)', async (path, heading) => {
    open(path);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    const parties = within(screen.getByRole('list', { name: 'Partes' })).getAllByRole('link');
    expect(parties.map((link) => [link.textContent, link.getAttribute('aria-current')])).toEqual([['Socios de negocio', null], ['Inquilinos', 'page']]);
  });

  it('las direcciones del simulador, con pestaña, son el 404 de MDM', async () => {
    open(`${own}/sedes`);
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
  });

  it('sin mdm-api detrás no existe, y no pide nada (D-084)', async () => {
    renderMdm({ role: 'RESPONSABLE_MDM', path: '/mdm/inquilinos' });
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
    expect(toApi()).toEqual([]);
  });
});
