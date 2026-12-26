import { MdmProblemError, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { openPartySection, partyIdOf, PARTY_PAGE_PRELOAD_TIMEOUT, preloadPartyPage, type OpenPartyOptions } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});
beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);

/** La responsable de MDM (`carmen.rios` en las cuentas de prueba) tiene todos los accesos. */
const OWNER: MdmRole = 'RESPONSABLE_MDM';

type Opened = Awaited<ReturnType<typeof openPartySection>>;
type User = Opened['user'];

/** Abre la ficha en «Establecimientos», elige el establecimiento y su pestaña «Lugares de llenado». */
async function openSites(code: string, establishment: string, options: Omit<OpenPartyOptions, 'section'> & { readonly closed?: boolean } = {}): Promise<Opened> {
  const { closed = false, ...rest } = options;
  const opened = await openPartySection(code, { role: OWNER, ...rest, section: 'establecimientos' });
  const { user } = opened;
  // Un establecimiento cerrado solo figura con el filtro «Cerrados».
  if (closed) await user.click(within(await screen.findByRole('tablist', { name: 'Filtrar establecimientos por estado' })).getByRole('tab', { name: 'Cerrados' }));
  await user.click(await screen.findByRole('button', { name: new RegExp(`^${establishment} · `) }));
  await user.click(await screen.findByRole('tab', { name: 'Lugares de llenado' }));
  return opened;
}

function sitesTable(code: string): Promise<HTMLElement> {
  return screen.findByRole('table', { name: new RegExp(`^Lugares de llenado de ${code}`) });
}

async function rowOf(name: string): Promise<HTMLElement> {
  const row = (await screen.findByRole('rowheader', { name })).closest('tr');
  if (row === null) throw new Error(`Sin fila para ${name}`);
  return row;
}

async function openForm(user: User) {
  await user.click(screen.getByRole('button', { name: 'Abrir lugar de llenado' }));
  const dialog = await screen.findByRole('dialog', { name: 'Abrir lugar de llenado' });
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveFocus());
  return dialog;
}

function siteOf(store: MdmMockStore, code: string) {
  const site = [...store.fillingSites.values()].find((item) => item.code === code);
  if (site === undefined) throw new Error(`Sin lugar ${code}`);
  return site;
}

describe('Establecimiento: pestaña «Lugares de llenado» (PROP-MDM-005 §7)', () => {
  it('muestra la tabla de lugares y, al desplegar uno, su detalle y sus zonas', async () => {
    const { user } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const table = await sitesTable('PLANTA-PIURA');
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Código',
      'Nombre',
      'Tipo',
      'Apto reefer',
      'Carga peligrosa',
      'Horario',
      'Estado',
      'Zonas',
      'Acciones',
    ]);
    const packing = await rowOf('Packing 1');
    expect(await within(packing).findByText('Planta de empaque (propuesta)')).toBeInTheDocument();
    expect(within(packing).getByText('L-S 06:00-18:00')).toBeInTheDocument();
    expect(within(packing).getByText('Activo')).toBeInTheDocument();
    // Por defecto, solo los activos.
    expect(screen.queryByRole('rowheader', { name: 'Patio de llenado norte' })).not.toBeInTheDocument();

    const toggle = within(packing).getByRole('button', { name: /3 zonas del lugar PACKING-1/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('-5.1783, -80.6549 · geocerca de 300 m')).toBeInTheDocument();
    expect(screen.getByText('La del establecimiento')).toBeInTheDocument();
    const zones = screen.getByRole('table', { name: /^Zonas de llenado de PACKING-1/ });
    expect(within(zones).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Andén A', 'Andén B', 'Andén C']);
    expect(within(await rowOf('Andén C')).getByText('Inactivo')).toBeInTheDocument();
  });

  it('abre un lugar: valida el rango de las coordenadas y lo guarda con el código normalizado', async () => {
    const { user, store } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    await sitesTable('PLANTA-PIURA');
    const dialog = await openForm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await within(dialog).findByRole('link', { name: 'Escribe el código del lugar.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Elige el tipo de lugar.' })).toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'packing 2');
    expect(within(dialog).getByText('Se guardará como PACKING_2.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Packing 2');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de lugar (obligatorio)' }), 'Planta de empaque (propuesta)');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Apto para contenedor reefer' }));
    const latitude = within(dialog).getByRole('textbox', { name: 'Latitud' });
    await user.type(latitude, '-95');
    await user.tab();
    expect(latitude).toHaveAccessibleDescription('La latitud va de -90 a 90.');
    await user.clear(latitude);
    await user.type(latitude, '-5,19');
    await user.type(within(dialog).getByRole('textbox', { name: 'Longitud' }), '-80.66');
    await user.type(within(dialog).getByRole('textbox', { name: 'Radio de la geocerca, en metros (opcional)' }), '250');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));

    expect(await screen.findByText('Lugar PACKING_2 abierto.')).toBeInTheDocument();
    expect(siteOf(store, 'PACKING_2')).toMatchObject({ name: 'Packing 2', kindCode: 'PACKING_PLANT', acceptsReefer: true, latitude: -5.19, longitude: -80.66, geofenceRadiusMeters: 250 });
    expect(await rowOf('Packing 2')).toBeInTheDocument();
  });

  it('409 del código en otro establecimiento del socio de negocio se pinta en «Código»', async () => {
    const decorate = (base: MdmGateway) =>
      overrideGateway(base, {
        openFillingSite: () =>
          Promise.reject(new MdmProblemError({ title: 'Conflicto', detail: null, instance: 'prueba', errors: {}, status: 409, code: 'filling_site.code_not_unique' }, 'prueba')),
      });
    const { user } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA', { decorateGateway: decorate });
    await sitesTable('PLANTA-PIURA');
    const dialog = await openForm(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'OTRO');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Otro');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de lugar (obligatorio)' }), 'Otro (propuesta)');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    await waitFor(() => expect(code).toHaveAttribute('aria-invalid', 'true'));
    expect(code).toHaveAccessibleDescription(/Ya hay un lugar de llenado con este código en el socio de negocio/);
  });

  it('editar con la versión de apertura: 412 ofrece «Recargar y revisar» y conserva el borrador', async () => {
    const { user, store } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: 'Más acciones del lugar PACKING-1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar el lugar PACKING-1' });
    const schedule = within(dialog).getByRole('textbox', { name: 'Horario de atención (opcional)' });
    await user.clear(schedule);
    await user.type(schedule, 'L-D 05:00-20:00');
    store.simulateConcurrentEdit(partyIdOf(store, 'AGROEXPORT-NORTE'));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: 'Recargar y revisar' })).not.toBeInTheDocument());
    expect(schedule).toHaveValue('L-D 05:00-20:00');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(siteOf(store, 'PACKING-1').scheduleNotes).toBe('L-D 05:00-20:00');
  });

  it('añade una zona: no supera la capacidad del lugar y aparece en la lista', async () => {
    const { user, store } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: /zonas del lugar PACKING-1/ }));
    await user.click(screen.getByRole('button', { name: 'Añadir zona' }));
    const dialog = await screen.findByRole('dialog', { name: 'Añadir zona al lugar PACKING-1' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'd');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Andén D');
    const capacity = within(dialog).getByRole('textbox', { name: 'Contenedores a la vez (opcional)' });
    await user.type(capacity, '9');
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }));
    expect(await within(dialog).findByRole('link', { name: 'El lugar admite 4 a la vez: la zona no puede superarlo.' })).toBeInTheDocument();
    await user.clear(capacity);
    await user.type(capacity, '1');
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }));
    expect(await screen.findByText('Zona D añadida.')).toBeInTheDocument();
    expect(siteOf(store, 'PACKING-1').zones.map((zone) => zone.code)).toEqual(['A', 'B', 'C', 'D']);
    expect(await rowOf('Andén D')).toBeInTheDocument();
  });

  it('reactiva una zona con un clic y cierra el lugar con confirmación (desactiva sus zonas)', async () => {
    const { user, store } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: /zonas del lugar PACKING-1/ }));
    await user.click(within(await rowOf('Andén C')).getByRole('button', { name: 'Más acciones de la zona C' }));
    await user.click(screen.getByRole('menuitem', { name: 'Reactivar' }));
    expect(await screen.findByText('Zona C reactivada.')).toBeInTheDocument();

    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: 'Más acciones del lugar PACKING-1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Cerrar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Cerrar el lugar PACKING-1?' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    expect(within(dialog).getByText('Tiene 3 zonas activas, que quedarán desactivadas.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar lugar' }));
    expect(await screen.findByText('Lugar PACKING-1 cerrado.')).toBeInTheDocument();
    const closed = siteOf(store, 'PACKING-1');
    expect(closed.status).toBe('Closed');
    expect(closed.zones.every((zone) => zone.status === 'Inactive')).toBe(true);
  });

  it('establecimiento cerrado: todo de solo lectura con su motivo y el filtro en «Todos»', async () => {
    await openSites('CORPORACION-PACIFICO-SUR', 'PLANTA-CALLAO', { closed: true });
    expect(await screen.findByText('El establecimiento está cerrado: sus lugares de llenado se cerraron con él y son de solo lectura.')).toBeInTheDocument();
    expect(within(screen.getByRole('tablist', { name: 'Filtrar lugares de llenado' })).getByRole('tab', { name: 'Todos' })).toHaveAttribute('aria-selected', 'true');
    const row = await rowOf('Zona de consolidación');
    expect(within(row).getByText(/^Cerrado el /)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir lugar de llenado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones del lugar/ })).not.toBeInTheDocument();
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s lee los lugares pero no ve acciones', async (role) => {
    await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA', { role });
    await rowOf('Packing 1');
    expect(screen.queryByRole('button', { name: 'Abrir lugar de llenado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones del lugar/ })).not.toBeInTheDocument();
  });

  it('socio de negocio suspendido: «Abrir lugar de llenado» deshabilitado con su motivo; editar sigue', async () => {
    const store = new MdmMockStore();
    const party = store.parties.get(partyIdOf(store, 'AGROEXPORT-NORTE'));
    if (party === undefined) throw new Error('Sin Party');
    party.status = 'Suspended';
    await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA', { store });
    await rowOf('Packing 1');
    expect(screen.getByRole('button', { name: 'Abrir lugar de llenado' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('No disponible mientras el socio de negocio esté suspendido.').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Más acciones del lugar PACKING-1' })).toBeInTheDocument();
  });

  it('en compact, el establecimiento despliega sus lugares en tarjetas', async () => {
    const { user } = await openPartySection('AGROEXPORT-NORTE', { role: OWNER, section: 'establecimientos', width: WIDTHS.compact });
    const toggle = await screen.findByRole('button', { name: 'Lugares de llenado de PLANTA-PIURA' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    const list = await screen.findByRole('list', { name: 'Lugares de llenado de PLANTA-PIURA' });
    // El código de la tarjeta es el enlace a su hoja: el título se compone del botón y el nombre.
    expect((await within(list).findByRole('button', { name: 'PACKING-1' })).closest('span')).toHaveTextContent('PACKING-1 · Packing 1');
    expect(screen.queryByRole('table', { name: /^Lugares de llenado/ })).not.toBeInTheDocument();
  });
});

describe('Lugar de llenado: IMO admitidos (API-MDM-002 0.26.0 §5.10)', () => {
  it('la tabla dice qué IMO admite cada lugar: los códigos, «Cualquier IMO» o «No»; el detalle marca uno inactivo', async () => {
    const piscos = await openSites('PISCOS-DEL-SUR', 'ICA');
    const bodega = await rowOf('Bodega de despacho');
    expect(within(bodega).getByRole('list').textContent).toBe('38');
    piscos.unmount();

    const { user } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    expect(within(await rowOf('Packing 1')).getAllByText('No')).not.toHaveLength(0);
    await user.click(within(await screen.findByRole('tablist', { name: /Filtrar lugares/ })).getByRole('tab', { name: 'Inactivos' }));
    const patio = await rowOf('Patio de llenado norte');
    await waitFor(() => expect(within(patio).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['5.1', '5.2 (inactivo)']));
    await user.click(within(patio).getByRole('button', { name: /zonas del lugar PATIO-NORTE/ }));
    const detail = await screen.findByLabelText('Detalle del lugar PATIO-NORTE');
    expect(within(detail).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['5.1 · Sustancias comburentes', '5.2 · Peróxidos orgánicos (inactivo)']);
  });

  it('un lugar que admite carga peligrosa sin precisar muestra «Cualquier IMO»', async () => {
    await openSites('CONCENTRADOS-DEL-CENTRO', 'PLANTA-PASCO');
    expect(within(await rowOf('Cancha de embarque')).getByText('Cualquier IMO')).toBeInTheDocument();
  });

  it('editar: elige entre los IMO activos y vigentes; apagar la marca oculta el campo y vacía la lista', async () => {
    const { user, store } = await openSites('PISCOS-DEL-SUR', 'ICA');
    await user.click(within(await rowOf('Bodega de despacho')).getByRole('button', { name: 'Más acciones del lugar BODEGA-DESPACHO' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar el lugar BODEGA-DESPACHO' });
    const field = await within(dialog).findByRole('button', { name: /^IMO admitidos \(opcional\) 3 · Líquidos inflamables/ });
    expect(field).toHaveAccessibleDescription('Déjalo vacío si admite cualquier IMO.');
    await user.click(field);
    const panel = within(within(dialog).getByRole('group', { name: 'IMO admitidos (opcional)' }));
    expect(panel.getByRole('checkbox', { name: '2.1 · Gases inflamables (categoría 2 · Gases)' })).not.toBeChecked();
    // 1.1 (pendiente de validar), 5.2 y 7 (desactivados) y 4.3 (vencido) no se ofrecen.
    for (const code of ['1.1', '5.2', '7', '4.3']) expect(panel.queryByRole('checkbox', { name: new RegExp(`^${code.replace('.', '\\.')} · `) })).not.toBeInTheDocument();
    await user.click(panel.getByRole('checkbox', { name: '2.1 · Gases inflamables (categoría 2 · Gases)' }));
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(siteOf(store, 'BODEGA-DESPACHO').acceptedDangerousGoodsCodes).toEqual(['2.1', '3', '8']);

    await user.click(within(await rowOf('Bodega de despacho')).getByRole('button', { name: 'Más acciones del lugar BODEGA-DESPACHO' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const again = await screen.findByRole('dialog', { name: 'Editar el lugar BODEGA-DESPACHO' });
    await user.click(within(again).getByRole('checkbox', { name: 'Admite carga peligrosa (IMO)' }));
    expect(within(again).queryByRole('button', { name: /^IMO admitidos/ })).not.toBeInTheDocument();
    await user.click(within(again).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(siteOf(store, 'BODEGA-DESPACHO')).toMatchObject({ acceptsDangerousGoods: false, acceptedDangerousGoodsCodes: [] }));
  });

  it('el 422 de un IMO desactivado mientras se editaba va en «IMO admitidos» con texto claro', async () => {
    const decorate = (base: MdmGateway) =>
      overrideGateway(base, {
        changeFillingSite: () =>
          Promise.reject(
            new MdmProblemError(
              { title: 'Valor no admisible', detail: null, instance: 'prueba', errors: { acceptedDangerousGoodsCodes: ['filling_site.dangerous_goods_inactive'] }, status: 422, code: 'filling_site.dangerous_goods_inactive' },
              'prueba',
            ),
          ),
      });
    const { user } = await openSites('PISCOS-DEL-SUR', 'ICA', { decorateGateway: decorate });
    await user.click(within(await rowOf('Bodega de despacho')).getByRole('button', { name: 'Más acciones del lugar BODEGA-DESPACHO' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar el lugar BODEGA-DESPACHO' });
    await within(dialog).findByRole('button', { name: /^IMO admitidos/ });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const field = await within(dialog).findByRole('button', { name: /^IMO admitidos/ });
    await waitFor(() => expect(field).toHaveAccessibleDescription(/Uno de los IMO elegidos se desactivó mientras completabas el formulario/));
  });
});

describe('El código del lugar y de la zona abre su hoja (patrón de la suite)', () => {
  it('quien mantiene abre la hoja de edición del lugar y de la zona; al cerrar, el foco vuelve al código', async () => {
    const { user } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA');
    const code = within(await rowOf('Packing 1')).getByRole('button', { name: 'PACKING-1' });
    expect(code).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(code);
    const site = await screen.findByRole('dialog', { name: 'Editar el lugar PACKING-1' });
    await user.click(within(site).getByRole('button', { name: 'Cancelar' }));
    await waitFor(async () => expect(within(await rowOf('Packing 1')).getByRole('button', { name: 'PACKING-1' })).toHaveFocus());

    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: /zonas del lugar PACKING-1/ }));
    await user.click(within(await rowOf('Andén A')).getByRole('button', { name: 'A' }));
    expect(await screen.findByRole('dialog', { name: 'Editar la zona A' })).toBeInTheDocument();
  });

  it('quien solo consulta abre la hoja de detalles del lugar y de la zona, sin campos editables', async () => {
    const { user } = await openSites('AGROEXPORT-NORTE', 'PLANTA-PIURA', { role: 'CONSULTOR' });
    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: 'PACKING-1' }));
    const site = await screen.findByRole('dialog', { name: 'Lugar de llenado PACKING-1' });
    expect(within(site).getByText('L-S 06:00-18:00')).toBeInTheDocument();
    expect(within(site).getByText('-5.1783, -80.6549 · geocerca de 300 m')).toBeInTheDocument();
    expect(within(site).getByText('La del establecimiento')).toBeInTheDocument();
    expect(within(site).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(site).getByRole('button', { name: 'Cerrar' }));
    await waitFor(async () => expect(within(await rowOf('Packing 1')).getByRole('button', { name: 'PACKING-1' })).toHaveFocus());

    await user.click(within(await rowOf('Packing 1')).getByRole('button', { name: /zonas del lugar PACKING-1/ }));
    await user.click(within(await rowOf('Andén C')).getByRole('button', { name: 'C' }));
    const zone = await screen.findByRole('dialog', { name: 'Zona de llenado C' });
    expect(within(zone).getByText('Andén C')).toBeInTheDocument();
    expect(within(zone).getByText('Inactivo')).toBeInTheDocument();
    expect(within(zone).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('compact: el código de la tarjeta abre la hoja de detalles a quien consulta', async () => {
    const { user } = await openPartySection('AGROEXPORT-NORTE', { role: 'CONSULTOR', section: 'establecimientos', width: WIDTHS.compact });
    await user.click(await screen.findByRole('button', { name: 'Lugares de llenado de PLANTA-PIURA' }));
    const list = await screen.findByRole('list', { name: 'Lugares de llenado de PLANTA-PIURA' });
    await user.click(await within(list).findByRole('button', { name: 'PACKING-1' }));
    const details = await screen.findByRole('dialog', { name: 'Lugar de llenado PACKING-1' });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });
});
