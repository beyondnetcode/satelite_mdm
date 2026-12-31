import type { MdmGateway, VesselQuery } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chooseOption } from '../../../testing/choose-option.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/** «Naves» (API-MDM-005 0.8.0 §3.12, PROP-MDM-009 §9.1): lista que abre vacía, ficha, alta, edición, estado y corrección del IMO. */

const ANALYST = 'ANALISTA_DATOS_MAESTROS';
const SEARCH = 'Buscar por número IMO o nombre';

function spying(calls: VesselQuery[]) {
  return (base: MdmGateway): MdmGateway =>
    overrideGateway(base, {
      listVessels: (query, options) => {
        calls.push(query);
        return base.listVessels(query, options);
      },
    });
}

async function openPage(options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path: '/mdm/vessels', role: ANALYST, ...options });
  await screen.findByRole('heading', { level: 1, name: 'Naves' });
  return rendered;
}

function results(): HTMLElement {
  return screen.getByRole('table', { name: 'Naves encontradas' });
}

function rowOf(imo: string): HTMLElement {
  const row = within(results())
    .getAllByRole('row')
    .find((item) => within(item).queryByText(imo, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${imo}`);
  return row;
}

async function searchFor(user: ReturnType<typeof renderMdm>['user'], text: string): Promise<void> {
  await user.type(screen.getByRole('combobox', { name: SEARCH }), `${text}{Enter}`);
  await screen.findByRole('table', { name: 'Naves encontradas' });
}

async function openRowMenu(user: ReturnType<typeof renderMdm>['user'], imo: string, item: string): Promise<void> {
  await user.click(within(rowOf(imo)).getByRole('button', { name: `Más acciones de la nave ${imo}` }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}

describe('lista con filtro mínimo (ADR-0283)', () => {
  it('abre vacía, sin consultar, con la invitación a buscar y «Nueva nave» para quien mantiene', async () => {
    const calls: VesselQuery[] = [];
    await openPage({ decorateGateway: spying(calls) });
    expect(screen.getByText(/Escribe al menos 3 caracteres del IMO o del nombre/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva nave' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('el estado solo no consulta; «navipac» lista las naves con sus columnas', async () => {
    const calls: VesselQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Inactivas' }));
    expect(await screen.findByText(/Falta un filtro que acote la búsqueda/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    await searchFor(user, 'navipac');
    expect(calls.at(-1)).toMatchObject({ search: 'navipac', limit: 50, cursor: null });
    expect(within(results()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['IMO', 'Nombre', 'Bandera', 'Naviera', 'Estado', 'Acciones']);
    expect(within(rowOf('9811012')).getByText('Navipac Callao')).toBeInTheDocument();
    expect(within(rowOf('9811036')).getByText('Desactivada')).toBeInTheDocument();
  });

  it('«Con naviera no elegible» lista la nave de la naviera que perdió el rol, con su aviso', async () => {
    const calls: VesselQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'Con naviera no elegible' }));
    await screen.findByRole('table', { name: 'Naves encontradas' });
    expect(calls.at(-1)).toMatchObject({ shippingLineEligibility: 'ineligible', search: null });
    const row = rowOf('9811074');
    expect(within(row).getByText('Naviera no elegible')).toBeInTheDocument();
    // Activa en MDM, pero sin naviera elegible no se ofrece en SIL: la fila no la presenta como «Activa».
    expect(within(row).getByText('No disponible')).toBeInTheDocument();
    expect(within(row).queryByText('Activa')).not.toBeInTheDocument();
    expect(within(results()).getAllByRole('row')).toHaveLength(2);
    // La ficha dice lo mismo que la fila.
    await user.click(within(row).getByRole('button', { name: '9811074' }));
    const sheet = await screen.findByRole('dialog', { name: /Nave 9811074/ });
    expect(await within(sheet).findByText('No disponible')).toBeInTheDocument();
    expect(within(sheet).queryByText('Activa')).not.toBeInTheDocument();
  });

  it('«Editar» una nave con naviera no elegible avisa bajo «Naviera» hasta que se elige otra', async () => {
    const { user } = await openPage({ store: new MdmMockStore() });
    await user.click(screen.getByRole('button', { name: 'Con naviera no elegible' }));
    await screen.findByRole('table', { name: 'Naves encontradas' });
    await openRowMenu(user, '9811074', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar la nave 9811074' });
    const warning = /NAVIERA-AUSTRAL · .* ya no tiene vigente el rol «Naviera»: esta nave no está disponible en SIL/;
    expect(within(dialog).getByText(warning)).toBeInTheDocument();
    const line = within(dialog).getByRole('combobox', { name: /^Naviera/ });
    await user.clear(line);
    await user.type(line, 'navi');
    await user.click(await within(dialog).findByRole('option', { name: /^NAVIERA-PACIFICO/ }));
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument();
  });

  it('«Opciones de búsqueda» aplica naviera y bandera juntas, las muestra como chips y cada chip se quita', async () => {
    const calls: VesselQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    await user.type(within(dialog).getByRole('combobox', { name: /^Naviera/ }), 'navi');
    await user.click(await within(dialog).findByRole('option', { name: /^NAVIERA-PACIFICO/ }));
    const flag = within(dialog).getByRole('combobox', { name: 'Bandera' });
    await waitFor(() => expect(flag).toBeEnabled());
    await chooseOption(user, flag, 'Perú');
    expect(calls, 'el borrador no consulta').toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await screen.findByRole('table', { name: 'Naves encontradas' });
    expect(calls.at(-1)).toMatchObject({ flagCountryCode: 'PE', search: null });
    expect(calls.at(-1)?.shippingLinePartyId).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Opciones de búsqueda, 2 aplicados' })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^Quitar el filtro de bandera/ }));
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ flagCountryCode: null }));
    expect(screen.getByRole('button', { name: /^Quitar el filtro de naviera NAVIERA-PACIFICO/ })).toBeInTheDocument();
  });

  it('«Cancelar» y «Escape» cierran la búsqueda avanzada sin consultar; «Restablecer» vacía el borrador', async () => {
    const calls: VesselQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    const trigger = screen.getByRole('button', { name: 'Opciones de búsqueda' });
    await user.click(trigger);
    let dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Solo naves con naviera no elegible' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Opciones de búsqueda' })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Con naviera no elegible' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(trigger);
    dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    expect(within(dialog).getByRole('checkbox', { name: 'Solo naves con naviera no elegible' })).not.toBeChecked();
    await user.type(within(dialog).getByRole('textbox', { name: /^Número IMO o nombre/ }), 'na');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    expect(within(dialog).getByRole('textbox', { name: /^Número IMO o nombre/ })).toHaveAccessibleDescription(/Escribe al menos 3 caracteres/);
    await user.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(within(dialog).getByRole('textbox', { name: /^Número IMO o nombre/ })).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Opciones de búsqueda' })).not.toBeInTheDocument());
    expect(calls).toHaveLength(0);
  });

  it('el IMO abre la ficha (VS-03) con la auditoría, también para quien solo consulta', async () => {
    const { user } = await openPage({ role: 'CONSULTOR' });
    expect(screen.queryByRole('button', { name: 'Nueva nave' })).not.toBeInTheDocument();
    await searchFor(user, '9811012');
    await user.click(within(rowOf('9811012')).getByRole('button', { name: '9811012' }));
    const details = await screen.findByRole('dialog', { name: 'Nave 9811012' });
    expect(await within(details).findAllByText('Navipac Callao')).not.toHaveLength(0);
    expect(within(details).getByText('Última modificación')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    const history = within(details).getByRole('region', { name: 'Correcciones del IMO' });
    expect(within(history).getByText('Esta nave no tiene correcciones: conserva el número IMO con el que se registró.')).toBeInTheDocument();
    expect(within(history).queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('la ficha muestra el historial de correcciones del IMO, de la más reciente a la más antigua, con su motivo, cuándo y quién', async () => {
    const { user } = await openPage({ role: 'CONSULTOR' });
    await searchFor(user, '9811062');
    await user.click(within(rowOf('9811062')).getByRole('button', { name: '9811062' }));
    const details = await screen.findByRole('dialog', { name: 'Nave 9811062' });
    const history = await within(details).findByRole('region', { name: 'Correcciones del IMO' });
    const entries = within(history).getAllByRole('listitem');
    expect(entries.map((entry) => within(entry).getByText(/^De \d{7} a \d{7}$/).textContent)).toEqual(['De 9811098 a 9811062', 'De 9811086 a 9811098']);
    expect(within(entries[0]!).getByText('El registro de la OMI trae otro número para este casco.')).toBeInTheDocument();
    expect(within(entries[1]!).getByText('Error de digitación en el alta: se invirtieron dos cifras.')).toBeInTheDocument();
    expect(within(entries[0]!).getByText(/responsable\.mdm/)).toBeInTheDocument();
    expect(within(details).queryByText('IMO anterior'), 'la última corrección ya es la primera entrada del historial').not.toBeInTheDocument();
  });
});

/** D-1072 (regla del propietario del 2026-11-26): la auditoría con la fecha del navegador y el nombre, nunca un GUID. */
describe('ficha: auditoría con la fecha del navegador y sin identificadores (D-1072)', () => {
  const ROSA = '0be70000-0000-4000-8000-000000000005';
  const CARMEN = '0be70000-0000-4000-8000-000000000006';
  const ANY_GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const SECONDS = /\d{1,2}:\d{2}:\d{2}/;

  function withActors(createdBy: string | null, updatedBy: string | null) {
    return (base: MdmGateway): MdmGateway =>
      overrideGateway(base, {
        getVessel: async (vesselId, options) => ({ ...(await base.getVessel(vesselId, options)), createdAt: '2026-11-26T00:26:05Z', createdBy, updatedAt: '2026-11-26T00:27:09Z', updatedBy }),
      });
  }

  async function openDetails(options: MdmRenderOptions): Promise<HTMLElement> {
    const { user } = await openPage({ role: 'CONSULTOR', ...options });
    await searchFor(user, '9811012');
    await user.click(within(rowOf('9811012')).getByRole('button', { name: '9811012' }));
    const details = await screen.findByRole('dialog', { name: 'Nave 9811012' });
    await within(details).findAllByText('Navipac Callao');
    return details;
  }

  it('«Creada» y «Última modificación» muestran fecha y hora con segundos, el nombre de quien mira y «otro usuario»', async () => {
    const details = await openDetails({ user: { id: ROSA, fullName: 'Rosa Medina' }, decorateGateway: withActors(ROSA, CARMEN) });
    const created = within(details).getByText(/· Rosa Medina$/);
    expect(created.textContent).toMatch(SECONDS);
    expect(created.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-26T00:26:05Z');
    expect(within(details).getByText(/· otro usuario$/).textContent).toMatch(SECONDS);
    expect(details.textContent).not.toMatch(ANY_GUID);
    expect(details.textContent).not.toContain('2026-11-26T');
  });

  it('sin actor conocido muestra solo la fecha: ni GUID ni «·» colgando', async () => {
    const details = await openDetails({ decorateGateway: withActors(null, '  ') });
    const times = Array.from(details.querySelectorAll('time'));
    expect(times.map((time) => time.getAttribute('datetime'))).toEqual(['2026-11-26T00:26:05Z', '2026-11-26T00:27:09Z']);
    for (const time of times) expect(time.parentElement?.textContent).toBe(time.textContent);
    expect(details.textContent).not.toMatch(ANY_GUID);
  });
});

describe('«Nueva nave»', () => {
  async function openNew(options: MdmRenderOptions = {}) {
    const rendered = await openPage(options);
    await rendered.user.click(screen.getByRole('button', { name: 'Nueva nave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva nave' });
    return { ...rendered, dialog };
  }

  it('el IMO con dígito de control erróneo se avisa al salir del campo y el envío marca lo obligatorio', async () => {
    const calls: VesselQuery[] = [];
    const { user, dialog } = await openNew({ decorateGateway: spying(calls) });
    const imo = within(dialog).getByRole('textbox', { name: /^Número IMO/ });
    await user.type(imo, '9811013');
    await user.tab();
    expect(imo).toHaveAccessibleDescription(/el último es de control: este no cuadra/);
    await user.click(within(dialog).getByRole('button', { name: 'Crear nave' }));
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /^Nombre/ })).toHaveAccessibleDescription('Escribe el nombre de la nave.'));
    expect(calls).toHaveLength(0);
  });

  it('crea la nave con su naviera y la lista la muestra', async () => {
    const store = new MdmMockStore();
    const { user, dialog } = await openNew({ store });
    await user.type(within(dialog).getByRole('textbox', { name: /^Número IMO/ }), '9074729');
    await user.type(within(dialog).getByRole('textbox', { name: /^Nombre/ }), 'Navipac Matarani');
    await chooseOption(user, within(dialog).getByRole('combobox', { name: /^Bandera/ }), 'Perú');
    await user.type(within(dialog).getByRole('combobox', { name: /^Naviera/ }), 'navi');
    await user.click(await within(dialog).findByRole('option', { name: /^NAVIERA-PACIFICO/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear nave' }));
    expect(await screen.findByText('Nave 9074729 creada.')).toBeInTheDocument();
    expect(await within(await screen.findByRole('table', { name: 'Naves encontradas' })).findByText('Navipac Matarani')).toBeInTheDocument();
    expect([...store.vessels.values()].find((vessel) => vessel.imoNumber === '9074729')).toMatchObject({ name: 'Navipac Matarani', flagCountryCode: 'PE', isActive: true });
  });

  it('la naviera con el rol terminado (NAVIERA-AUSTRAL) no se ofrece', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByRole('combobox', { name: /^Naviera/ }), 'austral');
    expect(await within(dialog).findAllByText('Ninguna naviera activa coincide.')).not.toHaveLength(0);
  });
});

describe('edición, estado y corrección del IMO', () => {
  it('«Editar» guarda el nombre y deja el IMO de solo lectura', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, '9811024');
    await openRowMenu(user, '9811024', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar la nave 9811024' });
    expect(within(dialog).queryByRole('textbox', { name: /^Número IMO/ })).not.toBeInTheDocument();
    const name = within(dialog).getByRole('textbox', { name: /^Nombre/ });
    await user.clear(name);
    await user.type(name, 'Navipac Paita II');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Nave 9811024 guardada.')).toBeInTheDocument();
    expect([...store.vessels.values()].find((vessel) => vessel.imoNumber === '9811024')?.name).toBe('Navipac Paita II');
  });

  it('desactivar pide confirmación y deja la nave desactivada', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, '9811048');
    await openRowMenu(user, '9811048', 'Desactivar');
    const dialog = await screen.findByRole('alertdialog', { name: '¿Desactivar la nave 9811048?' }).catch(() => screen.findByRole('dialog', { name: '¿Desactivar la nave 9811048?' }));
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Nave 9811048 desactivada.')).toBeInTheDocument();
    expect([...store.vessels.values()].find((vessel) => vessel.imoNumber === '9811048')?.isActive).toBe(false);
  });

  it('desactivar con la versión cambiada por otra persona: aviso, «Recargar» adopta la nueva y el reintento desactiva', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, '9811048');
    await openRowMenu(user, '9811048', 'Desactivar');
    const dialog = await screen.findByRole('alertdialog', { name: '¿Desactivar la nave 9811048?' }).catch(() => screen.findByRole('dialog', { name: '¿Desactivar la nave 9811048?' }));
    const vessel = [...store.vessels.values()].find((item) => item.imoNumber === '9811048');
    if (vessel !== undefined) vessel.version += 1;
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    const alert = await within(dialog).findByRole('alert');
    expect(vessel?.isActive).toBe(true);
    await user.click(within(alert).getByRole('button', { name: /^Recargar/ }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Nave 9811048 desactivada.')).toBeInTheDocument();
    expect(vessel?.isActive).toBe(false);
  });

  it('«Corregir el IMO» solo lo ofrece al Responsable de MDM y exige motivo', async () => {
    const analyst = await openPage();
    await searchFor(analyst.user, '9811062');
    await analyst.user.click(within(rowOf('9811062')).getByRole('button', { name: 'Más acciones de la nave 9811062' }));
    expect(screen.queryByRole('menuitem', { name: 'Corregir el IMO' })).not.toBeInTheDocument();
    analyst.unmount();

    const store = new MdmMockStore();
    const { user } = await openPage({ role: 'RESPONSABLE_MDM', store });
    await searchFor(user, '9811062');
    await openRowMenu(user, '9811062', 'Corregir el IMO');
    const dialog = await screen.findByRole('dialog', { name: 'Corregir el IMO de 9811062' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Número IMO correcto/ }), '9074729');
    await user.click(within(dialog).getByRole('button', { name: 'Corregir el IMO' }));
    expect(within(dialog).getByRole('textbox', { name: /^Motivo de la corrección/ })).toHaveAccessibleDescription(/Escribe el motivo de la corrección/);
    await user.type(within(dialog).getByRole('textbox', { name: /^Motivo de la corrección/ }), 'Error de digitación en el alta');
    await user.click(within(dialog).getByRole('button', { name: 'Corregir el IMO' }));
    expect(await screen.findByText('IMO corregido: la nave es ahora 9074729.')).toBeInTheDocument();
    await waitFor(() => expect([...store.vessels.values()].find((vessel) => vessel.imoNumber === '9074729')).toMatchObject({ previousImoNumber: '9811062' }));
  });
});
