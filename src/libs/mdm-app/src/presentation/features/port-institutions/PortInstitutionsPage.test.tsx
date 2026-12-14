import { PORT_INSTITUTION_IMPORT_COLUMNS, type MdmGateway, type PortInstitutionImportRequest, type PortInstitutionQuery } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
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

/** «Puertos e instituciones» (PROP-MDM-008 §6): lista con filtro mínimo, alta, edición, desactivación y carga masiva. */

const ANALYST = 'ANALISTA_DATOS_MAESTROS';

/** Registra cada llamada a PI-01 y a PI-07: la carga vacía se prueba contando consultas. */
function spying(listCalls: PortInstitutionQuery[], importCalls: PortInstitutionImportRequest[] = []) {
  return (base: MdmGateway): MdmGateway =>
    overrideGateway(base, {
      listPortInstitutions: (query, options) => {
        listCalls.push(query);
        return base.listPortInstitutions(query, options);
      },
      importPortInstitutions: (request) => {
        importCalls.push(request);
        return base.importPortInstitutions(request);
      },
    });
}

async function openPage(options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path: '/mdm/puertos-instituciones', role: ANALYST, ...options });
  await screen.findByRole('heading', { level: 1, name: 'Puertos e instituciones' });
  return rendered;
}

function results(): HTMLElement {
  return screen.getByRole('table', { name: 'Asociaciones encontradas' });
}

function rowOf(code: string): HTMLElement {
  const row = within(results())
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

async function searchFor(user: ReturnType<typeof renderMdm>['user'], text: string): Promise<void> {
  await user.type(screen.getByRole('combobox', { name: 'Buscar por código, descripción, UN/LOCODE o institución' }), `${text}{Enter}`);
  await screen.findByRole('table', { name: 'Asociaciones encontradas' });
}

const csv = (...rows: readonly string[]): File => new File([[PORT_INSTITUTION_IMPORT_COLUMNS.join(','), ...rows].join('\r\n')], 'asociaciones.csv', { type: 'text/csv' });

describe('lista con filtro mínimo (ADR-0283)', () => {
  it('abre vacía, sin consultar, con la invitación a buscar y las acciones de quien mantiene', async () => {
    const calls: PortInstitutionQuery[] = [];
    await openPage({ decorateGateway: spying(calls) });
    expect(screen.getByText('Escribe al menos 3 caracteres, o elige un puerto, una institución o un estado para ver asociaciones.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva asociación' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Carga masiva' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('un texto corto no consulta; «dp world» lista la asociación con sus columnas', async () => {
    const calls: PortInstitutionQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    const bar = screen.getByRole('combobox', { name: 'Buscar por código, descripción, UN/LOCODE o institución' });
    await user.type(bar, 'dp{Enter}');
    expect(screen.getByText('Escribe al menos 3 caracteres.', { selector: '.text-error' })).toBeVisible();
    expect(calls).toHaveLength(0);
    await user.keyboard('{Escape}{Escape}');
    await user.clear(bar);
    await searchFor(user, 'dp world');
    expect(calls.at(-1)).toMatchObject({ search: 'dp world', limit: 50, cursor: null });
    expect(within(results()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Descripción', 'Puerto', 'Institución', 'GISIS', 'Estado', 'Acciones']);
    const row = rowOf('PECLL-DPWORLD');
    expect(within(row).getByText('PECLL · Puerto del Callao')).toBeInTheDocument();
    expect(within(row).getByText('DPWORLD · DP World Callao S.R.L.')).toBeInTheDocument();
    expect(within(row).getByText('PECLL-0046')).toBeInTheDocument();
    expect(within(row).getByText('Activa')).toBeInTheDocument();
  });

  it('el chip «Inactivas» solo acota y muestra la desactivada con el aviso de puerto inactivo', async () => {
    const calls: PortInstitutionQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Inactivas' }));
    await screen.findByRole('table', { name: 'Asociaciones encontradas' });
    expect(calls.at(-1)).toMatchObject({ search: null, status: 'inactive' });
    const row = rowOf('PESVY-OPANDINA');
    expect(within(row).getByText('Desactivada')).toBeInTheDocument();
    expect(within(row).getByText('Puerto inactivo')).toBeInTheDocument();
    expect(within(row).getByText('Sin número GISIS')).toBeInTheDocument();
  });

  it('«Opciones de búsqueda» aplica el puerto elegido, lo muestra como chip y «Quitar filtros» vuelve al estado vacío', async () => {
    const calls: PortInstitutionQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Puerto' }), 'PECLL');
    await user.click(await within(dialog).findByRole('option', { name: 'PECLL · Puerto del Callao' }));
    expect(calls, 'elegir en el borrador no consulta').toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await screen.findByRole('table', { name: 'Asociaciones encontradas' });
    expect(calls.at(-1)).toMatchObject({ unLocode: 'PECLL', search: null });
    expect(within(results()).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Quitar el filtro de puerto PECLL · Puerto del Callao' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opciones de búsqueda, 1 aplicado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText(/Escribe al menos 3 caracteres, o elige un puerto/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quitar el filtro de puerto/ })).not.toBeInTheDocument();
  });

  it('«Cancelar» y «Escape» cierran la búsqueda avanzada sin consultar; «Restablecer» vacía el borrador', async () => {
    const calls: PortInstitutionQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    const trigger = screen.getByRole('button', { name: 'Opciones de búsqueda' });
    await user.click(trigger);
    let dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Estado' }), 'inactive');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Opciones de búsqueda' })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    expect(within(dialog).getByRole('combobox', { name: 'Estado' }), 'el borrador descartado no vuelve').toHaveValue('');
    await user.type(within(dialog).getByRole('textbox', { name: /^Código, descripción/ }), 'op');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    expect(within(dialog).getByRole('textbox', { name: /^Código, descripción/ })).toHaveAccessibleDescription(/Escribe al menos 3 caracteres/);
    await user.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(within(dialog).getByRole('textbox', { name: /^Código, descripción/ })).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Opciones de búsqueda' })).not.toBeInTheDocument());
    expect(calls).toHaveLength(0);
  });

  it('sin logistics.maintain no hay acciones ni menú por fila', async () => {
    const { user } = await openPage({ role: 'CONSULTOR' });
    expect(screen.queryByRole('button', { name: 'Nueva asociación' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carga masiva' })).not.toBeInTheDocument();
    await searchFor(user, 'opandina');
    expect(within(results()).queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it('el código de la fila abre su hoja: editar para quien mantiene, detalles de solo lectura para quien consulta', async () => {
    const analyst = await openPage();
    await searchFor(analyst.user, 'dp world');
    await analyst.user.click(within(rowOf('PECLL-DPWORLD')).getByRole('button', { name: 'PECLL-DPWORLD' }));
    expect(await screen.findByRole('dialog', { name: 'Editar la asociación PECLL-DPWORLD' })).toBeInTheDocument();
    analyst.unmount();

    const consultant = await openPage({ role: 'CONSULTOR' });
    await searchFor(consultant.user, 'dp world');
    await consultant.user.click(within(rowOf('PECLL-DPWORLD')).getByRole('button', { name: 'PECLL-DPWORLD' }));
    const details = await screen.findByRole('dialog', { name: 'Asociación PECLL-DPWORLD' });
    expect(within(details).getByText('PECLL · Puerto del Callao')).toBeInTheDocument();
    expect(within(details).getByText('DPWORLD · DP World Callao S.R.L.')).toBeInTheDocument();
    expect(within(details).getByText('PECLL-0046')).toBeInTheDocument();
    expect(within(details).getByText('Activa')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(rowOf('PECLL-DPWORLD')).getByRole('button', { name: 'PECLL-DPWORLD' })).toHaveFocus());
  });
});

describe('«Nueva asociación»', () => {
  async function openNew(options: MdmRenderOptions = {}) {
    const rendered = await openPage(options);
    await rendered.user.click(screen.getByRole('button', { name: 'Nueva asociación' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva asociación' });
    return { ...rendered, dialog };
  }

  async function pick(user: ReturnType<typeof renderMdm>['user'], dialog: HTMLElement, port: { readonly text: string; readonly option: string }, institution: { readonly text: string; readonly option: string }) {
    await user.type(within(dialog).getByRole('combobox', { name: /^Puerto/ }), port.text);
    await user.click(await within(dialog).findByRole('option', { name: port.option }));
    await user.type(within(dialog).getByRole('combobox', { name: /^Institución/ }), institution.text);
    await user.click(await within(dialog).findByRole('option', { name: institution.option }));
  }

  it('al elegir puerto e institución completa el código y la descripción; al crear, la lista la muestra', async () => {
    const store = new MdmMockStore();
    const { user, dialog } = await openNew({ store });
    await pick(user, dialog, { text: 'Matarani', option: 'PEMRI · Matarani' }, { text: 'opan', option: 'OPANDINA · Opandina' });
    const suffix = within(dialog).getByRole('textbox', { name: /^Sufijo del código/ });
    expect(suffix).toHaveValue('OPANDINA');
    expect(suffix).toHaveAccessibleDescription(/Se guardará como PEMRI-OPANDINA/);
    expect(within(dialog).getByRole('textbox', { name: /^Descripción/ })).toHaveValue('Matarani – Opandina');
    expect(within(dialog).getByRole('textbox', { name: /^Nº IMO GISIS/ })).toHaveAttribute('placeholder', 'PEMRI-0000');
    await user.click(within(dialog).getByRole('button', { name: 'Crear asociación' }));
    expect(await screen.findByText('Asociación PEMRI-OPANDINA creada.')).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Asociaciones encontradas' });
    expect(await within(results()).findByText('PEMRI-OPANDINA')).toBeInTheDocument();
    expect(store.portInstitutions.get('PEMRI-OPANDINA')).toMatchObject({ isActive: true, description: 'Matarani – Opandina', institutionCode: 'OPANDINA' });
  });

  it('la institución con el rol terminado (TPPISCO) no se ofrece', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByRole('combobox', { name: /^Institución/ }), 'pisco');
    expect((await within(dialog).findAllByText('Ninguna institución portuaria activa coincide.')).length).toBeGreaterThan(0);
    expect(within(dialog).queryByRole('option')).not.toBeInTheDocument();
  });

  it('el GISIS de otro puerto se marca en su campo antes de enviar; el repetido entre activas, al responder el servidor', async () => {
    const { user, dialog } = await openNew();
    await pick(user, dialog, { text: 'PECLL', option: 'PECLL · Puerto del Callao' }, { text: 'opan', option: 'OPANDINA · Opandina' });
    const gisis = within(dialog).getByRole('textbox', { name: /^Nº IMO GISIS/ });
    await user.type(gisis, 'pepai-0012');
    await user.click(within(dialog).getByRole('button', { name: 'Crear asociación' }));
    await waitFor(() => expect(gisis).toHaveAccessibleDescription('El número GISIS debe empezar por PECLL-, el UN/LOCODE del puerto.'));
    expect(gisis).toHaveAttribute('aria-invalid', 'true');
    await user.clear(gisis);
    await user.type(gisis, 'PECLL-0046');
    await user.click(within(dialog).getByRole('button', { name: 'Crear asociación' }));
    await waitFor(() => expect(gisis).toHaveAccessibleDescription(/Otra asociación activa ya usa ese número GISIS/));
    expect(screen.getByRole('dialog', { name: 'Nueva asociación' })).toBeInTheDocument();
  });

  it('el par repetido y desactivado invita a reactivar la existente', async () => {
    const store = new MdmMockStore();
    const tpe = store.portInstitutions.get('PEPAI-TPE');
    if (tpe === undefined) throw new Error('Falta PEPAI-TPE');
    tpe.isActive = false;
    const { user, dialog } = await openNew({ store });
    await pick(user, dialog, { text: 'Paita', option: 'PEPAI · Paita' }, { text: 'TPE', option: 'TPE · Terminales Portuarios Euroandinos Paita S.A.' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear asociación' }));
    expect(await within(dialog).findByRole('button', { name: 'Reactivar PEPAI-TPE' })).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: /^Institución/ })).toHaveAccessibleDescription(/ya están asociados en PEPAI-TPE, que está desactivada/);
    await user.click(within(dialog).getByRole('button', { name: 'Reactivar PEPAI-TPE' }));
    expect(await screen.findByText('Asociación PEPAI-TPE reactivada.')).toBeInTheDocument();
    expect(store.portInstitutions.get('PEPAI-TPE')?.isActive).toBe(true);
  });
});

describe('editar y desactivar', () => {
  it('«Editar» cambia descripción y GISIS con el puerto, la institución y el código de solo lectura', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, 'PECLL-APM');
    await user.click(within(rowOf('PECLL-APM')).getByRole('button', { name: 'Más acciones de la asociación PECLL-APM' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar la asociación PECLL-APM' });
    expect(within(dialog).queryByRole('combobox', { name: /^Puerto/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText('APM · APM Terminals Callao S.A.')).toBeInTheDocument();
    const description = within(dialog).getByRole('textbox', { name: /^Descripción/ });
    await user.clear(description);
    await user.type(description, 'APM en el Muelle Norte');
    await user.clear(within(dialog).getByRole('textbox', { name: /^Nº IMO GISIS/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Asociación PECLL-APM guardada.')).toBeInTheDocument();
    expect(store.portInstitutions.get('PECLL-APM')).toMatchObject({ description: 'APM en el Muelle Norte', gisisNumber: null, version: 2 });
  });

  it('desactivar pide confirmación y la fila queda «Desactivada»', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, 'PECLL-APM');
    await user.click(within(rowOf('PECLL-APM')).getByRole('button', { name: 'Más acciones de la asociación PECLL-APM' }));
    await user.click(screen.getByRole('menuitem', { name: 'Desactivar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar la asociación PECLL-APM?' });
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Asociación PECLL-APM desactivada.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('PECLL-APM')).getByText('Desactivada')).toBeInTheDocument());
    expect(store.portInstitutions.get('PECLL-APM')?.isActive).toBe(false);
  });
});

describe('«Carga masiva»', () => {
  async function openUpload(options: MdmRenderOptions = {}) {
    const rendered = await openPage(options);
    await rendered.user.click(screen.getByRole('button', { name: 'Carga masiva' }));
    const dialog = await screen.findByRole('dialog', { name: 'Carga masiva de asociaciones' });
    return { ...rendered, dialog };
  }

  it('ofrece la plantilla generada en el navegador; con errores muestra el informe y «Cargar» no se habilita', async () => {
    const store = new MdmMockStore();
    const imports: PortInstitutionImportRequest[] = [];
    const { user, dialog } = await openUpload({ store, decorateGateway: spying([], imports) });
    const template = within(dialog).getByRole('link', { name: 'Descargar la plantilla' });
    expect(template).toHaveAttribute('download', 'plantilla-puertos-instituciones.csv');
    expect(decodeURIComponent(template.getAttribute('href') ?? '')).toContain(PORT_INSTITUTION_IMPORT_COLUMNS.join(','));
    await user.upload(within(dialog).getByLabelText(/^Archivo CSV/), csv('PEMRI,OPANDINA,,=SUM(A1),', 'PEMRI,APM,,,PEPAI-0012', 'PECHY,TPE,,,'));
    await user.click(within(dialog).getByRole('button', { name: 'Validar' }));
    const report = await within(dialog).findByRole('table', { name: 'Filas con errores' });
    expect(within(dialog).getByText('2 de 3 filas tienen errores. Corrígelas en el archivo y vuelve a validar.')).toBeInTheDocument();
    expect(within(report).getByText('El número GISIS PEPAI-0012 no es del puerto PEMRI.')).toBeInTheDocument();
    expect(within(report).getAllByRole('row').map((row) => within(row).queryAllByRole('cell')[0]?.textContent).filter(Boolean)).toEqual(['Descripción', 'GISIS']);
    const load = within(dialog).getByRole('button', { name: 'Cargar 3 asociaciones' });
    expect(load).toHaveAttribute('aria-disabled', 'true');
    await user.click(load);
    expect(imports.map((request) => request.dryRun)).toEqual([true]);
    expect(store.portInstitutions.has('PECHY-TPE')).toBe(false);
  });

  it('sin errores, «Cargar N asociaciones» crea todas las filas', async () => {
    const store = new MdmMockStore();
    const { user, dialog } = await openUpload({ store });
    await user.upload(within(dialog).getByLabelText(/^Archivo CSV/), csv('PEMRI,OPANDINA,,,PEMRI-0001', 'PECHY,TPE,PECHY-TPE,"Chancay, muelle sur",'));
    await user.click(within(dialog).getByRole('button', { name: 'Validar' }));
    expect(await within(dialog).findByText('Las 2 filas son válidas. Ya puedes cargarlas.')).toBeInTheDocument();
    const load = within(dialog).getByRole('button', { name: 'Cargar 2 asociaciones' });
    // El aviso se pinta en la misma transición que valida; el botón se habilita cuando esa transición termina.
    await waitFor(() => expect(load).not.toHaveAttribute('aria-disabled'));
    await user.click(load);
    expect(await screen.findByText('2 asociaciones cargadas.')).toBeInTheDocument();
    expect(store.portInstitutions.get('PECHY-TPE')).toMatchObject({ description: 'Chancay, muelle sur', isActive: true });
    expect(store.portInstitutions.get('PEMRI-OPANDINA')).toMatchObject({ gisisNumber: 'PEMRI-0001' });
  });

  it('sin archivo se marca el campo; una cabecera distinta llega en el informe y «Cargar» sigue deshabilitado', async () => {
    const { user, dialog } = await openUpload();
    const input = within(dialog).getByLabelText(/^Archivo CSV/);
    await user.click(within(dialog).getByRole('button', { name: 'Validar' }));
    await waitFor(() => expect(input).toHaveAccessibleDescription('Elige el archivo.'));
    await user.upload(input, new File(['unLocode,institution\nPEMRI,APM'], 'otra.csv', { type: 'text/csv' }));
    await user.click(within(dialog).getByRole('button', { name: 'Validar' }));
    const report = await within(dialog).findByRole('table', { name: 'Filas con errores' });
    expect(within(report).getByText(/^La cabecera debe ser exactamente unLocode,institutionCode,code,description,gisisNumber/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cargar 1 asociación' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('más de 1000 filas: el campo lo dice', async () => {
    const { user, dialog } = await openUpload();
    const input = within(dialog).getByLabelText(/^Archivo CSV/);
    await user.upload(input, csv(...Array.from({ length: 1001 }, () => 'PEMRI,APM,,,')));
    await user.click(within(dialog).getByRole('button', { name: 'Validar' }));
    await waitFor(() => expect(input).toHaveAccessibleDescription('El archivo tiene más de 1000 filas: divídelo en varios.'));
  });
});
