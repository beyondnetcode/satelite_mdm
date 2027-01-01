import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/**
 * «Configuración regional» y «Monedas» con `mdm-api` detrás (G-732, D-102): hablan solo con la API, y solo el tenant interno cambia lo
 * que es común a todos (D-069). Las respuestas son las que dio la API de verdad en su prueba de extremo a extremo.
 */

const SETTINGS = '/api/mdm/catalogs/regional-settings';
const CURRENCIES = '/api/mdm/catalogs/currencies';
const SPAIN = {
  countryCode: 'ES', currencyCodes: ['EUR', 'USD'], timeZones: ['Europe/Madrid'], formatLocale: 'es-ES', measurementSystem: 'metric', weekStart: 1, clockCycle: 'h23', version: 1,
  createdAt: '2026-12-31T13:37:36.357+00:00', createdBy: 'usuario-de-prueba', updatedAt: null, updatedBy: null,
};
const currency = (code: string, numericCode: string, name: string) => ({ code, numericCode, name, minorUnits: 2, isActive: true, version: 1 });
const SERVED: Readonly<Record<string, unknown>> = {
  [SETTINGS]: { items: [SPAIN] },
  [CURRENCIES]: { items: [currency('EUR', '978', 'Euro'), currency('USD', '840', 'Dólar estadounidense')] },
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers;
  readonly body: unknown;
}

const sent: Sent[] = [];

function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://suite.localhost');
  const method = init?.method ?? 'GET';
  sent.push({ method, path: url.pathname, headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
  if (method === 'POST' && !url.pathname.endsWith('activate')) return Promise.resolve(new Response(JSON.stringify({ code: 'GBP', version: 1 }), { status: 201, headers: { 'Content-Type': 'application/json' } }));
  if (method !== 'GET') return Promise.resolve(new Response(null, { status: 204, headers: { ETag: '"2"' } }));
  const body = SERVED[url.pathname];
  return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status: body === undefined ? 404 : 200, headers: { 'Content-Type': 'application/json' } }));
}

const PATH = '/mdm/regional-settings';
const OWNER = 'RESPONSABLE_MDM';
let polyfill: ReturnType<typeof installDialogPolyfill>;

describe('lo regional de cada país con mdm-api', () => {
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

  it('muestra los países de la API, sin los de ejemplo, y guarda con la versión leída', async () => {
    const { user } = renderMdm({ partyApi: true, tenantType: 'INTERNAL', path: PATH, role: OWNER });
    expect(await screen.findByRole('cell', { name: 'España' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Ecuador' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ES/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Configuración regional de España' });
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Moneda principal/ }), 'USD');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(sent.some(({ method }) => method === 'PUT')).toBe(true));
    const put = sent.find(({ method }) => method === 'PUT');
    expect(put?.path).toBe(`${SETTINGS}/ES`);
    expect(put?.headers.get('If-Match')).toBe('"1"');
    expect(put?.body).toMatchObject({ timeZones: ['Europe/Madrid'], formatLocale: 'es-ES', weekStart: 1 });
  });

  it('un tenant cliente la consulta, pero no la cambia, y se le dice por qué', async () => {
    renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: PATH, role: OWNER });
    const row = (await screen.findByRole('cell', { name: 'España' })).closest('tr');
    if (row === null) throw new Error('Sin fila de España');
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'Agregar país' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription(/la misma para todas las empresas de la suite/);
  });

  it('si no se conoce el tipo del tenant, se ofrece lo que diga el permiso', async () => {
    renderMdm({ partyApi: true, path: PATH, role: OWNER });
    expect(await screen.findByRole('cell', { name: 'España' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar país' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('«Monedas» da de alta en la API y desactiva con la versión leída', async () => {
    const { user } = renderMdm({ partyApi: true, tenantType: 'INTERNAL', path: '/mdm/currencies', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Nueva moneda' }));
    const sheet = await screen.findByRole('dialog', { name: 'Nueva moneda' });
    await user.type(within(sheet).getByRole('textbox', { name: /^Código(?! num)/ }), 'gbp');
    await user.type(within(sheet).getByRole('textbox', { name: /^Nombre/ }), 'Libra');
    await user.type(within(sheet).getByRole('textbox', { name: /^Código numérico/ }), '826');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Decimales/ }), '2');
    await user.click(within(sheet).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText('Moneda GBP creada.')).toBeInTheDocument();
    expect(sent.find(({ method }) => method === 'POST')).toMatchObject({ path: CURRENCIES, body: { code: 'GBP', numericCode: '826', name: 'Libra', minorUnits: 2 } });

    await user.click(await screen.findByRole('button', { name: 'Más acciones de la moneda Euro' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Desactivar' }));
    await user.click(within(await screen.findByRole('dialog', { name: '¿Desactivar la moneda Euro?' })).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Moneda Euro desactivada.')).toBeInTheDocument();
    const off = sent.find(({ path }) => path === `${CURRENCIES}/EUR/deactivate`);
    expect(off?.headers.get('If-Match')).toBe('"1"');
  });

  it('un tenant cliente ve las monedas, pero no las cambia', async () => {
    renderMdm({ partyApi: true, tenantType: 'EXTERNAL', path: '/mdm/currencies', role: OWNER });
    expect(await screen.findByText('Dólar estadounidense')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Más acciones/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva moneda' })).toHaveAccessibleDescription(/las mismas para todas las empresas de la suite/);
  });

  it('«Monedas» lista las de la API', async () => {
    renderMdm({ partyApi: true, path: '/mdm/currencies', role: OWNER });
    expect(await screen.findByText('Dólar estadounidense')).toBeInTheDocument();
    expect(sent.filter(({ path }) => path.startsWith('/api/mdm/')).map(({ path }) => path)).toEqual([CURRENCIES]);
  });
});
