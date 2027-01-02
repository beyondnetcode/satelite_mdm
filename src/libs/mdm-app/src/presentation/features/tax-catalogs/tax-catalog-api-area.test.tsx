import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';

/** «Afectaciones tributarias» y «Detracciones» con `mdm-api` detrás (D-119, G-741): leen y escriben solo en ella. */

const AFFECTATIONS = '/api/mdm/catalogs/tax-affectation-types';
const DETRACTIONS = '/api/mdm/catalogs/detraction-codes';
const AUDIT = { createdAt: null, createdBy: null, updatedAt: null, updatedBy: null };
const ENTRY = { ...AUDIT, description: null, isActive: true, version: 1, countryCode: 'PE', seeded: true, firstActivatedAt: null, firstActivatedBy: null, verifiedAt: null, verifiedBy: null };
const DETRACTION = { ...ENTRY, code: 'PE-037', name: 'Servicios de la API', officialCode: '037', ratePercent: 12, rates: [{ ratePercent: 12, validFrom: '2018-04-01', validTo: null }] };

const SERVED: Readonly<Record<string, unknown>> = {
  '/api/mdm/geo/countries': { items: [{ alpha2: 'PE', alpha3: 'PER', numeric: '604', placeId: '33333333-3333-4333-8333-333333333333', officialName: 'Perú', englishName: null, status: 'Active', levelCount: 3, version: 1 }] },
  [AFFECTATIONS]: { items: [{ ...ENTRY, code: 'PE-10', name: 'Gravado de la API', officialCode: '10' }] },
  [DETRACTIONS]: { items: [DETRACTION] },
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly ifMatch: string | null;
  readonly body: unknown;
}

const sent: Sent[] = [];
let rejection: { readonly status: number; readonly code: string } | null = null;

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, ifMatch: new Headers(init?.headers).get('If-Match'), body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
  if (method !== 'GET' && rejection !== null) {
    const problem = { type: 'about:blank', title: 'No', detail: 'No', instance: url.pathname, ...rejection };
    return Promise.resolve(new Response(JSON.stringify(problem), { status: rejection.status, headers: { 'Content-Type': 'application/problem+json' } }));
  }
  if (method !== 'GET') return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"2"' } }));
  const body = SERVED[url.pathname];
  return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status: body === undefined ? 404 : 200, headers: { 'Content-Type': 'application/json' } }));
}

const open = (path: string, tenantType: MdmRenderOptions['tenantType'] = 'INTERNAL') => renderMdm({ partyApi: true, tenantType, path, role: 'RESPONSABLE_MDM' });

async function choosePeru(user: ReturnType<typeof open>['user']): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'País' }));
  await user.click(await screen.findByRole('menuitemradio', { name: 'Perú' }));
}

let polyfill: ReturnType<typeof installDialogPolyfill>;

describe('los catálogos tributarios con mdm-api', () => {
  beforeAll(() => {
    polyfill = installDialogPolyfill();
  });
  afterAll(() => {
    polyfill.uninstall();
  });
  beforeEach(() => {
    sent.length = 0;
    rejection = null;
    vi.stubGlobal('fetch', vi.fn(answer));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('corrige los tramos en la API con la versión leída', async () => {
    const { user } = open('/mdm/detraction-codes');
    await choosePeru(user);
    await user.click(await screen.findByRole('button', { name: 'PE-037' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar Servicios de la API' });
    const rate = within(dialog).getByRole('textbox', { name: 'Tasa del tramo 1 (%) (obligatorio)' });
    await user.clear(rate);
    await user.type(rate, '8,2');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(sent.find(({ method }) => method === 'PUT')).toEqual({
        method: 'PUT',
        path: `${DETRACTIONS}/PE/PE-037`,
        ifMatch: '"1"',
        body: { code: 'PE-037', name: 'Servicios de la API', rates: [{ ratePercent: 8.2, validFrom: '2018-04-01', validTo: null }] },
      }),
    );
  });

  it('desactiva un tipo de afectación con la versión leída', async () => {
    const { user } = open('/mdm/tax-affectation-types');
    await choosePeru(user);
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Gravado de la API' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Desactivar' }));
    await user.click(within(await screen.findByRole('dialog', { name: '¿Desactivar Gravado de la API?' })).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: `${AFFECTATIONS}/PE/PE-10/deactivate`, ifMatch: '"1"' }));
  });

  it('marca un código como contrastado con la versión leída', async () => {
    const { user } = open('/mdm/detraction-codes');
    await choosePeru(user);
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Servicios de la API' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Marcar como contrastado' }));
    await user.click(within(await screen.findByRole('dialog', { name: '¿Marcar PE-037 como contrastado?' })).getByRole('button', { name: 'Marcar como contrastado' }));
    await waitFor(() => expect(sent.find(({ method }) => method === 'POST')).toEqual({ method: 'POST', path: `${DETRACTIONS}/PE/PE-037/verify`, ifMatch: '"1"', body: null }));
  });

  it('un código oficial repetido se marca en su campo', async () => {
    rejection = { status: 409, code: 'tax_affectation_type.official_code_not_unique' };
    const { user } = open('/mdm/tax-affectation-types');
    await choosePeru(user);
    await user.click(await screen.findByRole('button', { name: 'Nuevo tipo de afectación' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de afectación' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), '99');
    const official = within(dialog).getByRole('textbox', { name: 'Código oficial (obligatorio)' });
    await user.type(official, '10');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Otro');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(official).toHaveAccessibleDescription(/ya es de otro tipo de afectación del mismo país/));
  });

  it.each(['/mdm/tax-affectation-types', '/mdm/detraction-codes'])('un tenant cliente no los mantiene, aunque apruebe sus servicios: %s', async (path) => {
    open(path, 'EXTERNAL');
    expect(await screen.findByText(/son los mismos para todas las empresas de la suite/)).toBeInTheDocument();
    for (const name of ['Afectaciones tributarias', 'Detracciones']) expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    expect(sent.filter(({ path: url }) => url === AFFECTATIONS || url === DETRACTIONS)).toEqual([]);
  });
});
