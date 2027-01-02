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

/** Mantener los catálogos tributarios exige `service.approve` (API-MDM-004 0.10.0 §3.10): la responsable de MDM. */
const OWNER = 'RESPONSABLE_MDM';

async function open(path: '/mdm/tax-affectation-types' | '/mdm/detraction-codes', title: string, options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ role: OWNER, ...options, path });
  await screen.findByRole('heading', { level: 1, name: title });
  return rendered;
}

type User = Awaited<ReturnType<typeof open>>['user'];

/** Elige Perú en el chip «País»: es el filtro que acota y se aplica al elegirlo. */
async function choosePeru(user: User) {
  await user.click(screen.getByRole('button', { name: 'País' }));
  await user.click(await screen.findByRole('menuitemradio', { name: 'Perú' }));
}

async function search(user: User) {
  await choosePeru(user);
  await screen.findByRole('table');
}

function rowOf(code: string): HTMLElement {
  const row = within(screen.getByRole('table'))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

async function openRowAction(user: User, name: string, action: string) {
  await user.click(screen.getByRole('button', { name: `Más acciones de ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('Afectaciones tributarias (UI-MDM-003 §7)', () => {
  it('abre vacía y sin consultar; el chip «País» consulta y muestra código, nombre, código oficial y estado', async () => {
    let calls = 0;
    const { user } = await open('/mdm/tax-affectation-types', 'Afectaciones tributarias', {
      decorateGateway: (base) =>
        overrideGateway(base, {
          listTaxAffectationTypes: (...args) => {
            calls += 1;
            return base.listTaxAffectationTypes(...args);
          },
        }),
    });
    expect(screen.getByText('Elige el país en su chip')).toBeInTheDocument();
    expect(calls).toBe(0);
    await search(user);
    expect(calls).toBe(1);
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Código oficial', 'Estado', 'Acciones']);
    const pe10 = rowOf('PE-10');
    expect(within(pe10).getByText('Activo')).toBeInTheDocument();
    expect(within(pe10).getByText('Sin verificar')).toBeInTheDocument();
    // El IVAP (17) está desactivado en el mock: solo se ve con «Incluir inactivos», sin otra consulta.
    expect(screen.queryByText('PE-17', { exact: true })).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Incluir inactivos' }));
    expect(within(rowOf('PE-17')).getByText('Inactivo')).toBeInTheDocument();
    expect(calls).toBe(1);
    await user.type(screen.getByRole('combobox', { name: 'Buscar por código o nombre' }), 'pe-10{Enter}');
    expect(rowOf('PE-10')).toBeInTheDocument();
    expect(screen.queryByText('PE-17', { exact: true })).not.toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('alta: el país como prefijo, el código y el oficial repetidos en su campo y nace «Sin activar» con «Activar»', async () => {
    const { user } = await open('/mdm/tax-affectation-types', 'Afectaciones tributarias');
    await search(user);
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de afectación' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de afectación' });
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    expect(code).toHaveValue('PE-');
    await user.type(code, '10');
    const official = within(dialog).getByRole('textbox', { name: 'Código oficial (obligatorio)' });
    await user.type(official, '10');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Otro');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription(/ya identifica a otro tipo de afectación/));
    await user.clear(code);
    await user.type(code, 'pe-99');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(official).toHaveAccessibleDescription(/ya es de otro tipo de afectación del mismo país/));
    await user.clear(official);
    await user.type(official, '99');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tipo de afectación PE-99 creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('PE-99')).getByText('Sin activar')).toBeInTheDocument());
  });

  it('desactivar avisa que los servicios lo conservan y pasa a «Inactivo» (solo se ve con «Incluir inactivos»)', async () => {
    const { user } = await open('/mdm/tax-affectation-types', 'Afectaciones tributarias');
    await search(user);
    await openRowAction(user, 'Gravado - Operación Onerosa', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Gravado - Operación Onerosa?' });
    expect(within(dialog).getByText(/Los servicios que ya lo usan lo conservan/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Tipo de afectación Gravado - Operación Onerosa desactivado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('PE-10', { exact: true })).not.toBeInTheDocument());
    await user.click(screen.getByRole('switch', { name: 'Incluir inactivos' }));
    expect(within(rowOf('PE-10')).getByText('Inactivo')).toBeInTheDocument();
  });

  it('el código de la fila abre su hoja de edición y, al cerrarla, el foco vuelve al código', async () => {
    const { user } = await open('/mdm/tax-affectation-types', 'Afectaciones tributarias');
    await choosePeru(user);
    const code = await screen.findByRole('button', { name: 'PE-10' });
    await user.click(code);
    const dialog = await screen.findByRole('dialog', { name: 'Editar Gravado - Operación Onerosa' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(code).toHaveFocus());
  });

  it('si otra persona lo cambió, 412 con «Recargar y revisar»', async () => {
    const store = new MdmMockStore();
    const { user } = await open('/mdm/tax-affectation-types', 'Afectaciones tributarias', { store });
    await search(user);
    const pe10 = store.taxAffectationTypes.get('PE-10');
    if (pe10 === undefined) throw new Error('Falta la semilla');
    store.taxAffectationTypes.set('PE-10', { ...pe10, version: pe10.version + 1 });
    await openRowAction(user, 'Gravado - Operación Onerosa', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar Gravado - Operación Onerosa' });
    expect(within(dialog).getByText('Código PE-10 · código oficial 10 · país PE. No se pueden cambiar.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), ' (corregido)');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('button', { name: 'Recargar y revisar' })).toBeInTheDocument();
  });

  it('sin service.approve no está en el riel y la dirección explica por qué', async () => {
    renderMdm({ role: 'ANALISTA_DATOS_MAESTROS', path: '/mdm/tax-affectation-types' });
    expect(await screen.findByText(/requiere el permiso de aprobar servicios/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Afectaciones tributarias' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar' })).not.toBeInTheDocument();
  });
});

describe('Detracciones (UI-MDM-003 §7)', () => {
  it('muestra la tasa de hoy con sus tramos y la del 027 sin tramo como «Sin tasa vigente»', async () => {
    const { user } = await open('/mdm/detraction-codes', 'Detracciones');
    await search(user);
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Código oficial', 'Tasa hoy', 'Estado', 'Acciones']);
    expect(within(rowOf('PE-037')).getByText('12 %')).toBeInTheDocument();
    expect(within(rowOf('PE-037')).getByText(/1 tramo: 12 % desde el 01\/04\/2018/)).toBeInTheDocument();
    expect(within(rowOf('PE-027')).getByText('Sin tasa vigente')).toBeInTheDocument();
  });

  it('cargar la tasa del 027 con un tramo; el solape se marca antes de enviar', async () => {
    const { user } = await open('/mdm/detraction-codes', 'Detracciones');
    await search(user);
    await openRowAction(user, 'Servicio de transporte de carga', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar Servicio de transporte de carga' });
    expect(within(dialog).getByText('Sin tramos: el código no tiene tasa vigente.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Añadir tramo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Añadir tramo' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Tasa del tramo 1 (%) (obligatorio)' }), '4');
    await user.type(within(dialog).getByRole('textbox', { name: 'Tasa del tramo 2 (%) (obligatorio)' }), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect((await within(dialog).findAllByText(/Dos tramos se solapan/)).length).toBeGreaterThan(0);
    await user.click(within(dialog).getByRole('button', { name: 'Quitar el tramo 2' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('PE-027')).getByText('4 %')).toBeInTheDocument());
  });

  it('marcar como contrastado quita «Sin verificar» y dice cuándo; corregir un tramo pasado avisa y lo devuelve (G-805, G-807)', async () => {
    const { user } = await open('/mdm/detraction-codes', 'Detracciones');
    await search(user);
    const name = 'Demás servicios gravados con el IGV';
    expect(within(rowOf('PE-037')).getByText('Sin verificar')).toBeInTheDocument();
    await openRowAction(user, name, 'Marcar como contrastado');
    const confirm = await screen.findByRole('dialog', { name: '¿Marcar PE-037 como contrastado?' });
    expect(within(confirm).getByText('Código oficial 037')).toBeInTheDocument();
    expect(within(confirm).getByText(/12 % desde el 01\/04\/2018/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Marcar como contrastado' }));
    expect(await screen.findByText('PE-037 queda marcado como contrastado.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('PE-037')).queryByText('Sin verificar')).not.toBeInTheDocument());
    expect(within(rowOf('PE-037')).getByText(/Contrastado el/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: `Más acciones de ${name}` }));
    expect(await screen.findByRole('menuitem', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Marcar como contrastado' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: `Editar ${name}` });
    expect(within(dialog).getByText(/Si cambias el nombre o un tramo, la marca se quita/)).toBeInTheDocument();
    const rate = within(dialog).getByRole('textbox', { name: 'Tasa del tramo 1 (%) (obligatorio)' });
    await user.clear(rate);
    await user.type(rate, '10');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(within(rowOf('PE-037')).getByText('Sin verificar')).toBeInTheDocument());
    expect(within(rowOf('PE-037')).queryByText(/Contrastado el/)).not.toBeInTheDocument();
  });

  it('si otra persona cambió los tramos, al recargar se ven los nuevos antes de confirmar', async () => {
    const store = new MdmMockStore();
    const { user } = await open('/mdm/detraction-codes', 'Detracciones', { store });
    await search(user);
    const pe037 = store.detractionCodes.get('PE-037');
    if (pe037 === undefined) throw new Error('Falta la semilla');
    store.detractionCodes.set('PE-037', { ...pe037, rates: [{ ratePercent: 9, validFrom: '2018-04-01', validTo: null }], version: pe037.version + 1 });
    await openRowAction(user, pe037.name, 'Marcar como contrastado');
    const dialog = await screen.findByRole('dialog', { name: '¿Marcar PE-037 como contrastado?' });
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como contrastado' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Recargar y revisar' }));
    expect(await within(dialog).findByText(/9 % desde el 01\/04\/2018/)).toBeInTheDocument();
    expect(store.detractionCodes.get('PE-037')).toMatchObject({ verifiedAt: null });
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como contrastado' }));
    expect(await screen.findByText('PE-037 queda marcado como contrastado.')).toBeInTheDocument();
  });

  it('compact: tarjetas en vez de tabla', async () => {
    const { user } = await open('/mdm/detraction-codes', 'Detracciones', { width: WIDTHS.compact });
    await choosePeru(user);
    expect(await screen.findByRole('list', { name: 'Detracciones' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
