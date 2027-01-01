import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { forbiddenError } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/** Escribir los catálogos exige `service.catalog_admin` (D-996): la responsable de MDM y la analista; el consultor solo lee. */
const OWNER = 'RESPONSABLE_MDM';
const ANALYST = 'ANALISTA_DATOS_MAESTROS';
const CONSULTANT = 'CONSULTOR';

async function openCategories(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ ...options, path: '/mdm/service-categories' });
  await screen.findByRole('heading', { level: 1, name: 'Categorías de servicio' });
  await screen.findByText(/^\d+ categorías?$/);
  return rendered;
}

async function openUnits(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ ...options, path: '/mdm/units-of-measure' });
  await screen.findByRole('heading', { level: 1, name: 'Unidades de medida' });
  await screen.findByText(/^\d+ unidad(es)?$/);
  return rendered;
}

function rowOf(tableName: RegExp, code: string): HTMLElement {
  const row = within(screen.getByRole('table', { name: tableName }))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

const categoryRow = (code: string) => rowOf(/^Categorías de servicio/, code);
const unitRow = (code: string) => rowOf(/^Unidades de medida/, code);

type User = Awaited<ReturnType<typeof openCategories>>['user'];

async function openRowAction(user: User, label: string, action: string) {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('P-SRV-04 Categorías de servicio: consulta', () => {
  it('carga al abrir con código, nombre, estado y (para la analista, D-996) acciones; las desactivadas solo con «Mostrar inactivos»', async () => {
    const { user } = await openCategories();
    expect(within(screen.getByRole('table', { name: /^Categorías de servicio/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Estado', 'Acciones']);
    expect(within(categoryRow('CUSTOMS')).getByText('Aduanas')).toBeInTheDocument();
    expect(within(categoryRow('CUSTOMS')).getByText('Activa')).toBeInTheDocument();
    expect(screen.queryByText('INSURANCE', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText('7 categorías')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(categoryRow('INSURANCE')).getByText('Inactiva')).toBeInTheDocument();
    expect(screen.getByText('8 categorías')).toBeInTheDocument();
  });

  it('el consultor consulta: «Nueva categoría» se ve bloqueada con su motivo y no hay menús (escribir es de quien administra el catálogo)', async () => {
    await openCategories({ role: CONSULTANT });
    const create = screen.getByRole('button', { name: 'Nueva categoría' });
    expect(create).toHaveAttribute('aria-disabled', 'true');
    expect(create).toHaveAccessibleDescription(
      'Solo quien administra los catálogos de servicio (analista, responsable de MDM o responsable de servicios) crea, edita, activa o desactiva categorías. Puedes consultarlas.',
    );
    expect(screen.queryByRole('button', { name: /Más acciones de la categoría/ })).not.toBeInTheDocument();
  });

  it('la analista mantiene (D-996): «Nueva categoría» activa abre el alta y cada fila tiene su menú con «Editar»', async () => {
    const { user } = await openCategories({ role: ANALYST });
    const create = screen.getByRole('button', { name: 'Nueva categoría' });
    expect(create).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(create);
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await openRowAction(user, 'Más acciones de la categoría Aduanas', 'Editar');
    expect(await screen.findByRole('dialog', { name: 'Editar la categoría Aduanas' })).toBeInTheDocument();
  });

  it('el responsable de servicios (`service.catalog_admin` en su plantilla de UMS) mantiene las categorías', async () => {
    const { user } = await openCategories({ role: 'RESPONSABLE_SERVICIOS' });
    const create = screen.getByRole('button', { name: 'Nueva categoría' });
    expect(create).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(create);
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'inspection');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Inspección');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Categoría INSPECTION creada/)).toBeInTheDocument();
  });

  it('la ayuda del código en el alta pone un ejemplo de categoría: CUSTOMS', async () => {
    const { user } = await openCategories({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveAccessibleDescription(
      'Mayúsculas, números y guiones bajos, de 2 a 50, empezando por letra; por ejemplo CUSTOMS. No se puede cambiar después.',
    );
  });

  it('el destino está en el riel, en «Servicios»', async () => {
    await openCategories();
    expect(screen.getAllByRole('link', { name: 'Categorías de servicio' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Unidades de medida' }).length).toBeGreaterThan(0);
  });

  it('compact: tarjetas en vez de tabla', async () => {
    await openCategories({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Categorías de servicio' })).getAllByRole('listitem')).toHaveLength(7);
  });
});

describe('P-SRV-04 Categorías de servicio: mantenimiento', () => {
  it('alta: valida en local, rechaza un código ya usado aunque esté inactivo, nace «Inactiva» y ofrece «Activar ahora»', async () => {
    const { user } = await openCategories({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription(/Indica el código/));
    await user.type(code, 'insurance');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Seguros de carga');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription(/ya identifica a otra categoría/));
    await user.clear(code);
    await user.type(code, 'precintos');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Categoría PRECINTOS creada/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Mostrar inactivos' })).toBeChecked();
    await waitFor(() => expect(within(categoryRow('PRECINTOS')).getByText('Inactiva')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Activar ahora' }));
    const activate = await screen.findByRole('dialog', { name: '¿Activar PRECINTOS?' });
    expect(within(activate).getByText('Empezará a ofrecerse en el campo «Categoría» al dar de alta o editar servicios.')).toBeInTheDocument();
    await user.click(within(activate).getByRole('button', { name: 'Activar' }));
    expect(await screen.findByText('Categoría PRECINTOS activada.')).toBeInTheDocument();
    await waitFor(() => expect(within(categoryRow('PRECINTOS')).getByText('Activa')).toBeInTheDocument());
  });

  it('el código de la fila abre su hoja: editar para quien mantiene (la analista), detalles de solo lectura para el consultor', async () => {
    const analyst = await openCategories({ role: ANALYST });
    await analyst.user.click(screen.getByRole('button', { name: 'CUSTOMS' }));
    expect(await screen.findByRole('dialog', { name: 'Editar la categoría Aduanas' })).toBeInTheDocument();
    analyst.unmount();

    const consultant = await openCategories({ role: CONSULTANT });
    await consultant.user.click(screen.getByRole('button', { name: 'CUSTOMS' }));
    const details = await screen.findByRole('dialog', { name: 'Categoría Aduanas' });
    expect(within(details).getByText('Código')).toBeInTheDocument();
    expect(within(details).getByText('CUSTOMS')).toBeInTheDocument();
    expect(within(details).getByText('Activa')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('editar: el código no cambia y el nombre nuevo se ve en la lista', async () => {
    const { user } = await openCategories({ role: OWNER });
    await openRowAction(user, 'Más acciones de la categoría Aduanas', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar la categoría Aduanas' });
    expect(within(dialog).getByText('Código: CUSTOMS. No se puede cambiar.')).toBeInTheDocument();
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Aduanas y despacho');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    await waitFor(() => expect(within(categoryRow('CUSTOMS')).getByText('Aduanas y despacho')).toBeInTheDocument());
  });

  it('desactivar con confirmación dice que los servicios la conservan; la fila sale de la vista por defecto', async () => {
    const { user } = await openCategories({ role: OWNER });
    await openRowAction(user, 'Más acciones de la categoría Almacenaje', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Almacenaje?' });
    expect(within(dialog).getByText(/Los servicios que ya la tienen la conservan/)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Categoría Almacenaje desactivada.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('WAREHOUSING', { exact: true })).not.toBeInTheDocument());
  });

  it('412 con «Recargar y revisar»; 409 de otra persona y 403 se explican sin cerrar', async () => {
    const store = new MdmMockStore();
    const { user } = await openCategories({
      role: OWNER,
      store,
      decorateGateway: (base) => overrideGateway(base, { deactivateServiceCategory: () => Promise.reject(forbiddenError()) }),
    });
    const customs = store.serviceCategories.get('CUSTOMS');
    if (customs === undefined) throw new Error('Falta la semilla');
    store.serviceCategories.set('CUSTOMS', { ...customs, version: customs.version + 1 });
    await openRowAction(user, 'Más acciones de la categoría Aduanas', 'Editar');
    const edit = await screen.findByRole('dialog', { name: 'Editar la categoría Aduanas' });
    await user.type(within(edit).getByRole('textbox', { name: 'Nombre (obligatorio)' }), ' y despacho');
    await user.click(within(edit).getByRole('button', { name: 'Guardar' }));
    expect(await within(edit).findByRole('button', { name: 'Recargar y revisar' })).toBeInTheDocument();
    await user.click(within(edit).getByRole('button', { name: 'Recargar y revisar' }));
    await user.click(within(edit).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();

    await openRowAction(user, 'Más acciones de la categoría Transporte', 'Desactivar');
    const deactivate = await screen.findByRole('dialog', { name: '¿Desactivar Transporte?' });
    await user.click(within(deactivate).getByRole('button', { name: 'Desactivar' }));
    expect(await within(deactivate).findByRole('alert')).toHaveTextContent(/No tienes permiso/);
  });

  it('409 «ya estaba activa» si otra persona la activó antes', async () => {
    const store = new MdmMockStore();
    const { user } = await openCategories({ role: OWNER, store });
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    const insurance = store.serviceCategories.get('INSURANCE');
    if (insurance === undefined) throw new Error('Falta la semilla');
    await openRowAction(user, 'Más acciones de la categoría Seguros', 'Activar');
    const dialog = await screen.findByRole('dialog', { name: '¿Activar INSURANCE?' });
    store.serviceCategories.set('INSURANCE', { ...insurance, isActive: true });
    await user.click(within(dialog).getByRole('button', { name: 'Activar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/ya estaba activa/);
  });
});

describe('P-SRV-05 Unidades de medida', () => {
  it('muestra el código UN/ECE y los tributarios de cada país, con «Sin código» si falta', async () => {
    await openUnits();
    expect(within(screen.getByRole('table', { name: /^Unidades de medida/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Equivale a', 'UN/ECE', 'Tributario', 'Estado', 'Acciones']);
    expect(within(unitRow('SERVICE')).getByText('E48')).toBeInTheDocument();
    expect(within(unitRow('SERVICE')).getByText('PE ZZ')).toBeInTheDocument();
    expect(within(unitRow('CONTAINER')).getAllByText('Sin código')).toHaveLength(2);
    expect(within(unitRow('CONTAINER')).getByText('No se convierte')).toBeInTheDocument();
    // D-068: la unidad dice a cuánto equivale y de qué sistema es, sin suponer un país.
    expect(within(unitRow('POUND')).getByText(/^0[.,]45359237 kg · Imperial$/)).toBeInTheDocument();
    expect(within(unitRow('TONNE')).getByText(/kg · Métrico$/)).toBeInTheDocument();
  });

  it('alta con códigos: rechaza en local un código UN/ECE mal formado y crea la unidad inactiva', async () => {
    const { user } = await openUnits({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Nueva unidad' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva unidad de medida' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'kilogramo');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Kilogramo');
    const unEce = within(dialog).getByRole('textbox', { name: 'Código UN/ECE Rec. 20 (opcional)' });
    await user.type(unEce, 'k-g');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(unEce).toHaveAccessibleDescription(/2 o 3 letras sin tilde o números/));
    await user.clear(unEce);
    await user.type(unEce, 'kgm');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Unidad KILOGRAMO creada/)).toBeInTheDocument();
    await waitFor(() => expect(within(unitRow('KILOGRAMO')).getByText('KGM')).toBeInTheDocument());
    expect(within(unitRow('KILOGRAMO')).getByText('Inactiva')).toBeInTheDocument();
  });

  it('la unidad lleva un código tributario por país: la fila nueva nace con el del tenant y no se repite (G-730)', async () => {
    const { user } = await openUnits({ role: OWNER, tenantRegion: { countryCode: 'CL' } });
    await user.click(within(unitRow('SERVICE')).getByRole('button', { name: 'SERVICE' }));
    const dialog = await screen.findByRole('dialog', { name: /Servicio/ });
    expect(within(dialog).getByRole('textbox', { name: 'Código tributario 1 (obligatorio)' })).toHaveValue('ZZ');
    await user.click(within(dialog).getByRole('button', { name: 'Añadir país' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const code = within(dialog).getByRole('textbox', { name: 'Código tributario 2 (obligatorio)' });
    await waitFor(() => expect(code).toHaveAccessibleDescription(/Indica el código tributario/));
    await user.type(code, 'uf');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(within(unitRow('SERVICE')).getByText('CL UF, PE ZZ')).toBeInTheDocument());
  });

  it('la equivalencia se escribe en la unidad de la magnitud y se corrige; lo que se cuenta no la lleva (D-109)', async () => {
    const { user } = await openUnits({ role: OWNER });
    await user.click(within(unitRow('POUND')).getByRole('button', { name: 'POUND' }));
    const dialog = await screen.findByRole('dialog', { name: /Libra/ });
    const dimension = within(dialog).getByRole('combobox', { name: /^Magnitud/ });
    expect(dimension).toHaveValue('mass');
    await user.selectOptions(dimension, 'count');
    expect(within(dialog).queryByRole('textbox', { name: /^Equivale a/ })).not.toBeInTheDocument();
    await user.selectOptions(dimension, 'mass');
    const factor = within(dialog).getByRole('textbox', { name: 'Equivale a, en kg (opcional)' });
    expect(factor).toHaveValue('');
    await user.type(factor, '0,5');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(factor).toHaveAccessibleDescription(/mayor que cero, con punto para los decimales/));
    await user.clear(factor);
    await user.type(factor, '0.5');
    expect(factor).toHaveAccessibleDescription(/^Se mostrará como 0[.,]5 kg\.$/);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(within(unitRow('POUND')).getByText(/^0[.,]5 kg · Imperial$/)).toBeInTheDocument());
  });

  it('la analista crea unidades (D-996); el consultor ve «Nueva unidad» bloqueada con su motivo y abre los detalles', async () => {
    const analyst = await openUnits({ role: ANALYST });
    const create = screen.getByRole('button', { name: 'Nueva unidad' });
    expect(create).not.toHaveAttribute('aria-disabled', 'true');
    await analyst.user.click(create);
    const dialog = await screen.findByRole('dialog', { name: 'Nueva unidad de medida' });
    await analyst.user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'caja');
    await analyst.user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Caja');
    await analyst.user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Unidad CAJA creada/)).toBeInTheDocument();
    analyst.unmount();

    const consultant = await openUnits({ role: CONSULTANT });
    const blocked = screen.getByRole('button', { name: 'Nueva unidad' });
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    expect(blocked).toHaveAccessibleDescription(
      'Solo quien administra los catálogos de servicio (analista, responsable de MDM o responsable de servicios) crea, edita, activa o desactiva unidades de medida. Puedes consultarlas.',
    );
    expect(screen.queryByRole('button', { name: /Más acciones de la unidad/ })).not.toBeInTheDocument();
    await consultant.user.click(screen.getByRole('button', { name: 'CONTAINER' }));
    const details = await screen.findByRole('dialog', { name: /^Unidad / });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('la ayuda del código en el alta pone un ejemplo de unidad (CONTAINER), no una categoría', async () => {
    const { user } = await openUnits({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Nueva unidad' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva unidad de medida' });
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    expect(code).toHaveAccessibleDescription(
      'Mayúsculas, números y guiones bajos, de 2 a 50, empezando por letra; por ejemplo CONTAINER. No se puede cambiar después.',
    );
    expect(code).not.toHaveAccessibleDescription(/CUSTOMS/);
  });

  it('el responsable de servicios crea unidades (`service.catalog_admin`)', async () => {
    const { user } = await openUnits({ role: 'RESPONSABLE_SERVICIOS' });
    await user.click(screen.getByRole('button', { name: 'Nueva unidad' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva unidad de medida' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'caja');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Caja');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Unidad CAJA creada/)).toBeInTheDocument();
  });

  it('activar una unidad desactivada la vuelve a ofrecer', async () => {
    const { user } = await openUnits({ role: OWNER });
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    await openRowAction(user, 'Más acciones de la unidad Paleta', 'Activar');
    const dialog = await screen.findByRole('dialog', { name: '¿Activar PALLET?' });
    expect(within(dialog).getByText('Empezará a ofrecerse en el campo «Unidad de medida» al dar de alta o editar servicios.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Activar' }));
    expect(await screen.findByText('Unidad PALLET activada.')).toBeInTheDocument();
    await waitFor(() => expect(within(unitRow('PALLET')).getByText('Activa')).toBeInTheDocument());
  });
});
