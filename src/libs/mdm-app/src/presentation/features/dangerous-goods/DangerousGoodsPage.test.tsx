import { MdmMockStore, MockMdmGateway } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Mantener es de `logistics.maintain` (analista y responsable); validar lo sembrado, del responsable de MDM. */
const OWNER = 'RESPONSABLE_MDM';
const ANALYST = 'ANALISTA_DATOS_MAESTROS';

async function open(path: string, count: RegExp, options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path, ...options });
  await screen.findByRole('heading', { level: 1, name: 'Clases IMO' });
  await screen.findByText(count);
  return rendered;
}

const openClasses = (options: MdmRenderOptions = {}) => open('/mdm/dangerous-goods/classes', /^\d+ categorías?$/, options);
const openDivisions = (options: MdmRenderOptions = {}, query = '') => open(`/mdm/dangerous-goods/divisions${query}`, /^\d+ IMO$/, options);

function rowOf(code: string, name: RegExp): HTMLElement {
  const row = within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

const classRow = (code: string) => rowOf(code, /^Categorías IMO,/);
const divisionRow = (code: string) => rowOf(code, /^IMO,/);

type User = Awaited<ReturnType<typeof openClasses>>['user'];

async function openRowAction(user: User, label: string, action: string) {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

/** Un libro de Excel real: la plantilla que genera el simulador con lo que tiene el almacén. */
async function templateOf(store: MdmMockStore, name = 'clases-imo.xlsx'): Promise<File> {
  const blob = await new MockMdmGateway({ store }).downloadDangerousGoodsTemplate();
  return new File([blob], name, { type: blob.type });
}

describe('«Clases IMO»: pestañas, cabecera e indicadores', () => {
  it('/mdm/dangerous-goods lleva a «Categorías»; los indicadores cuentan la historia sembrada', async () => {
    await open('/mdm/dangerous-goods', /^\d+ categorías$/);
    expect(screen.getByRole('tab', { name: 'Categorías' })).toHaveAttribute('aria-selected', 'true');
    const indicators = within(screen.getByRole('region', { name: 'Estado del catálogo' }));
    const value = (label: string) => indicators.getByText(label).nextElementSibling?.textContent ?? '';
    expect(value('Completos')).toContain('7 categorías · 9 IMO');
    expect(value('Pendientes de validar')).toContain('1 categoría · 8 IMO');
    expect(value('Observados')).toContain('0 categorías · 1 IMO');
  });

  it('categorías: código, nombre, IMO activos de su total y estado; sin «Nueva»; las desactivadas se ven por omisión (D-1062)', async () => {
    const { user } = await openClasses({ role: OWNER });
    expect(within(screen.getByRole('table', { name: /^Categorías IMO,/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'IMO activos', 'Estado', 'Acciones']);
    expect(screen.queryByRole('button', { name: 'Nueva categoría' })).not.toBeInTheDocument();
    expect(within(classRow('2')).getByRole('link', { name: /^2\/3/ })).toHaveAttribute('href', '/mdm/dangerous-goods/divisions?class=2');
    expect(within(classRow('2')).getByText('Activa')).toBeInTheDocument();
    expect(within(classRow('1')).getByText('Pendiente de validar')).toBeInTheDocument();
    expect(screen.getByText('9 categorías')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Mostrar inactivas' })).toHaveAttribute('aria-checked', 'true');
    expect(within(classRow('7')).getByText('Inactiva')).toBeInTheDocument();
    expect(within(classRow('7')).getByText('Motivo: Organización no opera material radiactivo')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivas' }));
    expect(screen.getByText('8 categorías')).toBeInTheDocument();
  });

  it('IMO: el chip de categoría filtra y va en la dirección; 4.3 activo y vencido sale como observado', async () => {
    const { user } = await openDivisions({}, '?class=4');
    expect(screen.getByText('3 IMO')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: /^IMO,/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Categoría', 'Descripción', 'Estado', 'Acciones']);
    expect(within(divisionRow('4.3')).getByText('Observado: venció el 31/10/2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Categoría: 4/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Todas' }));
    expect(await screen.findByText('20 IMO')).toBeInTheDocument();
  });

  it('un ?class= que no es un dígito de 1 a 9 se ignora (frontera validada)', async () => {
    await openDivisions({}, '?class=<script>');
    expect(screen.getByText('20 IMO')).toBeInTheDocument();
  });

  it('si falla la carga de una pestaña, el error y «Reintentar» quedan en ella', async () => {
    renderMdm({ path: '/mdm/dangerous-goods/divisions', decorateGateway: (base) => overrideGateway(base, { listDangerousGoodsDivisions: () => Promise.reject(new Error('caída')) }) });
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('mantenimiento de categorías (DG-03 a DG-05)', () => {
  it('editar: el código y «con divisiones» se leen como texto; la descripción se guarda', async () => {
    const { user } = await openClasses({ role: ANALYST });
    await openRowAction(user, 'Más acciones de la categoría Sustancias corrosivas', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar la categoría Sustancias corrosivas' });
    expect(within(dialog).getByText('Categoría: 8. El código es oficial y no cambia.')).toBeInTheDocument();
    expect(within(dialog).getByText('Sin divisiones: su único IMO es la propia categoría.')).toBeInTheDocument();
    const description = within(dialog).getByRole('textbox', { name: 'Descripción (opcional)' });
    await user.clear(description);
    await user.type(description, 'Corrosivos para la piel y los metales.');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
  });

  it('desactivar con IMO activos avisa y el 409 se explica con enlace a sus IMO; sin ellos, pide el motivo', async () => {
    const store = new MdmMockStore();
    // La categoría 8 se queda sin IMO activos; la 2 conserva dos.
    Object.assign(store.dangerousGoodsDivisions.get('8') ?? {}, { status: 'Inactive' });
    const { user } = await openClasses({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones de la categoría Gases', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Gases?' });
    expect(within(dialog).getByText('Tiene 2 IMO activos: no se puede desactivar hasta desactivarlos.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await within(dialog).findByText('No se desactivó: la categoría tiene IMO activos.')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Ver sus IMO/ })).toHaveAttribute('href', '/mdm/dangerous-goods/divisions?class=2');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await openRowAction(user, 'Más acciones de la categoría Sustancias corrosivas', 'Desactivar');
    const motive = await screen.findByRole('dialog', { name: '¿Desactivar Sustancias corrosivas?' });
    await user.type(within(motive).getByRole('textbox', { name: 'Motivo (opcional)' }), 'Sin corrosivos');
    await user.click(within(motive).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Sustancias corrosivas: categoría desactivada.')).toBeInTheDocument();
    expect(store.dangerousGoodsClasses.get('8')).toMatchObject({ status: 'Inactive', deactivationReason: 'Sin corrosivos' });
  });

  it('validar lo sembrado es del responsable: la analista no ve «Activar» en un pendiente', async () => {
    const { user } = await openClasses({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Más acciones de la categoría Explosivos' }));
    expect(screen.queryByRole('menuitem', { name: 'Activar' })).not.toBeInTheDocument();
  });
});

describe('mantenimiento de IMO (DD-02 a DD-06)', () => {
  it('«Nuevo IMO»: elegir la categoría propone el código con su forma; el 409 del código usado va en su campo', async () => {
    const store = new MdmMockStore();
    store.dangerousGoodsDivisions.delete('2.3');
    const { user } = await openDivisions({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Nuevo IMO' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo IMO' });
    const category = within(dialog).getByRole('combobox', { name: /^Categoría/ });
    const code = within(dialog).getByRole('textbox', { name: /^Código/ });
    await user.selectOptions(category, '3');
    expect(code).toHaveValue('3');
    await user.selectOptions(category, '2');
    expect(code).toHaveValue('2.');
    await user.type(code, '1');
    await user.type(within(dialog).getByRole('textbox', { name: /^Nombre/ }), 'Gases tóxicos');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription(/Este código ya identifica a Gases inflamables/));
    await user.clear(code);
    await user.type(code, '2.3');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/IMO 2.3 creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(divisionRow('2.3')).getByText('Inactivo')).toBeInTheDocument());
  });

  it('el código que no casa con la categoría se explica antes de enviar', async () => {
    const { user } = await openDivisions({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nuevo IMO' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo IMO' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /^Categoría/ }), '3');
    const code = within(dialog).getByRole('textbox', { name: /^Código/ });
    await user.clear(code);
    await user.type(code, '3.1');
    await user.tab();
    expect(code).toHaveAccessibleDescription('La categoría 3 no tiene divisiones: el IMO es 3.');
  });

  it('activar un IMO con su categoría inactiva: el 409 lo dice con el nombre de la categoría', async () => {
    const { user } = await openDivisions({ role: OWNER }, '?class=1');
    await openRowAction(user, 'Más acciones del IMO Explosivos con peligro de explosión en masa', 'Activar');
    const dialog = await screen.findByRole('dialog', { name: '¿Activar 1.1?' });
    await user.click(within(dialog).getByRole('button', { name: 'Activar' }));
    expect(await within(dialog).findByText('No se activó: su categoría, 1 · Explosivos, está inactiva.')).toBeInTheDocument();
  });

  it('la consulta no ve «Nuevo IMO», ni menús, ni importar', async () => {
    await openDivisions({ role: 'CONSULTOR' });
    expect(screen.queryByRole('button', { name: 'Nuevo IMO' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Importar Excel' })).not.toBeInTheDocument();
  });

  it('el código de la fila abre su hoja: editar para quien mantiene, detalles de solo lectura para quien consulta', async () => {
    const analyst = await openClasses({ role: ANALYST });
    await analyst.user.click(within(classRow('8')).getByRole('button', { name: '8' }));
    expect(await screen.findByRole('dialog', { name: 'Editar la categoría Sustancias corrosivas' })).toBeInTheDocument();
    analyst.unmount();

    const consult = await openClasses({ role: 'CONSULTOR' });
    await consult.user.click(within(classRow('8')).getByRole('button', { name: '8' }));
    const details = await screen.findByRole('dialog', { name: 'Categoría Sustancias corrosivas' });
    // Lo que el formulario edita y la fila no muestra también está: la descripción y la vigencia.
    for (const label of ['Código', 'Nombre', 'IMO activos', 'Descripción', 'Vigencia', 'Estado']) expect(within(details).getByText(label, { selector: 'dt' })).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consult.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(classRow('8')).getByRole('button', { name: '8' })).toHaveFocus());
  });

  it('compact: tarjetas en vez de tabla', async () => {
    await openDivisions({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: /^IMO,/ })).toBeInTheDocument();
  });
});

describe('importación en Excel (DI-01 a DI-03)', () => {
  it('«Descargar plantilla» entrega el .xlsx', async () => {
    const createObjectURL = vi.fn(() => 'blob:plantilla');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { user } = await openClasses({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Descargar plantilla' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  });

  it('previsualiza con contadores y filas, y confirma con su huella; lo nuevo queda sin activar', async () => {
    const store = new MdmMockStore();
    const file = await templateOf(store);
    // Tras descargar la plantilla, la categoría 3 cambia de nombre en MDM: el libro la trae con el nombre anterior.
    Object.assign(store.dangerousGoodsClasses.get('3') ?? {}, { name: 'Líquidos inflamables (antes)' });
    store.dangerousGoodsDivisions.delete('6.2');
    const { user } = await openClasses({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Importar Excel' }));
    const sheet = await screen.findByRole('dialog', { name: 'Importar clases IMO' });
    expect(within(sheet).getByText(/Excel convierte «1.1» en una fecha/)).toBeInTheDocument();
    await user.upload(within(sheet).getByLabelText(/^Archivo/), file);
    await user.click(within(sheet).getByRole('button', { name: 'Previsualizar' }));
    const summary = within(await within(sheet).findByRole('region', { name: 'Resultado de la previsualización' }));
    const value = (label: string) => summary.getByText(label).nextElementSibling?.textContent;
    expect([value('Procesadas'), value('Nuevas'), value('Con cambios'), value('Sin cambio'), value('Rechazadas')]).toEqual(['29', '1', '1', '27', '0']);
    expect(within(within(sheet).getByRole('table', { name: /^Filas con cambios o rechazadas/ })).getByText('Cambia el nombre.')).toBeInTheDocument();
    // El resumen puede pintarse antes de que la acción termine (el botón aún dice «Analizando el archivo…»): se espera al botón.
    await user.click(await within(sheet).findByRole('button', { name: 'Confirmar importación' }));
    expect(await screen.findByText('Importación aplicada: 1 nueva y 1 con cambios. Lo nuevo queda sin activar.')).toBeInTheDocument();
    expect(store.dangerousGoodsDivisions.get('6.2')).toMatchObject({ status: 'Inactive', seeded: false });
    expect(store.dangerousGoodsClasses.get('3')?.name).toBe('Líquidos inflamables');
  });

  it('D-1070 con una fila rechazada no importa nada: muestra el error con el informe y nunca «Importación aplicada»', async () => {
    const store = new MdmMockStore();
    const file = await templateOf(store);
    // Tras descargar la plantilla, la categoría 3 pasa a tener divisiones en MDM: su fila del libro se rechaza; la 6.2 sería nueva.
    Object.assign(store.dangerousGoodsClasses.get('3') ?? {}, { hasDivisions: true });
    store.dangerousGoodsDivisions.delete('6.2');
    const { user } = await openClasses({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Importar Excel' }));
    const sheet = await screen.findByRole('dialog', { name: 'Importar clases IMO' });
    await user.upload(within(sheet).getByLabelText(/^Archivo/), file);
    await user.click(within(sheet).getByRole('button', { name: 'Previsualizar' }));
    await user.click(await within(sheet).findByRole('button', { name: 'Confirmar importación' }));
    expect(await within(sheet).findByText(/El libro tiene filas con errores: no se importó ninguna/)).toBeInTheDocument();
    expect(screen.queryByText(/Importación aplicada/)).not.toBeInTheDocument();
    expect(store.dangerousGoodsDivisions.has('6.2')).toBe(false);
  });

  it('si el catálogo cambió desde la previsualización, avisa y deja previsualizar de nuevo el mismo archivo', async () => {
    const store = new MdmMockStore();
    const file = await templateOf(store);
    Object.assign(store.dangerousGoodsClasses.get('3') ?? {}, { name: 'Otro' });
    const { user } = await openClasses({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Importar Excel' }));
    const sheet = await screen.findByRole('dialog', { name: 'Importar clases IMO' });
    await user.upload(within(sheet).getByLabelText(/^Archivo/), file);
    await user.click(within(sheet).getByRole('button', { name: 'Previsualizar' }));
    await within(sheet).findByRole('button', { name: 'Confirmar importación' });
    store.dangerousGoodsCatalogVersion += 1;
    await user.click(within(sheet).getByRole('button', { name: 'Confirmar importación' }));
    expect(await within(sheet).findByText(/El catálogo o el archivo cambiaron desde la previsualización/)).toBeInTheDocument();
    await user.click(await within(sheet).findByRole('button', { name: 'Previsualizar de nuevo' }));
    expect(await within(sheet).findByRole('button', { name: 'Confirmar importación' })).toBeInTheDocument();
  });

  it('un archivo que no es la plantilla: el 422 va en «Archivo» con el motivo del servidor', async () => {
    const { user } = await openClasses({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Importar Excel' }));
    const sheet = await screen.findByRole('dialog', { name: 'Importar clases IMO' });
    const input = within(sheet).getByLabelText(/^Archivo/);
    await user.upload(input, new File(['kind;code'], 'clases.xlsx'));
    await user.click(within(sheet).getByRole('button', { name: 'Previsualizar' }));
    await waitFor(() => expect(input).toHaveAccessibleDescription('El archivo no es un libro de Excel (.xlsx).'));
  });
});

describe('D-1062: «Activo» en las clases IMO', () => {
  it('apagar «Activo» en una categoría con IMO activos no guarda nada y lo explica con el diálogo abierto', async () => {
    const store = new MdmMockStore();
    const { user } = await openClasses({ role: OWNER, store });
    await user.click(within(classRow('2')).getByRole('button', { name: '2' }));
    const dialog = await screen.findByRole('dialog', { name: /^Editar la categoría/ });
    const toggle = within(dialog).getByRole('switch', { name: 'Activo' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('No puedes desactivarla: tiene IMO activos. Desactívalos antes.')).toBeInTheDocument();
    expect(store.dangerousGoodsClasses.get('2')?.status).toBe('Active');
  });

  it('encender «Activo» en un IMO de una categoría inactiva no guarda nada y pide activar antes la categoría', async () => {
    const store = new MdmMockStore();
    const { user } = await openDivisions({ role: OWNER, store });
    await user.click(within(divisionRow('1.1')).getByRole('button', { name: '1.1' }));
    const dialog = await screen.findByRole('dialog', { name: /^Editar el IMO/ });
    await user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('Activa antes su categoría 1: un IMO solo se activa con su categoría activa.')).toBeInTheDocument();
    expect(store.dangerousGoodsDivisions.get('1.1')?.status).toBe('Inactive');
  });
});
