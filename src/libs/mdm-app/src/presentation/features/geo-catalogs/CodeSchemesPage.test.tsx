import type { MdmGateway } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

async function openCatalog(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ role: 'RESPONSABLE_MDM', ...options, path: '/mdm/geography/code-schemes' });
  await screen.findByRole('heading', { level: 1, name: 'Esquemas de código' });
  await screen.findByText(/^\d+ esquemas?$/);
  return rendered;
}

const table = () => screen.getByRole('table', { name: /^Esquemas de código/ });

function rowOf(code: string): HTMLElement {
  const row = within(table())
    .getAllByRole('row')
    .find((item) => within(item).queryByRole('link', { name: code }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

type User = Awaited<ReturnType<typeof openCatalog>>['user'];

async function openRowAction(user: User, code: string, action: 'Editar' | 'Desactivar' | 'Reactivar') {
  await user.click(screen.getByRole('button', { name: `Más acciones del esquema ${code}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

/** Sube la versión del esquema en el simulador, como si otra persona lo hubiera cambiado. */
function bumpVersion(store: MdmMockStore, code: string): void {
  const scheme = store.codeSchemes.get(code);
  if (scheme !== undefined) store.codeSchemes.set(code, { ...scheme, version: scheme.version + 1 });
}

describe('P-GEO-14 Esquemas de código: consulta (UX-MDM-002 §5.13)', () => {
  it('el riel lo marca activo y no a Geografía; la tabla lista los activos con país, formato y códigos; el consultor no tiene acciones', async () => {
    await openCatalog({ role: 'CONSULTOR' });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Esquemas de código' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail).getByRole('link', { name: 'Geografía' })).not.toHaveAttribute('aria-current');
    expect(within(table()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Aplica a', 'País', 'Formato', 'Canónico', 'Códigos', 'Estado']);
    const ubigeo = rowOf('UBIGEO-INEI');
    expect(within(ubigeo).getByText('Perú')).toBeInTheDocument();
    expect(within(ubigeo).getByText('División administrativa')).toBeInTheDocument();
    expect(within(ubigeo).getByText('Hasta 6 caracteres')).toBeInTheDocument();
    expect(within(ubigeo).getByText('Activo')).toBeInTheDocument();
    expect(within(rowOf('UN-LOCODE')).getByText('Global')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo esquema' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones del esquema/ })).not.toBeInTheDocument();
  });

  it('el filtro de país acota a los globales o a un país', async () => {
    const { user } = await openCatalog({ role: 'CONSULTOR' });
    await user.click(screen.getByRole('button', { name: 'País' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Globales' }));
    expect(within(table()).queryByRole('link', { name: 'UBIGEO-INEI' })).not.toBeInTheDocument();
    expect(rowOf('UN-LOCODE')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^País/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Perú' }));
    expect(within(table()).queryByRole('link', { name: 'UN-LOCODE' })).not.toBeInTheDocument();
    expect(rowOf('UBIGEO-SUNAT')).toBeInTheDocument();
  });

  it('compact: tarjetas en lugar de tabla', async () => {
    await openCatalog({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Esquemas de código' })).getAllByRole('listitem').length).toBeGreaterThan(0);
  });
});

describe('P-GEO-14: alta (D-GEO-15)', () => {
  it('crea un esquema de país: normaliza el código, avisa, lo muestra y devuelve el foco al botón', async () => {
    const { user, store } = await openCatalog({ role: 'RESPONSABLE_MDM' });
    await user.click(screen.getByRole('button', { name: 'Nuevo esquema' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo esquema de código' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'cl dpa');
    expect(within(dialog).getByText('Se guardará como CL-DPA. No se puede cambiar después.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'División político-administrativa');
    await user.type(within(dialog).getByRole('textbox', { name: 'Autoridad que lo publica (obligatorio)' }), 'INE Chile');
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'País (opcional)' })).toBeEnabled());
    await chooseOption(user, within(dialog).getByRole('combobox', { name: 'País (opcional)' }), 'Chile');
    await user.click(within(dialog).getByRole('checkbox', { name: 'División administrativa' }));
    await user.click(within(dialog).getByRole('textbox', { name: 'Patrón de validación (obligatorio)' }));
    await user.paste('^[0-9]{2,5}$');
    await user.type(within(dialog).getByRole('textbox', { name: 'Longitud máxima (obligatorio)' }), '5');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Regla de prefijo (obligatorio)' }), 'Empieza por el código del lugar superior');
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Fuente por defecto (obligatorio)' })).toBeEnabled());
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Fuente por defecto (obligatorio)' }), 'ISO · International Organization for Standardization');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));

    expect(await screen.findByText('Esquema CL-DPA creado.')).toBeInTheDocument();
    expect(store.codeSchemes.get('CL-DPA')).toMatchObject({ countryCode: 'CL', appliesTo: ['AdministrativeDivision'], maxLength: 5, prefixRule: 'ParentValue', isActive: true, version: 1 });
    expect(within(await waitFor(() => rowOf('CL-DPA'))).getByText('Chile')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nuevo esquema' })).toHaveFocus());
  });

  it('valida antes de enviar: obligatorios, código ya usado y patrón que no compila, sin llamar al servidor', async () => {
    const register = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { registerCodeScheme: (request) => (register(), base.registerCodeScheme(request)) });
    const { user } = await openCatalog({ decorateGateway });
    await user.click(screen.getByRole('button', { name: 'Nuevo esquema' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo esquema de código' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: 'Escribe un código.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Elige al menos un tipo de lugar.' })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'ubigeo-inei');
    await user.click(within(dialog).getByRole('textbox', { name: 'Patrón de validación (obligatorio)' }));
    await user.paste('([');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: 'Ya existe un esquema con este código, aunque esté desactivado. Usa otro código.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /El patrón no es una expresión regular válida/ })).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });
});

describe('P-GEO-14: edición (D-GEO-15)', () => {
  it('con códigos, patrón y prefijo son texto y la longitud no baja; el nombre se guarda con la versión del esquema', async () => {
    const update = vi.fn();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        updateCodeScheme: (code, input, ifMatch) => {
          update(ifMatch);
          return base.updateCodeScheme(code, input, ifMatch);
        },
      });
    const { user, store } = await openCatalog({ decorateGateway });
    await openRowAction(user, 'UBIGEO-INEI', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el esquema UBIGEO-INEI' });
    expect(within(dialog).getByText('Código: UBIGEO-INEI. No se puede cambiar.')).toBeInTheDocument();
    expect(within(dialog).getByText('País: Perú. No se puede cambiar.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: 'Patrón de validación (obligatorio)' })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/su patrón y su regla de prefijo no cambian/)).toBeInTheDocument();
    const maxLength = within(dialog).getByRole('textbox', { name: 'Longitud máxima (obligatorio)' });
    await user.clear(maxLength);
    await user.type(maxLength, '4');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('link', { name: 'Ya hay códigos con este esquema: la longitud máxima no puede bajar de 6.' })).toBeInTheDocument();
    await user.clear(maxLength);
    await user.type(maxLength, '6');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Ubigeo del INEI');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith(1);
    expect(store.codeSchemes.get('UBIGEO-INEI')).toMatchObject({ name: 'Ubigeo del INEI', version: 2 });
  });

  it('412: conserva el borrador, «Recargar y revisar» y guarda sobre la versión nueva', async () => {
    const store = new MdmMockStore();
    const { user } = await openCatalog({ store });
    await openRowAction(user, 'UBIGEO-SUNAT', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el esquema UBIGEO-SUNAT' });
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Ubigeo de la SUNAT');
    bumpVersion(store, 'UBIGEO-SUNAT');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió este esquema mientras editabas. Tus cambios siguen aquí.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    expect(name).toHaveValue('Ubigeo de la SUNAT');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.codeSchemes.get('UBIGEO-SUNAT')).toMatchObject({ name: 'Ubigeo de la SUNAT', version: 3 });
  });
});

describe('P-GEO-14: desactivar y reactivar (D-GEO-16)', () => {
  it('desactivar explica que los códigos siguen resolviendo; reactivar lo devuelve al catálogo', async () => {
    const { user, store } = await openCatalog();
    await openRowAction(user, 'UBIGEO-RENIEC', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el esquema Ubigeo RENIEC?' });
    expect(within(confirm).getByText(/Los códigos que ya lo usan siguen resolviendo/)).toBeInTheDocument();
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.type(within(confirm).getByRole('textbox', { name: 'Motivo (opcional)' }), 'Sin uso');
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Esquema UBIGEO-RENIEC desactivado.')).toBeInTheDocument();
    expect(store.codeSchemes.get('UBIGEO-RENIEC')).toMatchObject({ isActive: false, version: 2 });

    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(rowOf('UBIGEO-RENIEC')).getByText('Inactivo')).toBeInTheDocument();
    await openRowAction(user, 'UBIGEO-RENIEC', 'Reactivar');
    const reactivate = await screen.findByRole('dialog', { name: '¿Reactivar el esquema Ubigeo RENIEC?' });
    await user.click(within(reactivate).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Esquema UBIGEO-RENIEC reactivado.')).toBeInTheDocument();
    expect(await within(rowOf('UBIGEO-RENIEC')).findByText('Activo')).toBeInTheDocument();
  });

  it('412 al desactivar: aviso de conflicto sin desactivar', async () => {
    const store = new MdmMockStore();
    const { user } = await openCatalog({ store });
    await openRowAction(user, 'UBIGEO-RENIEC', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el esquema Ubigeo RENIEC?' });
    bumpVersion(store, 'UBIGEO-RENIEC');
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('Otra persona cambió este esquema mientras lo veías.');
    expect(store.codeSchemes.get('UBIGEO-RENIEC')?.isActive).toBe(true);
  });
});

describe('P-GEO-14: ficha (SC-03)', () => {
  it('muestra todos los datos, enlaza su fuente y ofrece editar y desactivar a quien aprueba', async () => {
    const { user } = renderMdm({ path: '/mdm/geography/code-schemes/UN-LOCODE', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: 'UN/LOCODE' })).toBeInTheDocument();
    const data = screen.getByRole('region', { name: 'Datos del esquema' });
    expect(within(data).getByText('Empieza por el país (alfa-2)')).toBeInTheDocument();
    expect(within(data).getByRole('link', { name: 'UNECE' })).toHaveAttribute('href', '/mdm/geography/sources/UNECE');
    await user.click(screen.getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByRole('dialog', { name: '¿Desactivar el esquema UN/LOCODE?' })).toBeInTheDocument();
  });

  it('un código que no existe es la página no encontrada, con la vuelta a la lista', async () => {
    renderMdm({ path: '/mdm/geography/code-schemes/NO-EXISTE', role: 'CONSULTOR' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Esquemas de código' })).toHaveAttribute('href', '/mdm/geography/code-schemes');
  });
});
