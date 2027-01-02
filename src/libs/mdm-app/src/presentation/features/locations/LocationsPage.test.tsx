import { MdmProblemError } from '@mdm/contracts';
import type { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const siteOf = (store: MdmMockStore, code: string) => [...store.siteLocations.values()].find((item) => item.code === code);

type User = ReturnType<typeof renderMdm>['user'];

async function chooseAction(user: User, code: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Más acciones de ${code}` }));
  await user.click(screen.getByRole('menuitem', { name: action }));
}

describe('Sitios (API-MDM-007)', () => {
  it('abre vacía y busca por un identificador', async () => {
    const { user } = renderMdm({ path: '/mdm/sites', role: 'ANALISTA_DATOS_MAESTROS' });
    expect(await screen.findByText(/Escribe al menos 2 caracteres o elige un tipo/)).toBeInTheDocument();
    await user.type(screen.getByRole('combobox', { name: 'Buscar por código, nombre o identificador' }), '7750000000014{Enter}');
    expect(await screen.findByRole('button', { name: 'ALM-LURIN' })).toBeInTheDocument();
  });

  it('la ficha dice qué identificadores tiene y quién lo usa', async () => {
    const { user } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'CONSULTOR' });
    await user.click(await screen.findByRole('button', { name: 'ALM-LURIN' }));
    const sheet = await screen.findByRole('dialog', { name: 'Sitio ALM-LURIN' });
    expect(await within(sheet).findByText('7750000000014')).toBeInTheDocument();
    expect(await within(sheet).findByRole('link', { name: /ALMACENES PACÍFICO SUR.*LURIN/ })).toBeInTheDocument();
    // El consultor solo lee.
    expect(within(sheet).queryByRole('button', { name: /Terminar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo sitio' })).not.toBeInTheDocument();
  });

  it('registra un sitio solo con su punto y avisa si falta decir dónde está', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites', role: 'ANALISTA_DATOS_MAESTROS' });
    await user.click(await screen.findByRole('button', { name: 'Nuevo sitio' }));
    const sheet = await screen.findByRole('dialog', { name: 'Nuevo sitio' });
    await user.type(await within(sheet).findByRole('textbox', { name: 'Código (obligatorio)' }), 'patio-norte');
    await user.type(within(sheet).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Patio norte');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Tipo (obligatorio)' }), 'Patio de contenedores');
    await user.click(within(sheet).getByRole('button', { name: 'Registrar' }));
    expect(await within(sheet).findByRole('link', { name: 'Escribe la dirección o indica el lugar o el punto.' })).toBeInTheDocument();
    await user.type(within(sheet).getByRole('textbox', { name: 'Latitud' }), '-11,95');
    await user.type(within(sheet).getByRole('textbox', { name: 'Longitud' }), '-77,12');
    await user.click(within(sheet).getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('button', { name: 'PATIO-NORTE' })).toBeInTheDocument();
    expect(siteOf(store, 'PATIO-NORTE')?.point).toMatchObject({ latitude: -11.95, longitude: -77.12, source: 'Manual', precision: 'Address' });
  });

  it.each([true, false])('avisa de los sitios parecidos y dice si hay más de los que enseña (LO-10, hasMore %s)', async (hasMore) => {
    const { user } = renderMdm({
      path: '/mdm/sites',
      role: 'ANALISTA_DATOS_MAESTROS',
      decorateGateway: (base) => ({ ...base, findSimilarSiteLocations: async (query, options) => ({ ...(await base.findSimilarSiteLocations(query, options)), hasMore }) }),
    });
    await user.click(await screen.findByRole('button', { name: 'Nuevo sitio' }));
    const sheet = await screen.findByRole('dialog', { name: 'Nuevo sitio' });
    await user.type(await within(sheet).findByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Almacén Lurín');
    expect(await within(sheet).findByText('Puede que ya esté registrado')).toBeInTheDocument();
    expect(within(sheet).queryAllByText('Hay más: aquí están los 1 que más se parecen.')).toHaveLength(hasMore ? 1 : 0);
  });

  it('propone el punto desde la dirección, la persona elige y se guarda con su fuente (LO-12)', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'ANALISTA_DATOS_MAESTROS' });
    await chooseAction(user, 'ALM-LURIN', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar ALM-LURIN' });
    const line1 = await within(sheet).findByRole('textbox', { name: 'Dirección' });
    const propose = within(sheet).getByRole('button', { name: 'Proponer punto desde la dirección' });
    await user.clear(line1);
    await user.click(propose);
    expect(await within(sheet).findByText('Escribe la dirección.')).toBeInTheDocument();
    await user.type(line1, 'Av. Los Robles 100');
    await user.click(propose);
    await user.click(await within(sheet).findByRole('button', { name: 'Usar Av. Los Robles 100' }));
    expect(within(sheet).getByRole('textbox', { name: 'Latitud' })).toHaveValue('-12.0476');
    expect(within(sheet).getByText(/Propuesto por Simulador de MDM/)).toBeInTheDocument();

    // Cambiar la dirección avisa; no toca el punto.
    await user.type(line1, '1');
    expect(within(sheet).getByText(/La dirección cambió después de elegir este punto/)).toBeInTheDocument();
    await user.type(line1, '{Backspace}');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.point).toMatchObject({ source: 'Geocoded', sourceCode: 'SIMULADOR', precision: 'Address' }));

    await user.click(await screen.findByRole('button', { name: 'ALM-LURIN' }));
    expect(await within(await screen.findByRole('dialog', { name: 'Sitio ALM-LURIN' })).findByText(/Puntos inventados por el simulador/)).toBeInTheDocument();
  });

  it('si la dirección cambia, el punto se conserva como manual con el teclado, y el foco pasa a las coordenadas (G-793)', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'ANALISTA_DATOS_MAESTROS' });
    await chooseAction(user, 'ALM-LURIN', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar ALM-LURIN' });
    const line1 = await within(sheet).findByRole('textbox', { name: 'Dirección' });
    await user.click(within(sheet).getByRole('button', { name: 'Proponer punto desde la dirección' }));
    const [first] = await within(sheet).findAllByRole('button', { name: /^Usar / });
    if (first === undefined) throw new Error('Falta la propuesta');
    await user.click(first);
    expect(within(sheet).queryByRole('button', { name: 'Conservar como manual' })).not.toBeInTheDocument();
    await user.type(line1, '1');
    within(sheet).getByRole('button', { name: 'Conservar como manual' }).focus();
    await user.keyboard('{Enter}');
    expect(within(sheet).getByRole('textbox', { name: 'Latitud' })).toHaveFocus();
    expect(within(sheet).getByText(/El punto se guardará como manual/)).toBeInTheDocument();
    expect(within(sheet).queryByText(/La dirección cambió después/)).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.point).toMatchObject({ latitude: -12.0476, source: 'Manual', sourceCode: null }));
  });

  it('un punto geocodificado ya guardado se conserva al volver a escribir sus coordenadas (G-793)', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'ANALISTA_DATOS_MAESTROS' });
    const site = siteOf(store, 'ALM-LURIN');
    if (site === undefined) throw new Error('Falta ALM-LURIN');
    const license = { sourceCode: 'SIMULADOR', authority: 'Simulador de MDM', name: 'Ejemplo', url: null, attributionText: null };
    site.point = { latitude: -12.27, longitude: -76.87, elevationMeters: null, precision: 'Address', source: 'Geocoded', sourceCode: 'SIMULADOR', license, capturedAt: '2026-06-01T00:00:00Z' };
    await chooseAction(user, 'ALM-LURIN', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar ALM-LURIN' });
    await user.type(await within(sheet).findByRole('textbox', { name: 'Dirección' }), '1');
    const latitude = within(sheet).getByRole('textbox', { name: 'Latitud' });
    await user.clear(latitude);
    await user.type(latitude, '-12.27');
    expect(within(sheet).queryByText(/La dirección cambió después/)).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.point).toMatchObject({ latitude: -12.27, longitude: -76.87, source: 'Manual' }));
  });

  it('sin geocodificador, lo dice y el punto se escribe a mano', async () => {
    const problem = { status: 503, code: 'geocoding.not_configured', title: '', detail: null, instance: 'x', errors: {} } as const;
    const { user } = renderMdm({
      path: '/mdm/sites?q=ALM-LURIN',
      role: 'ANALISTA_DATOS_MAESTROS',
      decorateGateway: (base) => new Proxy(base, { get: (target, key) => (key === 'proposeSiteLocationPoints' ? () => Promise.reject(new MdmProblemError(problem, 'x')) : (Reflect.get(target, key) as unknown)) }),
    });
    await chooseAction(user, 'ALM-LURIN', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar ALM-LURIN' });
    await user.click(await within(sheet).findByRole('button', { name: 'Proponer punto desde la dirección' }));
    expect(await within(sheet).findByText(/falta configurar el servicio.*Escríbelo a mano/)).toBeInTheDocument();
  });

  it('corregir la dirección les llega a los establecimientos que lo usan', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'ANALISTA_DATOS_MAESTROS' });
    await chooseAction(user, 'ALM-LURIN', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar ALM-LURIN' });
    expect(await within(sheet).findByText(/Lo usa 1 establecimiento/)).toBeInTheDocument();
    const line1 = await within(sheet).findByRole('textbox', { name: 'Dirección' });
    await user.clear(line1);
    await user.type(line1, 'Antigua Panamericana Sur km 40');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar ALM-LURIN' })).not.toBeInTheDocument());
    const party = [...store.parties.values()].find((item) => item.code === 'ALMACENES-PACIFICO-SUR');
    expect(party?.establishments.find((item) => item.code === 'LURIN')?.address.line1).toBe('Antigua Panamericana Sur km 40');
  });

  it('agrega el código de otro sistema eligiendo cuál, y la ficha lo nombra', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'ANALISTA_DATOS_MAESTROS' });
    const erp = store.externalSystems.get('ERP');
    if (erp === undefined) throw new Error('Falta ERP');
    await chooseAction(user, 'ALM-LURIN', 'Agregar identificador');
    const sheet = await screen.findByRole('dialog', { name: 'Agregar identificador a ALM-LURIN' });
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Tipo de identificador (obligatorio)' }), 'ERP');
    await user.type(within(sheet).getByRole('textbox', { name: 'Valor (obligatorio)' }), 'PLT-100');
    await user.click(within(sheet).getByRole('button', { name: 'Agregar' }));
    expect(await within(sheet).findByText('Elige qué sistema da este código.')).toBeInTheDocument();
    const system = within(sheet).getByRole('combobox', { name: 'Sistema de origen (obligatorio)' });
    await user.selectOptions(system, await within(system).findByRole('option', { name: erp.name }));
    await user.click(within(sheet).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.identifiers[1]).toMatchObject({ scheme: 'ERP', value: 'PLT-100', externalSystemId: erp.id }));

    await user.click(await screen.findByRole('button', { name: 'ALM-LURIN' }));
    expect(await screen.findByText(new RegExp(`^${erp.name} · `))).toBeInTheDocument();
  });

  it('agrega un GLN con su dígito de control, termina otro y desactiva el sitio', async () => {
    const { user, store } = renderMdm({ path: '/mdm/sites?q=ALM-LURIN', role: 'ANALISTA_DATOS_MAESTROS' });
    await chooseAction(user, 'ALM-LURIN', 'Agregar identificador');
    const sheet = await screen.findByRole('dialog', { name: 'Agregar identificador a ALM-LURIN' });
    const value = within(sheet).getByRole('textbox', { name: 'Valor (obligatorio)' });
    await user.type(value, '7750000000025');
    await user.click(within(sheet).getByRole('button', { name: 'Agregar' }));
    expect(await within(sheet).findByText(/Revisa el GLN/)).toBeInTheDocument();
    await user.clear(value);
    await user.type(value, '7750000000021');
    await user.click(within(sheet).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.identifiers).toHaveLength(2));

    await user.click(await screen.findByRole('button', { name: 'ALM-LURIN' }));
    await user.click(await screen.findByRole('button', { name: 'Terminar 7750000000014' }));
    const end = await screen.findByRole('dialog', { name: 'Terminar 7750000000014' });
    await user.click(within(end).getByRole('button', { name: 'Terminar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.identifiers[0]?.validTo).not.toBeNull());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await chooseAction(user, 'ALM-LURIN', 'Desactivar');
    await user.click(within(await screen.findByRole('dialog', { name: '¿Desactivar ALM-LURIN?' })).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(siteOf(store, 'ALM-LURIN')?.status).toBe('Inactive'));
  });
});
