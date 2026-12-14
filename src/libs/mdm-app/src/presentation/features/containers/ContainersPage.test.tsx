import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

/** Mantener es de `logistics.maintain` (analista y responsable); validar lo sembrado, del responsable de MDM. */
const OWNER = 'RESPONSABLE_MDM';
const ANALYST = 'ANALISTA_DATOS_MAESTROS';
const ACTIVATED = '2026-11-02T15:00:00.000+00:00';

async function open(path: string, count: RegExp, options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path, ...options });
  await screen.findByRole('heading', { level: 1, name: 'Contenedores' });
  await screen.findByText(count);
  return rendered;
}

const openTypes = (options: MdmRenderOptions = {}) => open('/mdm/contenedores/tipos', /^\d+ tipos? de contenedor$/, options);
const openSizes = (options: MdmRenderOptions = {}) => open('/mdm/contenedores/tamanos', /^\d+ tamaños? de contenedor$/, options);
const openTechnologies = (options: MdmRenderOptions = {}) => open('/mdm/contenedores/tecnologias', /^\d+ tecnologías? de contenedor$/, options);

function rowOf(code: string, name: RegExp): HTMLElement {
  const row = within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

const typeRow = (code: string) => rowOf(code, /^Tipos de contenedor,/);
const sizeRow = (code: string) => rowOf(code, /^Tamaños de contenedor,/);
const technologyRow = (code: string) => rowOf(code, /^Tecnologías de contenedor,/);

/** Pone en uso (o deja desactivado) un elemento directamente en el almacén, como si ya se hubiese validado. */
function activatedInStore(record: { status: string; firstActivatedAt: string | null; firstActivatedBy: string | null } | undefined, status: 'Active' | 'Inactive' = 'Active'): void {
  if (record === undefined) throw new Error('Falta la semilla');
  Object.assign(record, { status, firstActivatedAt: ACTIVATED, firstActivatedBy: 'carmen.rios' });
}

type User = Awaited<ReturnType<typeof openTypes>>['user'];

async function openRowAction(user: User, label: string, action: string) {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('P-CEX-03 Contenedores: pestañas en la dirección (US-CEX-006)', () => {
  it('/mdm/contenedores lleva a «Tipos»; una pestaña desconocida, también', async () => {
    const first = await open('/mdm/contenedores', /^\d+ tipos de contenedor$/);
    expect(screen.getByRole('tab', { name: 'Tipos' })).toHaveAttribute('aria-selected', 'true');
    first.unmount();
    await open('/mdm/contenedores/otra', /^\d+ tipos de contenedor$/);
    expect(screen.getByRole('tab', { name: 'Tipos' })).toHaveAttribute('aria-selected', 'true');
  });

  it('abrir /mdm/contenedores/tecnologias deja activa «Tecnologías», con su ayuda', async () => {
    await openTechnologies();
    expect(screen.getByRole('tab', { name: 'Tecnologías' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('SIL la exige en los tipos refrigerados.')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: /^Tecnologías de contenedor,/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Estado', 'Acciones']);
    expect(within(technologyRow('CA')).getByText('Atmósfera controlada')).toBeInTheDocument();
  });

  it('cambiar de pestaña no roba el foco y cada pestaña conserva su filtro (SU-CEX-08)', async () => {
    const { user } = await openTypes();
    await user.type(screen.getByRole('combobox', { name: 'Buscar por código o nombre' }), 'high{Enter}');
    expect(screen.getByText('2 tipos de contenedor')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Tamaños' }));
    await screen.findByText('2 tamaños de contenedor');
    expect(screen.getByRole('tab', { name: 'Tamaños' })).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Buscar por código o nombre' })).toHaveValue('');
    await user.click(screen.getByRole('tab', { name: 'Tipos' }));
    expect(await screen.findByText('2 tipos de contenedor')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Buscar por código o nombre' })).toHaveValue('high');
  });

  it('si falla la carga de una pestaña, el error y «Reintentar» quedan en ella y las demás siguen usables', async () => {
    renderMdm({
      path: '/mdm/contenedores/tamanos',
      decorateGateway: (base) => overrideGateway(base, { listContainerSizes: () => Promise.reject(new Error('caída')) }),
    });
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    screen.getByRole('tab', { name: 'Tipos' }).click();
    expect(await screen.findByText('4 tipos de contenedor')).toBeInTheDocument();
  });
});

describe('P-CEX-03 «Tipos» (US-CEX-006 a 008)', () => {
  it('lista código, nombre, «Refrigerado» con icono y texto y estado; lo sembrado está pendiente de validar', async () => {
    await openTypes();
    expect(within(screen.getByRole('table', { name: /^Tipos de contenedor,/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Refrigerado', 'Estado', 'Acciones']);
    const rf = typeRow('RF');
    const reefer = within(rf).getByText('Refrigerado', { selector: 'span' });
    expect(reefer.querySelector('svg')).not.toBeNull();
    expect(within(typeRow('DV')).getByText('No')).toBeInTheDocument();
    expect(within(rf).getByText('Sin activar')).toBeInTheDocument();
    expect(within(rf).getByText('Pendiente de validar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pendientes de validar (4)' })).toBeInTheDocument();
  });

  it('alta: «Refrigerado» apagado por defecto, su ayuda al encenderlo y el código usado se nombra; nace «Sin activar»', async () => {
    const { user } = await openTypes({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de contenedor' });
    const reefer = within(dialog).getByRole('switch', { name: 'Refrigerado' });
    expect(reefer).toHaveAttribute('aria-checked', 'false');
    await user.click(reefer);
    expect(reefer).toHaveAccessibleDescription(/En los sistemas que lo usan, un contenedor refrigerado exige tecnología y sigue el cut-off refrigerado\./);
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    await user.type(code, 'rf');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Refrigerado 2');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription('Este código ya identifica a Refrigerado. Un código no se reutiliza, aunque esté inactivo.'));
    await user.clear(code);
    await user.type(code, 'rx');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tipo de contenedor RX creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(typeRow('RX')).getByText('Sin activar')).toBeInTheDocument());
    expect(within(typeRow('RX')).getByText('Refrigerado', { selector: 'span' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Activar ahora' }));
    const activate = await screen.findByRole('dialog', { name: '¿Activar RX?' });
    expect(within(activate).getByText('Desde ahora «Refrigerado» no se podrá cambiar.')).toBeInTheDocument();
    await user.click(within(activate).getByRole('button', { name: 'Activar' }));
    await waitFor(() => expect(within(typeRow('RX')).getByText('Activo')).toBeInTheDocument());
  });

  it('un tipo activado alguna vez muestra «Refrigerado» como texto con su motivo; uno nunca activado lo deja cambiar', async () => {
    const store = new MdmMockStore();
    activatedInStore(store.containerTypes.get('RF'));
    const { user } = await openTypes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del tipo de contenedor Refrigerado', 'Editar');
    const locked = await screen.findByRole('dialog', { name: 'Editar el tipo de contenedor Refrigerado' });
    expect(within(locked).getByText('Código: RF. El código no se puede cambiar.')).toBeInTheDocument();
    expect(within(locked).getByText('Refrigerado: Sí.')).toBeInTheDocument();
    expect(within(locked).getByText(/^Fijo desde la primera activación/)).toBeInTheDocument();
    expect(within(locked).queryByRole('switch', { name: 'Refrigerado' })).not.toBeInTheDocument();
    await user.click(within(locked).getByRole('button', { name: 'Cancelar' }));

    await openRowAction(user, 'Más acciones del tipo de contenedor Seco estándar', 'Editar');
    const open = await screen.findByRole('dialog', { name: 'Editar el tipo de contenedor Seco estándar' });
    await user.click(within(open).getByRole('switch', { name: 'Refrigerado' }));
    await user.click(within(open).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    await waitFor(() => expect(within(typeRow('DV')).getByText('Refrigerado', { selector: 'span' })).toBeInTheDocument());
    expect(within(typeRow('DV')).getByText('Pendiente de validar')).toBeInTheDocument();
  });

  it('si otra persona activó el tipo mientras editaba, el 409 de la marca fija va en «Refrigerado» sin cerrar', async () => {
    const store = new MdmMockStore();
    const { user } = await openTypes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del tipo de contenedor Seco estándar', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de contenedor Seco estándar' });
    await user.click(within(dialog).getByRole('switch', { name: 'Refrigerado' }));
    const dv = store.containerTypes.get('DV');
    if (dv === undefined) throw new Error('Falta la semilla');
    Object.assign(dv, { firstActivatedAt: ACTIVATED, firstActivatedBy: 'carmen.rios' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    // En el campo y en el resumen de errores, con el formulario abierto y el borrador conservado. `findAllBy` se
    // resolvía con el primero (el del campo) antes de que se pintara el resumen: con carga, 2 de 12 fallaban.
    await waitFor(() => expect(within(dialog).getAllByText(/^Fijo desde la primera activación/)).toHaveLength(2));
    expect(within(dialog).getByRole('switch', { name: 'Refrigerado' })).toHaveAttribute('aria-checked', 'true');
  });

  it('desactivar el último refrigerado activo lo avisa sin impedirlo y ofrece «Deshacer»', async () => {
    const store = new MdmMockStore();
    activatedInStore(store.containerTypes.get('RF'));
    const { user } = await openTypes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del tipo de contenedor Refrigerado', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Refrigerado?' });
    expect(within(dialog).getByText('No quedará ningún tipo refrigerado activo.')).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Refrigerado desactivado.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(await screen.findByText('RF vuelve a ofrecerse en registros nuevos.')).toBeInTheDocument();
  });

  it('la consulta no ve «Nuevo» ni menús; la analista no valida lo sembrado', async () => {
    const consult = await openTypes({ role: 'CONSULTOR' });
    expect(screen.queryByRole('button', { name: 'Nuevo tipo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
    consult.unmount();
    const { user } = await openTypes({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Más acciones del tipo de contenedor Refrigerado' }));
    expect(screen.queryByRole('menuitem', { name: 'Activar' })).not.toBeInTheDocument();
  });

  it('compact: tarjetas en vez de tabla', async () => {
    await openTypes({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Tipos de contenedor, 4' })).getAllByRole('listitem')).toHaveLength(4);
  });

  it('el código de la fila abre su hoja: editar para quien mantiene, detalles de solo lectura para quien consulta', async () => {
    const analyst = await openTypes({ role: ANALYST });
    await analyst.user.click(within(typeRow('RF')).getByRole('button', { name: 'RF' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el tipo de contenedor Refrigerado' })).toBeInTheDocument();
    analyst.unmount();

    const consult = await openTypes({ role: 'CONSULTOR' });
    await consult.user.click(within(typeRow('RF')).getByRole('button', { name: 'RF' }));
    const details = await screen.findByRole('dialog', { name: 'Tipo de contenedor Refrigerado' });
    expect(within(details).getByText('Código')).toBeInTheDocument();
    expect(within(details).getByText('RF')).toBeInTheDocument();
    // «Refrigerado» es la columna propia del catálogo: la hoja la pinta con su etiqueta, como la fila.
    expect(within(details).getByText('Refrigerado', { selector: 'dt' })).toBeInTheDocument();
    expect(within(details).getByText('Estado')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consult.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(typeRow('RF')).getByRole('button', { name: 'RF' })).toHaveFocus());
  });

  it('compact: el código de la tarjeta abre la hoja de detalles a quien consulta', async () => {
    const { user } = await openTypes({ role: 'CONSULTOR', width: WIDTHS.compact });
    await user.click(screen.getByRole('button', { name: 'RF' }));
    expect(await screen.findByRole('dialog', { name: 'Tipo de contenedor Refrigerado' })).toBeInTheDocument();
  });
});

describe('P-CEX-03 «Tamaños» (US-CEX-006, 009 y 010)', () => {
  it('lista pies y TEU calculado, sin campo para escribir el TEU', async () => {
    await openSizes();
    expect(within(screen.getByRole('table', { name: /^Tamaños de contenedor,/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Pies', 'TEU', 'Estado', 'Acciones']);
    expect(within(sizeRow('20')).getByText('1 TEU')).toBeInTheDocument();
    expect(within(sizeRow('40')).getByText('2 TEU')).toBeInTheDocument();
  });

  it('alta: el TEU de solo lectura se actualiza y se anuncia al escribir los pies; fuera de 10 a 60 se marca al salir', async () => {
    const store = new MdmMockStore();
    activatedInStore(store.containerSizes.get('40'));
    const { user } = await openSizes({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Nuevo tamaño' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tamaño de contenedor' });
    const teu = within(dialog).getByRole('status', { name: 'TEU' });
    expect(teu).toHaveTextContent('Se calcula al escribir los pies.');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), '45');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), '45 pies');
    const feet = within(dialog).getByRole('textbox', { name: 'Pies (obligatorio)' });
    await user.type(feet, '70');
    await user.tab();
    expect(feet).toHaveAccessibleDescription(/Escribe los pies como número entero entre 10 y 60, por ejemplo 40\./);
    await user.clear(feet);
    await user.type(feet, '20');
    expect(teu).toHaveTextContent('1 TEU');
    await user.clear(feet);
    await user.type(feet, '40');
    expect(teu).toHaveTextContent('2 TEU');
    expect(within(dialog).getByText('Ya existe 40 con 40 pies.')).toBeInTheDocument();
    await user.clear(feet);
    await user.type(feet, '45');
    expect(teu).toHaveTextContent('2 TEU');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tamaño de contenedor 45 creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(sizeRow('45')).getByText('2 TEU')).toBeInTheDocument());
  });

  it('un tamaño activado alguna vez muestra los pies como texto; activar uno nunca activado avisa que quedarán fijos', async () => {
    const store = new MdmMockStore();
    activatedInStore(store.containerSizes.get('40'));
    const { user } = await openSizes({ role: OWNER, store });
    await openRowAction(user, 'Más acciones del tamaño de contenedor 40 pies', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tamaño de contenedor 40 pies' });
    expect(within(dialog).getByText('Pies: 40.')).toBeInTheDocument();
    expect(within(dialog).getByText('Fijos desde la primera activación.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: 'Pies (obligatorio)' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('status', { name: 'TEU' })).toHaveTextContent('2 TEU');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await openRowAction(user, 'Más acciones del tamaño de contenedor 20 pies', 'Activar');
    const activate = await screen.findByRole('dialog', { name: '¿Activar 20?' });
    expect(within(activate).getByText('Desde ahora los pies no se podrán cambiar.')).toBeInTheDocument();
  });
});

describe('P-CEX-03 «Tecnologías» (US-CEX-011 a 013)', () => {
  it('alta con código y nombre, sin otros campos; corregir deja el código como texto', async () => {
    const { user } = await openTechnologies({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nueva tecnología' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva tecnología de contenedor' });
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(2);
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'ca-plus');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Atmósfera controlada plus');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tecnología de contenedor CA-PLUS creada/)).toBeInTheDocument();
    await waitFor(() => expect(within(technologyRow('CA-PLUS')).getByText('Sin activar')).toBeInTheDocument());

    await openRowAction(user, 'Más acciones de la tecnología de contenedor Convencional', 'Editar');
    const edit = await screen.findByRole('dialog', { name: 'Editar la tecnología de contenedor Convencional' });
    expect(within(edit).getByText('Código: CONV. El código no se puede cambiar.')).toBeInTheDocument();
    const name = within(edit).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.click(within(edit).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(name).toHaveAccessibleDescription(/Indica el nombre\./));
  });

  it('desactivar dice que los refrigerados nuevos ya no podrán usarla; si otra persona la cambió, 412 con «Recargar y revisar»', async () => {
    const store = new MdmMockStore();
    activatedInStore(store.containerTechnologies.get('CA'));
    activatedInStore(store.containerTechnologies.get('MA'));
    const { user } = await openTechnologies({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones de la tecnología de contenedor Atmósfera controlada', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Atmósfera controlada?' });
    expect(within(dialog).getByText('Los contenedores refrigerados nuevos ya no podrán usarla.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(store.containerTechnologies.get('CA')?.status).toBe('Inactive'));

    const ma = store.containerTechnologies.get('MA');
    if (ma === undefined) throw new Error('Falta la semilla');
    ma.version += 1;
    await openRowAction(user, 'Más acciones de la tecnología de contenedor Atmósfera modificada', 'Desactivar');
    const stale = await screen.findByRole('dialog', { name: '¿Desactivar Atmósfera modificada?' });
    await user.click(within(stale).getByRole('button', { name: 'Desactivar' }));
    expect(await within(stale).findByRole('button', { name: 'Recargar y revisar' })).toBeInTheDocument();
  });
});

describe('P-CEX-03: validar lo sembrado (US-CEX-027)', () => {
  it('el responsable elige varios tamaños y los valida en un paso', async () => {
    const { user } = await openSizes({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Pendientes de validar (2)' }));
    await user.click(screen.getByRole('checkbox', { name: 'Elegir 20 para validarlo' }));
    await user.click(screen.getByRole('checkbox', { name: 'Elegir 40 para validarlo' }));
    await user.click(screen.getByRole('button', { name: 'Validar y activar (2)' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Validar y activar 2 valores?' });
    expect(within(dialog).getByText('Confirmas que son correctos —código, nombre y sus datos propios— y se empezarán a aceptar en registros nuevos.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Validar y activar' }));
    expect(await screen.findByText('2 valores validados.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /Pendientes de validar/ })).not.toBeInTheDocument());
    expect(within(sizeRow('20')).getByText('Activo')).toBeInTheDocument();
  });
});

describe('D-1062: «Activo» y periodo en los catálogos de contenedor', () => {
  it('tipo: alta con «Activo» en una sola llamada, aviso de que «Refrigerado» queda fijo y periodo con su interruptor', async () => {
    const store = new MdmMockStore();
    const { user } = await openTypes({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de contenedor' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'ra');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Refrigerado activo');
    await user.click(within(dialog).getByRole('switch', { name: 'Refrigerado' }));
    expect(within(dialog).queryByRole('textbox', { name: 'Vigente desde' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('switch', { name: 'Definir periodo de vigencia' }));
    expect(within(dialog).getByRole('textbox', { name: 'Vigente desde' })).toHaveValue('');
    await user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    expect(within(dialog).getByText('Al activarlo, «Refrigerado» queda fijo en «Sí».')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText('RA guardado y activado.')).toBeInTheDocument();
    expect(store.containerTypes.get('RA')).toMatchObject({ status: 'Active', isReefer: true, version: 1, validFrom: null });
  });

  it('tamaño: «Activo» avisa de que los pies quedan fijos; tecnología sembrada: la analista no puede validarla', async () => {
    const store = new MdmMockStore();
    const sizes = await openSizes({ role: ANALYST, store });
    await sizes.user.click(screen.getByRole('button', { name: 'Nuevo tamaño' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tamaño de contenedor' });
    await sizes.user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    expect(within(dialog).getByText('Al activarlo, los pies quedan fijos.')).toBeInTheDocument();
    sizes.unmount();

    const { user } = await openTechnologies({ role: ANALYST, store });
    await user.click(within(technologyRow('CA')).getByRole('button', { name: 'CA' }));
    const edit = await screen.findByRole('dialog', { name: /^Editar la tecnología de contenedor/ });
    expect(within(edit).getByRole('switch', { name: 'Activo' })).toBeDisabled();
    expect(within(edit).getByRole('switch', { name: 'Definir periodo de vigencia' })).toBeInTheDocument();
  });
});
