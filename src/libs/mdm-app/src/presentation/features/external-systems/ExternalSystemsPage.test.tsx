/* eslint-disable max-lines -- G-1867: 411 líneas al activar el tope de 400 en mdm-app (G-1340); pendiente de partir. */
import { MdmProblemError, type MdmGateway, type MdmProblem } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { codingSystems } from '../../../domain/site-location-form.ts';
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

async function openCatalog(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ ...options, path: '/mdm/external-systems' });
  await screen.findByRole('heading', { level: 1, name: 'Sistemas' });
  await screen.findByText(/\d+ sistemas?/);
  return rendered;
}

const table = () => screen.getByRole('table', { name: /^Sistemas/ });

function rowOf(code: string): HTMLElement {
  const row = within(table())
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

type User = Awaited<ReturnType<typeof openCatalog>>['user'];

async function openRowAction(user: User, name: string, action: 'Editar' | 'Desactivar' | 'Reactivar') {
  await user.click(screen.getByRole('button', { name: `Más acciones del sistema ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

async function openCreate(user: User) {
  await user.click(screen.getByRole('button', { name: 'Nuevo sistema' }));
  const dialog = await screen.findByRole('dialog', { name: 'Nuevo sistema' });
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveFocus());
  return dialog;
}

function problem(
  status: 409 | 422,
  code: 'external_system.code_duplicate' | 'external_system.entry_removed' | 'external_system.object_type_required',
): MdmProblemError {
  const body = { title: 'Rechazado', detail: null, instance: 'prueba', errors: {} };
  // Aserción justificada: el par estado-código se elige del contrato en cada llamada.
  return new MdmProblemError({ ...body, status, code } as MdmProblem, 'prueba');
}

describe('P-MDM-05 Sistemas: consulta (G-564)', () => {
  it('el riel lo lleva; la tabla muestra el ERP sembrado con sus instancias y sin tipos de objeto; el consultor no tiene «Nuevo sistema»', async () => {
    await openCatalog({ role: 'CONSULTOR' });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Sistemas' })).toHaveAttribute('aria-current', 'page');
    expect(within(table()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Procedencia', 'Instancias', 'Estado', 'Acciones']);
    const erp = rowOf('ERP');
    expect(within(erp).getByText('ERP corporativo')).toBeInTheDocument();
    expect(within(erp).getByText('Producción, Producción (mandante 100)')).toBeInTheDocument();
    expect(within(erp).queryByText(/Servicio de venta/)).not.toBeInTheDocument();
    expect(within(erp).getByText('Activo')).toBeInTheDocument();
    expect(within(erp).getByText('Del grupo')).toBeInTheDocument();
    expect(within(rowOf('SIL')).getByText('De la suite')).toBeInTheDocument();
    expect(within(rowOf('SAP')).getByText('De clientes')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo sistema' })).not.toBeInTheDocument();
  });

  it('el consultor solo tiene «Ver unidades que lo usan» (BU-06 con el sistema), que lista las empresas y unidades de hoy', async () => {
    const { user } = await openCatalog({ role: 'CONSULTOR' });
    await user.click(screen.getByRole('button', { name: 'Más acciones del sistema ERP corporativo' }));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Ver unidades que lo usan']);
    await user.click(screen.getByRole('menuitem', { name: 'Ver unidades que lo usan' }));
    const dialog = await screen.findByRole('dialog', { name: 'Unidades de negocio que usan ERP corporativo' });
    const rows = await within(dialog).findAllByRole('row');
    expect(rows.slice(1).map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual(['Depósito (propuesta)', 'Contenedores vacíos (propuesta)', 'Transportes (propuesta)']);
    expect(within(dialog).getAllByRole('link', { name: 'ORG S.A.' })[0]).toHaveAttribute('href', expect.stringContaining('section=business-units'));
  });

  it('quien ve servicios y no organizaciones no tiene «Ver unidades que lo usan» (D-133)', async () => {
    const { user } = await openCatalog({ role: 'RESPONSABLE_MDM', scopes: ['mdm_ver_catalogos_de_partes.view', 'mdm_gestionar_catalogos_de_partes.manage', 'mdm_ver_servicios.view'] });
    await user.click(screen.getByRole('button', { name: 'Más acciones del sistema ERP corporativo' }));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Editar', 'Desactivar']);
  });

  it('por defecto solo los activos; «Mostrar inactivos» incluye los desactivados con su estado en texto', async () => {
    const store = new MdmMockStore();
    for (const system of store.externalSystems.values()) system.isActive = false;
    const { user } = renderMdm({ store, role: 'CONSULTOR', path: '/mdm/external-systems' });
    expect(await screen.findByText('No hay sistemas activos.')).toBeInTheDocument();
    // El contador va en la barra de resultados (UI-SUITE-001 §4.2): sin resultados no se pinta.
    expect(screen.queryByText(/\d+ sistemas?/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(rowOf('ERP')).getByText('Inactivo')).toBeInTheDocument();
    expect(screen.getByText(/\d+ sistemas?/)).toBeInTheDocument();
  });

  it('compact: tarjetas en lugar de tabla', async () => {
    await openCatalog({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = within(screen.getByRole('list', { name: 'Sistemas' })).getAllByRole('listitem');
    expect(cards.some((card) => within(card).queryByText('ERP corporativo') !== null)).toBe(true);
  });

  it('el código de la fila abre su hoja: editar para quien mantiene, detalles de solo lectura para quien consulta', async () => {
    const owner = await openCatalog({ role: 'RESPONSABLE_MDM' });
    await owner.user.click(within(rowOf('ERP')).getByRole('button', { name: 'ERP' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' })).toBeInTheDocument();
    owner.unmount();

    const consultant = await openCatalog({ role: 'CONSULTOR' });
    await consultant.user.click(within(rowOf('ERP')).getByRole('button', { name: 'ERP' }));
    const details = await screen.findByRole('dialog', { name: 'Sistema ERP corporativo' });
    expect(within(details).getByText('Código')).toBeInTheDocument();
    expect(within(details).getByText('Del grupo')).toBeInTheDocument();
    expect(within(details).getByText('Producción, Producción (mandante 100)')).toBeInTheDocument();
    expect(within(details).getByText('Activo')).toBeInTheDocument();
    expect(within(details).getByText('Admite referencias externas')).toBeInTheDocument();
    expect(within(details).getByText('Empresa, Sede, Servicio de venta, Sucursal, Cliente, Servicio de compra')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(rowOf('ERP')).getByRole('button', { name: 'ERP' })).toHaveFocus());
  });
});

describe('P-MDM-05 Sistemas: identificador (API-MDM-002 0.25.0, ADR-0296 D4)', () => {
  it('cada sistema muestra su identificador completo, en la tabla y en las tarjetas', async () => {
    const store = new MdmMockStore();
    const erp = store.externalSystems.get('ERP');
    if (erp === undefined) throw new Error('ERP está sembrado');
    const first = await openCatalog({ store });
    expect(within(rowOf('ERP')).getByText(erp.id)).toBeInTheDocument();
    expect(within(rowOf('ERP')).getByText(/^Identificador/)).toBeInTheDocument();
    first.unmount();
    await openCatalog({ store, width: WIDTHS.compact });
    const card = screen.getByText('ERP corporativo').closest('li');
    if (card === null) throw new Error('Sin tarjeta del ERP');
    expect(within(card).getByText('Identificador')).toBeInTheDocument();
    expect(within(card).getByText(erp.id)).toBeInTheDocument();
  });

  it('un servidor que aún no lo publica no rompe la pantalla: el sistema sale sin identificador', async () => {
    await openCatalog({
      decorateGateway: (base) =>
        overrideGateway(base, { listExternalSystems: async (filter, options) => ({ items: (await base.listExternalSystems(filter, options)).items.map((system) => ({ ...system, id: null })) }) }),
    });
    expect(within(rowOf('ERP')).queryByText(/^Identificador/)).not.toBeInTheDocument();
  });
});

describe('P-MDM-05 Sistemas: procedencia y referencias (PROP-MDM-006 §9.3, DA-18)', () => {
  const codesInTable = () =>
    within(table())
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0]?.textContent);

  it('la lista trae los diez de la suite, el ERP del grupo y el SAP de clientes; el filtro de procedencia los separa', async () => {
    const { user } = await openCatalog({ role: 'CONSULTOR' });
    expect(codesInTable()).toEqual(['CMS', 'CNS', 'DT', 'ERP', 'MDM', 'SAP', 'SIL', 'TMS', 'UMS', 'WMS', 'XMS', 'YMS']);
    expect(screen.getByText('12 sistemas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Procedencia' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Del grupo' }));
    expect(codesInTable()).toEqual(['ERP']);

    await user.click(screen.getByRole('button', { name: /Procedencia/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'De clientes' }));
    expect(codesInTable()).toEqual(['SAP']);

    await user.click(screen.getByRole('button', { name: /Procedencia/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'De la suite' }));
    expect(screen.getByText('10 sistemas')).toBeInTheDocument();
  });

  it('una procedencia sin sistemas lo dice, distinto de «no hay sistemas activos»', async () => {
    const store = new MdmMockStore();
    store.externalSystems.delete('SAP');
    const { user } = await openCatalog({ store, role: 'CONSULTOR' });
    await user.click(screen.getByRole('button', { name: 'Procedencia' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'De clientes' }));
    expect(screen.getByText('No hay sistemas con esta procedencia.')).toBeInTheDocument();
  });

  it('el alta llega en «De clientes» (falla cerrado) y manda la procedencia, sin referencias externas si no se marcan', async () => {
    const created = vi.fn<(request: unknown) => void>();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createExternalSystem: (request) => (created(request), base.createExternalSystem(request)) });
    const { user, store } = await openCatalog({ decorateGateway, role: 'RESPONSABLE_MDM' });
    const dialog = await openCreate(user);
    expect(within(dialog).getByRole('radio', { name: /^De clientes/ })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Admite referencias externas' })).not.toBeChecked();
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'erp2');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'ERP de la filial');
    await user.click(within(dialog).getByRole('radio', { name: /^Del grupo/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await screen.findByText('Sistema ERP2 creado.');
    expect(created).toHaveBeenCalledWith(expect.objectContaining({ origin: 'GROUP', acceptsReferences: false, objectTypes: [] }));
    expect(store.externalSystems.get('ERP2')).toMatchObject({ origin: 'GROUP', acceptsReferences: false, objectTypes: [] });
  });

  it('«De la suite» solo con una sigla de la suite; no pide tipos de objeto', async () => {
    const create = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createExternalSystem: (request) => (create(), base.createExternalSystem(request)) });
    const { user } = await openCatalog({ decorateGateway });
    const dialog = await openCreate(user);
    await user.click(within(dialog).getByRole('radio', { name: /^De la suite/ }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'almacen');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Almacén');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: /Solo un sistema con sigla de la suite/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: /tipo de objeto activo/ })).not.toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('la edición: «De la suite» no cambia; uno del grupo pasa a clientes con aviso', async () => {
    const { user, store } = await openCatalog({ role: 'RESPONSABLE_MDM' });
    await openRowAction(user, 'Sistema de Usuarios', 'Editar');
    const edit = await screen.findByRole('dialog', { name: 'Editar el sistema Sistema de Usuarios' });
    expect(within(edit).getByText('Procedencia: De la suite. No se puede cambiar.')).toBeInTheDocument();
    expect(within(edit).queryByRole('radio')).not.toBeInTheDocument();
    await user.click(within(edit).getByRole('button', { name: 'Cancelar' }));

    await openRowAction(user, 'ERP corporativo', 'Editar');
    const erp = await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' });
    expect(within(erp).queryByRole('radio', { name: /^De la suite/ })).not.toBeInTheDocument();
    await user.click(within(erp).getByRole('radio', { name: /^De clientes/ }));
    expect(within(erp).getByText(/las unidades de negocio que ya lo usan lo conservan/)).toBeInTheDocument();
    await user.click(within(erp).getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Cambios guardados.');
    expect(store.externalSystems.get('ERP')).toMatchObject({ origin: 'CUSTOMER' });
  });
});

describe('P-MDM-05: alta', () => {
  it('normaliza el código, crea el sistema con instancias y sin tipos de objeto, avisa y devuelve el foco al botón', async () => {
    const { user, store } = await openCatalog();
    const dialog = await openCreate(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'mi wms');
    expect(within(dialog).getByText('Se guardará como MI_WMS. No se puede cambiar después.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Almacén Callao');
    await user.click(within(dialog).getByRole('button', { name: 'Agregar instancia' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Código de la instancia 1 (obligatorio)' }), 'prd-100');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre de la instancia 1 (obligatorio)' }), 'Producción Callao');
    expect(within(dialog).queryByRole('button', { name: 'Agregar tipo de objeto' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));

    expect(await screen.findByText('Sistema MI_WMS creado.')).toBeInTheDocument();
    expect(store.externalSystems.get('MI_WMS')).toMatchObject({
      name: 'Almacén Callao',
      description: null,
      instances: [{ code: 'PRD-100', name: 'Producción Callao', isActive: true }],
      objectTypes: [],
      acceptsReferences: false,
      isActive: true,
      version: 1,
    });
    expect(await within(table()).findByText('MI_WMS')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nuevo sistema' })).toHaveFocus());
  });

  it('valida antes de enviar: obligatorios, formato, código ya usado y códigos repetidos en la lista', async () => {
    const create = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createExternalSystem: (request) => (create(), base.createExternalSystem(request)) });
    const { user } = await openCatalog({ decorateGateway });
    const dialog = await openCreate(user);
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: 'Escribe un código.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe el nombre.' })).toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'erp');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Otro');
    await user.click(within(dialog).getByRole('button', { name: 'Agregar instancia' }));
    await user.click(within(dialog).getByRole('button', { name: 'Agregar instancia' }));
    for (const position of [1, 2]) {
      await user.type(within(dialog).getByRole('textbox', { name: `Código de la instancia ${position} (obligatorio)` }), 'qas');
      await user.type(within(dialog).getByRole('textbox', { name: `Nombre de la instancia ${position} (obligatorio)` }), 'Calidad');
    }
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: 'Ya existe un sistema con este código, aunque esté desactivado. Usa otro código.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Este código ya está en la lista. Usa otro.' })).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('una instancia nueva se puede quitar antes de guardar', async () => {
    const { user } = await openCatalog();
    const dialog = await openCreate(user);
    await user.click(within(dialog).getByRole('button', { name: 'Agregar instancia' }));
    expect(within(dialog).getByRole('textbox', { name: 'Código de la instancia 1 (obligatorio)' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Quitar la instancia 1' }));
    expect(within(dialog).queryByRole('textbox', { name: /Código de la instancia 1/ })).not.toBeInTheDocument();
  });

  it('409 external_system.code_duplicate del servidor: error en el código y borrador intacto; 403: aviso sin campo', async () => {
    let next: MdmProblemError = problem(409, 'external_system.code_duplicate');
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createExternalSystem: () => Promise.reject(next) });
    const { user, store } = await openCatalog({ decorateGateway });
    const dialog = await openCreate(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'TRANSPORTE');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Almacén');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: /^Ya existe un sistema con este código, aunque esté desactivado/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' })).toHaveValue('Almacén');

    next = forbiddenError();
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('No tienes permiso para esta acción.'));
    expect(store.externalSystems.has('TRANSPORTE')).toBe(false);
  });
});

describe('P-MDM-05: edición', () => {
  it('el código no se edita; lo existente no se quita (solo se desactiva); agrega una instancia y conserva los tipos de objeto', async () => {
    const change = vi.fn<(version: number) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        changeExternalSystem: (code, request, ifMatch) => {
          change(ifMatch);
          return base.changeExternalSystem(code, request, ifMatch);
        },
      });
    const { user, store } = await openCatalog({ decorateGateway, role: 'RESPONSABLE_MDM' });
    await openRowAction(user, 'ERP corporativo', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' });
    expect(within(dialog).queryByRole('textbox', { name: 'Código (obligatorio)' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Código: ERP. No se puede cambiar.')).toBeInTheDocument();
    expect(within(dialog).getByText('Instancia PROD')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Quitar la instancia 1' })).not.toBeInTheDocument();
    expect(within(dialog).getAllByText('Lo que ya existe no se quita: se desactiva.')).toHaveLength(2);
    expect(within(dialog).getByText('Tipo de objeto COMPANY')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Quitar el tipo de objeto 1' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Admite referencias externas' })).toBeChecked();
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' })).toHaveFocus());

    await user.click(within(dialog).getByRole('button', { name: 'Agregar instancia' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Código de la instancia 3 (obligatorio)' }), 'qas');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre de la instancia 3 (obligatorio)' }), 'Calidad');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(change).toHaveBeenCalledWith(1);
    // Lo que no se toca vuelve tal como estaba (C-11 no deja quitar tipos de objeto).
    expect(store.externalSystems.get('ERP')).toMatchObject({
      version: 2,
      acceptsReferences: true,
      instances: [
        { code: 'PROD', name: 'Producción', isActive: true },
        { code: 'PRD-100', name: 'Producción (mandante 100)', isActive: true },
        { code: 'QAS', name: 'Calidad', isActive: true },
      ],
      objectTypes: [
        { code: 'COMPANY', name: 'Empresa', isActive: true, appliesTo: ['PARTY'] },
        { code: 'ESTABLISHMENT', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT'] },
        { code: 'SALES_SERVICE', name: 'Servicio de venta', isActive: true, appliesTo: ['SERVICE'] },
        { code: 'BRANCH', name: 'Sucursal', isActive: true, appliesTo: ['ESTABLISHMENT'] },
        { code: 'CUSTOMER', name: 'Cliente', isActive: true, appliesTo: ['PARTY'] },
        { code: 'PURCHASE_SERVICE', name: 'Servicio de compra', isActive: true, appliesTo: ['SERVICE'] },
      ],
    });
    expect(await within(rowOf('ERP')).findByText('Producción, Producción (mandante 100), Calidad')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Más acciones del sistema ERP corporativo' })).toHaveFocus());
  });

  it('412: conserva el borrador, «Recargar y revisar» y guarda sobre la versión nueva', async () => {
    const store = new MdmMockStore();
    const { user } = await openCatalog({ store });
    await openRowAction(user, 'ERP corporativo', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' });
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'ERP de Organización');
    const erp = store.externalSystems.get('ERP');
    if (erp !== undefined) erp.version += 1;
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió este sistema mientras editabas. Tus cambios siguen aquí.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    expect(name).toHaveValue('ERP de Organización');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.externalSystems.get('ERP')).toMatchObject({ name: 'ERP de Organización', version: 3 });
  });

  it('422 external_system.entry_removed del servidor: aviso con «Recargar» y el borrador intacto', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { changeExternalSystem: () => Promise.reject(problem(422, 'external_system.entry_removed')) });
    const { user } = await openCatalog({ decorateGateway });
    await openRowAction(user, 'ERP corporativo', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' });
    await user.click(within(dialog).getByRole('button', { name: 'Agregar instancia' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    // Una instancia nueva sin código ni nombre ni siquiera sale: la validación local la detiene.
    expect(await within(dialog).findByRole('link', { name: 'Escribe el código.' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Quitar la instancia 3' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No se puede quitar una instancia ni un tipo de objeto que ya existen');
  });
});

describe('P-MDM-05: sistemas que dan códigos (D-107, G-751)', () => {
  it('al marcar «Admite referencias externas» pide un tipo de objeto, y el sistema creado sirve para dar códigos a un sitio', async () => {
    const created = vi.fn<(request: unknown) => void>();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createExternalSystem: (request) => (created(request), base.createExternalSystem(request)) });
    const { user, store } = await openCatalog({ decorateGateway });
    const dialog = await openCreate(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'erp_filial');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'ERP de la filial');
    expect(within(dialog).queryByRole('button', { name: 'Agregar tipo de objeto' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Admite referencias externas' }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: /necesita al menos un tipo de objeto activo/ })).toBeInTheDocument();
    expect(created).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Agregar tipo de objeto' }));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Código del tipo de objeto 1 (obligatorio)' }), 'centro');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre del tipo de objeto 1 (obligatorio)' }), 'Centro');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Sede' }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));

    expect(await screen.findByText('Sistema ERP_FILIAL creado.')).toBeInTheDocument();
    expect(store.externalSystems.get('ERP_FILIAL')).toMatchObject({
      acceptsReferences: true,
      objectTypes: [{ code: 'CENTRO', name: 'Centro', isActive: true, appliesTo: ['ESTABLISHMENT'] }],
    });
    expect(codingSystems([...store.externalSystems.values()]).map((system) => system.name)).toContain('ERP de la filial');
  });

  it('desmarcarla quita la exigencia; los tipos que el sistema ya tenía siguen a la vista', async () => {
    const { user, store } = await openCatalog();
    await openRowAction(user, 'ERP corporativo', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Admite referencias externas' }));
    expect(within(dialog).getByText('Tipo de objeto COMPANY')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.externalSystems.get('ERP')).toMatchObject({ acceptsReferences: false });
    expect(store.externalSystems.get('ERP')?.objectTypes).toHaveLength(6);
  });

  it('si el servidor exige un tipo de objeto, el error va en su lista', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { changeExternalSystem: () => Promise.reject(problem(422, 'external_system.object_type_required')) });
    const { user } = await openCatalog({ decorateGateway });
    await openRowAction(user, 'ERP corporativo', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el sistema ERP corporativo' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('link', { name: /Agrega uno o desmarca «Admite referencias externas»/ })).toBeInTheDocument();
  });
});

describe('P-MDM-05: desactivar y reactivar', () => {
  it('desactivar explica que las referencias existentes se conservan; reactivar lo devuelve al catálogo', async () => {
    const { user, store } = await openCatalog();
    await openRowAction(user, 'ERP corporativo', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el sistema ERP corporativo?' });
    expect(within(confirm).getByText(/Las referencias que ya lo usan se conservan/)).toBeInTheDocument();
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Sistema ERP corporativo desactivado.')).toBeInTheDocument();
    expect(store.externalSystems.get('ERP')).toMatchObject({ isActive: false, version: 2 });
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Sistemas' })).toHaveFocus());

    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(rowOf('ERP')).getByText('Inactivo')).toBeInTheDocument();
    await openRowAction(user, 'ERP corporativo', 'Reactivar');
    const reactivate = await screen.findByRole('dialog', { name: '¿Reactivar el sistema ERP corporativo?' });
    await user.click(within(reactivate).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Sistema ERP corporativo reactivado.')).toBeInTheDocument();
    expect(await within(rowOf('ERP')).findByText('Activo')).toBeInTheDocument();
  });

  it('412 al desactivar: aviso de conflicto sin desactivar', async () => {
    const store = new MdmMockStore();
    const { user } = await openCatalog({ store });
    await openRowAction(user, 'ERP corporativo', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el sistema ERP corporativo?' });
    const erp = store.externalSystems.get('ERP');
    if (erp !== undefined) erp.version += 1;
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('Otra persona cambió este sistema mientras lo veías.');
    expect(store.externalSystems.get('ERP')?.isActive).toBe(true);
  });
});
