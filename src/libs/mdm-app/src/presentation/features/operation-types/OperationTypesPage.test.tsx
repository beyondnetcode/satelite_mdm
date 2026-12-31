/* eslint-disable max-lines -- G-1867: 483 líneas al activar el tope de 400 en mdm-app (G-1340); pendiente de partir. */
import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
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

/** Mantener es de `logistics.maintain` (analista y responsable); validar lo sembrado, del responsable de MDM. */
const OWNER = 'RESPONSABLE_MDM';
const ANALYST = 'ANALISTA_DATOS_MAESTROS';
const ACTIVATED = '2026-11-02T15:00:00.000+00:00';

async function openTypes(options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path: '/mdm/tipos-de-operacion', ...options });
  await screen.findByRole('heading', { level: 1, name: 'Tipos de operación' });
  await screen.findByText(/^\d+ tipos? de operación$/);
  return rendered;
}

async function openRegimes(options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path: '/mdm/tipos-de-operacion/regimenes', ...options });
  await screen.findByText(/^\d+ (régimen|regímenes)$/);
  return rendered;
}

const table = (name: RegExp) => screen.getByRole('table', { name });

function rowOf(code: string, name = /^(Tipos de operación|Regímenes),/): HTMLElement {
  const row = within(table(name))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

/** Pone en uso un régimen (y, si se pide, un tipo) directamente en el almacén, como si ya se hubiese validado. */
function activateInStore(store: MdmMockStore, regimes: readonly string[], types: readonly string[] = []): void {
  for (const code of regimes) {
    const record = store.operationRegimes.get(code);
    if (record === undefined) throw new Error(`Falta el régimen ${code}`);
    Object.assign(record, { status: 'Active', firstActivatedAt: ACTIVATED, firstActivatedBy: 'carmen.rios' });
  }
  for (const code of types) {
    const record = store.operationTypes.get(code);
    if (record === undefined) throw new Error(`Falta el tipo ${code}`);
    Object.assign(record, { status: 'Active', firstActivatedAt: ACTIVATED, firstActivatedBy: 'carmen.rios' });
  }
}

type User = Awaited<ReturnType<typeof openTypes>>['user'];

async function openRowAction(user: User, label: string, action: string) {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('P-CEX-01 Tipos de operación: consulta (US-CEX-001)', () => {
  it('carga al abrir con régimen (nombre · eje), código aduanero, vigencia y estado; lo sembrado está pendiente de validar', async () => {
    await openTypes();
    expect(within(table(/^Tipos de operación,/)).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Régimen', 'Código aduanero', 'Vigencia', 'Estado', 'Acciones']);
    expect(screen.getByText('8 tipos de operación')).toBeInTheDocument();
    const expo = rowOf('EXPO');
    expect(within(expo).getByText('Exportación · Aduanero')).toBeInTheDocument();
    expect(within(expo).getByText('40')).toBeInTheDocument();
    expect(within(rowOf('IMPO')).getByText('10')).toBeInTheDocument();
    expect(within(rowOf('TRANSITO')).getByText('80')).toBeInTheDocument();
    expect(within(rowOf('BL-DIRECTO')).getByText('Sin código')).toBeInTheDocument();
    expect(within(expo).getByText('Desde 01/11/2026')).toBeInTheDocument();
    expect(within(expo).getByText('Sin activar')).toBeInTheDocument();
    expect(within(expo).getByText('Pendiente de validar')).toBeInTheDocument();
    expect(within(rowOf('TRANSPORTE')).getByText('Régimen por decidir')).toBeInTheDocument();
    expect(within(rowOf('CABOTAJE')).getByText('Cabotaje · Comercial')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pendientes de validar (8)' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('la barra estándar filtra lo cargado al pulsar Intro, sin otra consulta y sin mayúsculas ni tildes', async () => {
    let calls = 0;
    const { user } = await openTypes({
      decorateGateway: (base) =>
        overrideGateway(base, {
          listOperationTypes: (...args) => {
            calls += 1;
            return base.listOperationTypes(...args);
          },
        }),
    });
    const bar = screen.getByRole('combobox', { name: 'Buscar por código o nombre' });
    expect(bar.closest('[role="search"]')).not.toBeNull();
    await user.type(bar, 'DIRE');
    // Teclear no filtra (WCAG 3.2.2): la vista ofrece la coincidencia y Intro aplica el texto.
    expect(screen.getByRole('option', { name: /^BL-DIRECTO/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByText('1 tipo de operación')).toBeInTheDocument();
    expect(rowOf('BL-DIRECTO')).toBeInTheDocument();
    await user.clear(bar);
    await user.type(bar, 'transito adu{Enter}');
    expect(rowOf('TRANSITO')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Borrar búsqueda' }));
    expect(screen.queryByText('1 tipo de operación')).not.toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('un desactivado se ve por omisión: «Mostrar inactivos» viene encendido (D-1062) y apagarlo lo oculta', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT']);
    const expo = store.operationTypes.get('EXPO');
    if (expo === undefined) throw new Error('Falta la semilla');
    Object.assign(expo, { firstActivatedAt: ACTIVATED, firstActivatedBy: 'carmen.rios' });
    const { user } = await openTypes({ store });
    expect(screen.getByRole('switch', { name: 'Mostrar inactivos' })).toHaveAttribute('aria-checked', 'true');
    expect(within(rowOf('EXPO')).getByText('Inactivo')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(screen.queryByText('EXPO', { exact: true })).not.toBeInTheDocument();
  });

  it('la consulta no ve «Nuevo» ni menús; la analista mantiene, pero no valida lo sembrado', async () => {
    const consult = await openTypes({ role: 'CONSULTOR' });
    expect(screen.queryByRole('button', { name: 'Nuevo tipo de operación' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
    consult.unmount();
    const { user } = await openTypes({ role: ANALYST });
    expect(screen.getByRole('button', { name: 'Nuevo tipo de operación' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Más acciones del tipo de operación Exportación' }));
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Activar' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Pendientes de validar (8)' }));
    expect(screen.queryByRole('checkbox', { name: /para validarlo/ })).not.toBeInTheDocument();
  });

  it('el código de la fila abre su hoja: editar para quien mantiene, detalles de solo lectura para quien consulta', async () => {
    const analyst = await openTypes({ role: ANALYST });
    await analyst.user.click(within(rowOf('EXPO')).getByRole('button', { name: 'EXPO' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el tipo de operación Exportación' })).toBeInTheDocument();
    analyst.unmount();

    const consult = await openTypes({ role: 'CONSULTOR' });
    await consult.user.click(within(rowOf('EXPO')).getByRole('button', { name: 'EXPO' }));
    const details = await screen.findByRole('dialog', { name: 'Tipo de operación Exportación' });
    expect(within(details).getByText('Código')).toBeInTheDocument();
    expect(within(details).getByText('Exportación · Aduanero')).toBeInTheDocument();
    expect(within(details).getByText('40')).toBeInTheDocument();
    expect(within(details).getByText('Desde 01/11/2026')).toBeInTheDocument();
    expect(within(details).getByText('Pendiente de validar')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consult.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(rowOf('EXPO')).getByRole('button', { name: 'EXPO' })).toHaveFocus());
  });

  it('«Regímenes»: el código abre la edición a quien mantiene y los detalles a quien consulta', async () => {
    const analyst = await openRegimes({ role: ANALYST });
    await analyst.user.click(within(rowOf('CABOTAGE')).getByRole('button', { name: 'CABOTAGE' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el régimen Cabotaje' })).toBeInTheDocument();
    analyst.unmount();

    const consult = await openRegimes({ role: 'CONSULTOR' });
    await consult.user.click(within(rowOf('CABOTAGE')).getByRole('button', { name: 'CABOTAGE' }));
    const details = await screen.findByRole('dialog', { name: 'Régimen Cabotaje' });
    expect(within(details).getByText('Perú')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('compact: tarjetas en vez de tabla', async () => {
    await openTypes({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Tipos de operación, 8' })).getAllByRole('listitem')).toHaveLength(8);
  });
});

describe('P-CEX-01 Tipos de operación: mantenimiento (US-CEX-002 a 004)', () => {
  it('alta: el régimen entre todos los vigentes con «(inactivo)», el código usado se nombra y nace «Sin activar» con «Activar ahora»', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT']);
    const { user } = await openTypes({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de operación' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de operación' });
    const regime = within(dialog).getByRole('combobox', { name: 'Régimen (obligatorio)' });
    expect(within(regime).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Elige el régimen',
      'Cabotaje · Comercial · Perú (inactivo)',
      'Tránsito aduanero · Aduanero · Perú (inactivo)',
      'Exportación · Aduanero · Perú',
      'Importación · Aduanero · Perú (inactivo)',
      'Transbordo · Aduanero · Perú (inactivo)',
    ]);
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    await user.type(code, 'expo');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Exportación refrigerada');
    await user.selectOptions(regime, 'EXPORT');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription('Este código ya identifica a Exportación. Un código no se reutiliza, aunque esté inactivo.'));
    await user.clear(code);
    await user.type(code, 'expo-frio');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tipo de operación EXPO-FRIO creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('EXPO-FRIO')).getByText('Sin activar')).toBeInTheDocument());
    expect(within(rowOf('EXPO-FRIO')).queryByText('Pendiente de validar')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Activar ahora' }));
    const activate = await screen.findByRole('dialog', { name: '¿Activar EXPO-FRIO?' });
    await user.click(within(activate).getByRole('button', { name: 'Activar' }));
    await waitFor(() => expect(within(rowOf('EXPO-FRIO')).getByText('Activo')).toBeInTheDocument());
  });

  it('editar muestra el código como texto y el régimen inactivo actual marcado; corregir no valida', async () => {
    const { user } = await openTypes({ role: ANALYST });
    await openRowAction(user, 'Más acciones del tipo de operación Importación', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de operación Importación' });
    expect(within(dialog).getByText('Código: IMPO. El código no se puede cambiar.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: 'Código (obligatorio)' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Régimen (obligatorio)' })).toHaveDisplayValue('Importación · Aduanero · Perú (inactivo)');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Importación definitiva');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('IMPO')).getByText('Importación definitiva')).toBeInTheDocument());
    expect(within(rowOf('IMPO')).getByText('Pendiente de validar')).toBeInTheDocument();
  });

  it('activar con el régimen inactivo da 409 y el diálogo dice qué régimen activar, sin cerrarse', async () => {
    const { user } = await openTypes({ role: OWNER });
    await openRowAction(user, 'Más acciones del tipo de operación Importación', 'Activar');
    const dialog = await screen.findByRole('dialog', { name: '¿Activar IMPO?' });
    expect(within(dialog).getByText(/al activarlo confirmas que es correcto/)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Activar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Activa antes el régimen Importación o elige otro.');
  });

  it('desactivar explica el efecto y ofrece «Deshacer»; si otra persona lo cambió, 412 con «Recargar y revisar»', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT', 'IMPORT'], ['EXPO', 'IMPO']);
    const { user } = await openTypes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del tipo de operación Exportación', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Exportación?' });
    expect(within(dialog).getByText('Las solicitudes de SIL que ya lo usan conservan el código.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Exportación desactivado.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('EXPO')).getByText('Inactivo')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(await screen.findByText('EXPO vuelve a ofrecerse en registros nuevos.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('EXPO')).getByText('Activo')).toBeInTheDocument());

    const impo = store.operationTypes.get('IMPO');
    if (impo === undefined) throw new Error('Falta la semilla');
    impo.version += 1;
    await openRowAction(user, 'Más acciones del tipo de operación Importación', 'Desactivar');
    const stale = await screen.findByRole('dialog', { name: '¿Desactivar Importación?' });
    await user.click(within(stale).getByRole('button', { name: 'Desactivar' }));
    expect(await within(stale).findByRole('button', { name: 'Recargar y revisar' })).toBeInTheDocument();
  });
});

describe('D-1062: interruptor «Activo» y periodo opcional en el formulario', () => {
  it('alta con «Activo» encendido y sin periodo: se activa tras crearse y queda «Sin vigencia»', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT']);
    const { user } = await openTypes({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de operación' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de operación' });
    expect(within(dialog).getByRole('group', { name: 'Periodo (opcional)' })).toBeInTheDocument();
    // Sin periodo por omisión: las fechas solo aparecen al encender «Definir periodo de vigencia».
    expect(within(dialog).getByRole('switch', { name: 'Definir periodo de vigencia' })).toHaveAttribute('aria-checked', 'false');
    expect(within(dialog).queryByRole('textbox', { name: 'Vigente desde' })).not.toBeInTheDocument();
    const toggle = within(dialog).getByRole('switch', { name: 'Activo' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'expo-frio');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Exportación refrigerada');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Régimen (obligatorio)' }), 'EXPORT');
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText('EXPO-FRIO guardado y activado.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('EXPO-FRIO')).getByText('Activo')).toBeInTheDocument());
    expect(within(rowOf('EXPO-FRIO')).getByText('Sin vigencia')).toBeInTheDocument();
    expect(store.operationTypes.get('EXPO-FRIO')?.validFrom).toBeNull();
  });

  it('«Definir periodo de vigencia» muestra las fechas y, al apagarse, las vacía', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT']);
    const { user } = await openTypes({ role: ANALYST, store });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de operación' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de operación' });
    const period = within(dialog).getByRole('switch', { name: 'Definir periodo de vigencia' });
    await user.click(period);
    await user.type(within(dialog).getByRole('textbox', { name: 'Vigente hasta' }), '31/12/2027');
    await user.click(period);
    expect(within(dialog).queryByRole('textbox', { name: 'Vigente hasta' })).not.toBeInTheDocument();
    await user.click(period);
    expect(within(dialog).getByRole('textbox', { name: 'Vigente hasta' })).toHaveValue('');
  });

  it('un sembrado pendiente: la analista ve el interruptor deshabilitado; el responsable lo enciende y lo valida', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT']);
    const analyst = await openTypes({ role: ANALYST, store });
    await openRowAction(analyst.user, 'Más acciones del tipo de operación Exportación', 'Editar');
    const locked = await screen.findByRole('dialog', { name: 'Editar el tipo de operación Exportación' });
    expect(within(locked).getByRole('switch', { name: 'Activo' })).toBeDisabled();
    expect(within(locked).getByRole('switch', { name: 'Activo' })).toHaveAccessibleDescription(/solo el responsable de MDM puede activarlo/);
    analyst.unmount();

    const { user } = await openTypes({ role: OWNER, store });
    await openRowAction(user, 'Más acciones del tipo de operación Exportación', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de operación Exportación' });
    const toggle = within(dialog).getByRole('switch', { name: 'Activo' });
    expect(toggle).toHaveAccessibleDescription(/encenderlo lo valida/);
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('EXPO guardado y activado.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('EXPO')).getByText('Activo')).toBeInTheDocument());
    expect(store.operationTypes.get('EXPO')?.firstActivatedBy).not.toBeNull();
  });

  it('una sola llamada: si activar viola una regla no se guarda nada y el diálogo sigue abierto con el motivo (atómico)', async () => {
    const store = new MdmMockStore();
    let calls = 0;
    const { user } = await openTypes({
      role: OWNER,
      store,
      decorateGateway: (base) =>
        overrideGateway(base, {
          changeOperationType: (...args) => {
            calls += 1;
            return base.changeOperationType(...args);
          },
          activateOperationType: () => {
            throw new Error('el formulario no debe llamar a OT-05');
          },
        }),
    });
    await openRowAction(user, 'Más acciones del tipo de operación Importación', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de operación Importación' });
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Importación definitiva');
    await user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('Activa antes el régimen Importación o elige otro.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar el tipo de operación Importación' })).toBeInTheDocument();
    expect(calls).toBe(1);
    expect(store.operationTypes.get('IMPO')).toMatchObject({ name: 'Importación', status: 'Inactive', version: 1 });
  });

  it('apagar «Activo» en un régimen con tipos activos no guarda nada y nombra los tipos que desactivar primero', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['IMPORT'], ['IMPO']);
    const { user } = await openRegimes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del régimen Importación', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el régimen Importación' });
    const toggle = within(dialog).getByRole('switch', { name: 'Activo' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Otro nombre');
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('No puedes desactivar Otro nombre: lo usa 1 tipo de operación activo. Desactiva primero el tipo de operación IMPO (Importación).')).toBeInTheDocument();
    expect(store.operationRegimes.get('IMPORT')).toMatchObject({ name: 'Importación', status: 'Active' });
  });
});

describe('D-1062: la relación régimen ↔ tipo se ve y se asigna', () => {
  it('la columna «Régimen» es obligatoria: no se puede ocultar desde «Columnas»', async () => {
    const { user } = await openTypes();
    await user.click(screen.getByRole('button', { name: 'Mostrar u ocultar columnas' }));
    const menu = screen.getByRole('menu', { name: 'Columnas' });
    expect(within(menu).getByRole('menuitemcheckbox', { name: /Régimen/ })).toHaveAttribute('aria-disabled', 'true');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Código aduanero' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('asigna un régimen inactivo a un tipo por decidir; con «Activo» encendido avisa y enlaza a «Regímenes»', async () => {
    const store = new MdmMockStore();
    const { user } = await openTypes({ role: OWNER, store });
    await openRowAction(user, 'Más acciones del tipo de operación Transporte', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de operación Transporte' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Régimen (obligatorio)' }), 'CABOTAGE');
    await user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    expect(within(dialog).getByText('El régimen Cabotaje está inactivo: el tipo se guardará, pero no se activará hasta que actives el régimen.')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Ir a «Regímenes»' })).toHaveAttribute('href', '/mdm/tipos-de-operacion/regimenes');
    await user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('TRANSPORTE')).getByText('Cabotaje · Comercial')).toBeInTheDocument());
    expect(store.operationTypes.get('TRANSPORTE')?.regimeCode).toBe('CABOTAGE');
  });

  it('un tipo activo no pasa a un régimen inactivo: el formulario lo dice en el campo antes de enviar', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT'], ['EXPO']);
    const { user } = await openTypes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del tipo de operación Exportación', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de operación Exportación' });
    const regime = within(dialog).getByRole('combobox', { name: 'Régimen (obligatorio)' });
    await user.selectOptions(regime, 'IMPORT');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(regime).toHaveAccessibleDescription(/no puede pasar a un régimen inactivo/));
    expect(store.operationTypes.get('EXPO')?.regimeCode).toBe('EXPORT');
  });

  it('«Regímenes» cuenta los tipos de cada régimen, enlaza a la lista filtrada y los detalla en la ficha', async () => {
    const consult = await openRegimes({ role: 'CONSULTOR' });
    expect(within(rowOf('CUSTOMS-TRANSIT')).getByText('1 tipo')).toBeInTheDocument();
    await consult.user.click(within(rowOf('IMPORT')).getByRole('button', { name: 'IMPORT' }));
    const details = await screen.findByRole('dialog', { name: 'Régimen Importación' });
    const list = within(details).getByRole('list', { name: 'Tipos de operación de este régimen' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['BL-DIRECTO · Importación con BL directo (inactivo)', 'IMPO · Importación (inactivo)']);
    await consult.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await consult.user.click(within(rowOf('IMPORT')).getByRole('link', { name: 'Ver los 2 tipos de operación de Importación' }));
    await screen.findByText('2 tipos de operación');
    expect(screen.getByText('Régimen: Importación')).toBeInTheDocument();
  });
});

describe('P-CEX-01: validar lo sembrado (US-CEX-027)', () => {
  it('el responsable elige varios y los valida; los que no tienen régimen activo no se validan y el resumen dice por qué, por tipo (D-1062)', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['EXPORT']);
    const { user } = await openTypes({ role: OWNER, store });
    await user.click(screen.getByRole('button', { name: 'Pendientes de validar (8)' }));
    const validate = screen.getByRole('button', { name: 'Validar y activar' });
    expect(validate).toHaveAttribute('aria-disabled', 'true');
    expect(validate).toHaveAccessibleDescription('Elige al menos un valor para validarlo.');
    await user.click(screen.getByRole('checkbox', { name: 'Elegir EXPO para validarlo' }));
    await user.click(screen.getByRole('checkbox', { name: 'Elegir TRANSPORTE para validarlo' }));
    await user.click(screen.getByRole('checkbox', { name: 'Elegir IMPO para validarlo' }));
    await user.click(screen.getByRole('button', { name: 'Validar y activar (3)' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Validar y activar 3 valores?' });
    expect(within(dialog).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['EXPO · Exportación', 'IMPO · Importación', 'TRANSPORTE · Transporte']);
    await user.click(within(dialog).getByRole('button', { name: 'Validar y activar' }));
    const summary = await screen.findByRole('dialog', { name: '¿Validar y activar 3 valores?' });
    expect(await within(summary).findByText('Se validaron 1 de 3. Los demás siguen pendientes:')).toBeInTheDocument();
    expect(within(summary).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'IMPO (Importación): Su régimen Importación está inactivo: actívalo antes de validarlo.',
      'TRANSPORTE (Transporte): Tiene el régimen por decidir: asígnale uno activo antes de validarlo.',
    ]);
    expect(store.operationTypes.get('IMPO')).toMatchObject({ status: 'Inactive', firstActivatedAt: null });
    expect(store.operationTypes.get('TRANSPORTE')).toMatchObject({ status: 'Inactive', firstActivatedAt: null });
    await user.click(within(summary).getByRole('button', { name: 'Cerrar' }));
    expect(screen.getByRole('button', { name: 'Pendientes de validar (7)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pendientes de validar (7)' }));
    expect(within(rowOf('EXPO')).getByText('Activo')).toBeInTheDocument();
    expect(within(rowOf('EXPO')).getByText(/^Validado por .+ el .+\d{1,2}:\d{2}:\d{2}(\s[ap]\.\sm\.)?$/)).toBeInTheDocument();
  });
});

describe('P-CEX-02 Regímenes (US-CEX-005)', () => {
  it('la pestaña vive en la dirección, no roba el foco y lista país, eje, vigencia y estado', async () => {
    const { user } = await openTypes();
    const tab = screen.getByRole('tab', { name: 'Regímenes' });
    await user.click(tab);
    await screen.findByText('5 regímenes');
    expect(screen.getByRole('tab', { name: 'Regímenes' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Regímenes' })).toHaveFocus();
    expect(within(table(/^Regímenes,/)).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'País', 'Eje', 'Tipos de operación', 'Vigencia', 'Estado', 'Acciones']);
    const cabotage = rowOf('CABOTAGE');
    expect(within(cabotage).getByText('Comercial')).toBeInTheDocument();
    expect(within(cabotage).getByText('Pendiente de validar')).toBeInTheDocument();
    expect(within(rowOf('CUSTOMS-TRANSIT')).getByText('Aduanero')).toBeInTheDocument();
  });

  it('alta con país de Geografía y eje; editar deja código y país como texto', async () => {
    const { user } = await openRegimes({ role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nuevo régimen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo régimen' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'cl-import');
    await chooseOption(user, within(dialog).getByRole('combobox', { name: 'País (obligatorio)' }), 'Chile');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Importación');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Eje (obligatorio)' }), 'CUSTOMS');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Régimen CL-IMPORT creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('CL-IMPORT')).getByText('Chile')).toBeInTheDocument());

    await openRowAction(user, 'Más acciones del régimen Cabotaje', 'Editar');
    const edit = await screen.findByRole('dialog', { name: 'Editar el régimen Cabotaje' });
    expect(within(edit).getByText('Código: CABOTAGE. El código no se puede cambiar.')).toBeInTheDocument();
    expect(within(edit).getByText('País: Perú. No se puede cambiar.')).toBeInTheDocument();
  });

  it('cambiar el eje de un régimen que usan tipos activos pide confirmación con su número', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['CABOTAGE'], ['CABOTAJE']);
    const { user } = await openRegimes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del régimen Cabotaje', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el régimen Cabotaje' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Eje (obligatorio)' }), 'CUSTOMS');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('Lo usa 1 tipo de operación activo: los sistemas verán el eje nuevo al refrescar su catálogo.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar y guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
  });

  it('desactivar un régimen en uso: 409 con cuántos tipos y enlace a «Tipos de operación» filtrado por él', async () => {
    const store = new MdmMockStore();
    activateInStore(store, ['IMPORT'], ['IMPO']);
    const { user } = await openRegimes({ role: ANALYST, store });
    await openRowAction(user, 'Más acciones del régimen Importación', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Importación?' });
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No puedes desactivar Importación: lo usa 1 tipo de operación activo.');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Desactiva primero el tipo de operación IMPO (Importación).');
    await user.click(within(dialog).getByRole('link', { name: 'Ver los tipos de operación de Importación' }));
    await screen.findByText('2 tipos de operación');
    expect(screen.getByRole('tab', { name: 'Tipos de operación' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Régimen: Importación')).toBeInTheDocument();
    expect(rowOf('IMPO')).toBeInTheDocument();
    expect(rowOf('BL-DIRECTO')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar el filtro del régimen Importación' }));
    expect(await screen.findByText('8 tipos de operación')).toBeInTheDocument();
  });

  it('una pestaña desconocida es el 404 de MDM', async () => {
    renderMdm({ path: '/mdm/tipos-de-operacion/otra' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeInTheDocument();
  });
});
