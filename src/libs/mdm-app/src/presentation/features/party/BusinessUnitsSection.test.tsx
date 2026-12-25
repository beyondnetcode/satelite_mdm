import type { MdmGateway, MdmRole } from '@mdm/contracts';
import { MdmMockStore, ORG_PARTY_ID } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { endGroupRole, forbiddenError, openPartySection, PARTY_PAGE_PRELOAD_TIMEOUT, preloadPartyPage, type OpenPartyOptions } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});
beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);

/** Pestaña «Unidades de negocio» de la ficha (PROP-MDM-006 §9.1 y §9.2, DA-11). */

const OWNER: MdmRole = 'RESPONSABLE_MDM';
const openUnits = (code: string, options: Omit<OpenPartyOptions, 'section'> = {}) => openPartySection(code, { role: OWNER, ...options, section: 'unidades-negocio' });

type User = Awaited<ReturnType<typeof openUnits>>['user'];

const tabs = () => within(screen.getByRole('tablist', { name: 'Secciones del socio de negocio' }));

function roleOf(store: MdmMockStore, code: string) {
  const party = [...store.parties.values()].find((item) => item.code === code);
  const role = party?.roles.find((item) => item.roleTypeCode === 'INTERNAL_COMPANY');
  if (role === undefined) throw new Error(`${code} es empresa del grupo en la semilla`);
  return role;
}

async function rowOf(name: string): Promise<HTMLElement> {
  const header = await screen.findByRole('rowheader', { name: new RegExp(`^${name}`) });
  const row = header.closest('tr');
  if (row === null) throw new Error(`Sin fila para ${name}`);
  return row;
}

async function openAssign(user: User) {
  await user.click(screen.getByRole('button', { name: 'Asignar unidad de negocio' }));
  return screen.findByRole('dialog', { name: 'Asignar unidad de negocio' });
}

async function chooseUnit(user: User, dialog: HTMLElement, name: string) {
  await user.click(within(dialog).getByRole('combobox', { name: /Unidad de negocio/ }));
  await user.click(await within(dialog).findByRole('option', { name }));
}

async function toggleSystems(user: User, dialog: HTMLElement, names: readonly RegExp[]) {
  await user.click(within(dialog).getByRole('button', { name: /Sistemas que usa/ }));
  for (const name of names) await user.click(within(dialog).getByRole('checkbox', { name }));
  await user.keyboard('{Escape}');
}

describe('Ficha: cuándo se ve la pestaña «Unidades de negocio» (DA-11)', () => {
  it('con el rol Empresa del grupo vigente va tras «Roles», con el contador de las vigentes, y muestra la tabla plana', async () => {
    await openUnits('ORG');
    const labels = tabs()
      .getAllByRole('tab')
      .map((tab) => tab.textContent);
    expect(labels.indexOf('Unidades de negocio (2)')).toBe(labels.findIndex((label) => label.startsWith('Roles')) + 1);
    const table = await screen.findByRole('table', { name: /^Unidades de negocio de ORG/ });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Unidad', 'Sistemas', 'Vigencia', 'Estado', 'Servicios', 'Acciones']);
    const depot = await rowOf('Depósito');
    expect(within(depot).getByText('WMS')).toBeInTheDocument();
    expect(within(depot).getByText('ERP · PROD')).toBeInTheDocument();
    expect(within(depot).getByText('Vigente')).toBeInTheDocument();
    expect(within(depot).getByText('Desde 01/03/2024')).toBeInTheDocument();
  });

  it('sin el rol ni historia no existe; un enlace a la pestaña cae en «Datos generales» con un aviso', async () => {
    await openUnits('ACME');
    expect(tabs().queryByRole('tab', { name: /Unidades de negocio/ })).not.toBeInTheDocument();
    expect(tabs().getByRole('tab', { name: 'Datos generales' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText(/no tiene unidades de negocio: solo las tienen las empresas del grupo/)).toBeInTheDocument();
  });

  it('con el rol terminado pero con historia: solo lectura, aviso neutro, sin «Asignar» ni acciones', async () => {
    const store = new MdmMockStore();
    await endGroupRole(store, 'UNILOG', '2025-04-30');
    const { user } = await openUnits('UNILOG', { store });
    expect(tabs().getByRole('tab', { name: 'Unidades de negocio (0)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Este socio de negocio ya no es empresa del grupo. Sus unidades de negocio se muestran como historia.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Asignar unidad de negocio' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Historia' }));
    const empty = await rowOf('Contenedores vacíos');
    expect(within(empty).getByText('Terminada')).toBeInTheDocument();
    expect(within(empty).getByText('01/03/2024 – 30/04/2025')).toBeInTheDocument();
    expect(within(empty).getByText('CNS')).toBeInTheDocument();
    expect(within(empty).queryByRole('button', { name: /Acciones de la unidad/ })).not.toBeInTheDocument();
  });

  it('con el rol suspendido: aviso, «Asignar» deshabilitado con su motivo y las unidades no efectivas', async () => {
    const store = new MdmMockStore();
    roleOf(store, 'ORG').status = 'Suspended';
    await openUnits('ORG', { store });
    expect(await screen.findByText(/El rol Empresa del grupo está suspendido: sus unidades no están efectivas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Asignar unidad de negocio' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('No disponible mientras el rol Empresa del grupo esté suspendido.')).toBeInTheDocument();
    expect(within(await rowOf('Depósito')).getByText('No efectiva')).toBeInTheDocument();
    // Terminar y editar siguen disponibles (§3.8).
    expect(screen.getByRole('button', { name: 'Acciones de la unidad Depósito (propuesta)' })).toBeInTheDocument();
  });

  it('el consultor ve la pestaña en solo lectura', async () => {
    await openUnits('ORG', { role: 'CONSULTOR' });
    await rowOf('Depósito');
    expect(screen.queryByRole('button', { name: 'Asignar unidad de negocio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acciones de la unidad/ })).not.toBeInTheDocument();
  });

  it('el filtro va por estado derivado: «Programadas» de la empresa con una futura; «Vigentes» vacía invita a ver todas', async () => {
    const { user } = await openUnits('UNILOG');
    expect(await screen.findByText('No hay unidades de negocio vigentes.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Programadas' }));
    expect(within(await rowOf('Depósito')).getByText('Programada')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Vigentes' }));
    await user.click(await screen.findByRole('button', { name: 'Ver todas' }));
    expect(screen.getByRole('tab', { name: 'Todas' })).toHaveAttribute('aria-selected', 'true');
  });

  it('compact: tarjetas en lugar de tabla', async () => {
    await openUnits('ORG', { width: WIDTHS.compact });
    expect(await screen.findByRole('list', { name: /^Unidades de negocio de ORG/ })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /^Unidades de negocio/ })).not.toBeInTheDocument();
  });
});

describe('BU-UC-02: asignar una unidad con sus sistemas (D-MDM-20)', () => {
  it('asigna Transportes con TMS y el ERP del grupo en PRD-100; SAP (de clientes) no se ofrece', async () => {
    const assign = vi.fn<(ifMatch: number) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        assignBusinessUnit: (partyId, request, ifMatch) => {
          assign(ifMatch);
          return base.assignBusinessUnit(partyId, request, ifMatch);
        },
      });
    const store = new MdmMockStore();
    const { user } = await openUnits('ORG', { store, decorateGateway });
    const dialog = await openAssign(user);
    expect(within(dialog).getByText('ORG S.A. · Empresa del grupo desde 01/01/1978')).toBeInTheDocument();
    await chooseUnit(user, dialog, 'Transportes (propuesta)');
    await user.click(within(dialog).getByRole('button', { name: /Sistemas que usa/ }));
    const panel = within(dialog).getByRole('group', { name: 'Sistemas que usa' });
    expect(within(panel).queryByRole('checkbox', { name: /^SAP/ })).not.toBeInTheDocument();
    expect(within(panel).getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toContain('ERP · ERP corporativo (del grupo)');
    await user.click(within(panel).getByRole('checkbox', { name: /^TMS/ }));
    await user.click(within(panel).getByRole('checkbox', { name: /^ERP/ }));
    await user.keyboard('{Escape}');
    await user.selectOptions(await within(dialog).findByRole('combobox', { name: 'Instancia de ERP (opcional)' }), 'PRD-100');
    await user.click(within(dialog).getByRole('button', { name: 'Asignar' }));

    expect(await screen.findByText('Unidad Transportes (propuesta) asignada.')).toBeInTheDocument();
    expect(assign).toHaveBeenCalledWith(7);
    const created = [...store.businessUnitAssignments.values()].find((item) => item.partyId === ORG_PARTY_ID && item.businessUnitCode === 'TRANSPORT');
    expect(created?.systems.map((system) => `${system.systemCode}:${system.systemInstanceCode ?? '-'}`)).toEqual(['TMS:-', 'ERP:PRD-100']);
    const row = await rowOf('Transportes');
    expect(within(row).getByText('ERP · PRD-100')).toBeInTheDocument();
  });

  it('valida antes de enviar: unidad obligatoria y, con un rol con «hasta», el «hasta» de la unidad dentro de él', async () => {
    const assign = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { assignBusinessUnit: (...args) => (assign(), base.assignBusinessUnit(...args)) });
    const store = new MdmMockStore();
    roleOf(store, 'ORG').validTo = '2027-12-31';
    const { user } = await openUnits('ORG', { store, decorateGateway });
    const dialog = await openAssign(user);
    // «Hasta» llega precargado con el del rol; vaciarlo lo pide.
    const until = within(dialog).getByRole('textbox', { name: /^Hasta/ });
    expect(until).toHaveValue('31/12/2027');
    await user.clear(until);
    await user.click(within(dialog).getByRole('button', { name: 'Asignar' }));
    expect(await within(dialog).findByRole('link', { name: 'Elige la unidad de negocio.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe la fecha de fin: el rol Empresa del grupo termina el 31/12/2027.' })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('una unidad que ya tiene en esas fechas no se ofrece (sin solape, INV-PTY-28)', async () => {
    const { user } = await openUnits('ORG');
    const dialog = await openAssign(user);
    await user.click(within(dialog).getByRole('combobox', { name: /Unidad de negocio/ }));
    const options = (await within(dialog).findAllByRole('option')).map((option) => option.textContent);
    expect(options).toContain('Transportes (propuesta)');
    expect(options).not.toContain('Depósito (propuesta)');
  });

  it('el 409 overlap del servidor va en el campo de la unidad, con el borrador intacto', async () => {
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, { assignBusinessUnit: (partyId, request, ifMatch) => base.assignBusinessUnit(partyId, { ...request, businessUnitCode: 'DEPOT' }, ifMatch) });
    const { user } = await openUnits('ORG', { decorateGateway });
    const dialog = await openAssign(user);
    await chooseUnit(user, dialog, 'Transportes (propuesta)');
    await user.click(within(dialog).getByRole('button', { name: 'Asignar' }));
    expect(await within(dialog).findByRole('link', { name: /^La empresa ya tiene esta unidad de negocio en esas fechas/ })).toBeInTheDocument();
  });

  it('sin unidades activas en el catálogo lo dice y enlaza con «Unidades de negocio»', async () => {
    const store = new MdmMockStore();
    for (const unit of store.businessUnits.values()) unit.isActive = false;
    const { user } = await openUnits('ORG', { store });
    const dialog = await openAssign(user);
    expect(await within(dialog).findByText(/No hay unidades de negocio activas en el catálogo/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Ir a Unidades de negocio' })).toHaveAttribute('href', '/mdm/unidades-de-negocio');
  });
});

describe('BU-UC-03 y BU-UC-04: editar y terminar una asignación (D-MDM-21, D-MDM-22)', () => {
  async function rowAction(user: User, unit: string, action: 'Editar' | 'Terminar') {
    await user.click(await screen.findByRole('button', { name: `Acciones de la unidad ${unit}` }));
    await user.click(screen.getByRole('menuitem', { name: action }));
  }

  it('editar: unidad y «Desde» de solo lectura; quitar WMS y añadir YMS conserva la historia con la fecha de los cambios', async () => {
    const store = new MdmMockStore();
    const { user } = await openUnits('ORG', { store });
    await rowAction(user, 'Depósito (propuesta)', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar Depósito (propuesta)' });
    expect(within(dialog).getByText('Depósito (propuesta) (DEPOT)')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /Unidad de negocio/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /Fecha de los cambios de sistemas/ })).toBeInTheDocument();
    await toggleSystems(user, dialog, [/^WMS/, /^YMS/]);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    const depot = [...store.businessUnitAssignments.values()].find((item) => item.partyId === ORG_PARTY_ID && item.businessUnitCode === 'DEPOT');
    expect(depot?.systems.map((system) => `${system.systemCode}:${system.status}`).toSorted()).toEqual(['ERP:InUse', 'SIL:InUse', 'WMS:Removed', 'YMS:InUse']);
  });

  it('un sistema en uso que pasó a clientes se conserva con aviso en la hoja', async () => {
    const store = new MdmMockStore();
    const erp = store.externalSystems.get('ERP');
    if (erp !== undefined) erp.origin = 'CUSTOMER';
    const { user } = await openUnits('ORG', { store });
    await rowAction(user, 'Depósito (propuesta)', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar Depósito (propuesta)' });
    expect(await within(dialog).findByText(/ERP está inactivo o pasó a ser de clientes: se conserva/)).toBeInTheDocument();
  });

  it('terminar: confirmación terminal con «Termina el» y motivo; la unidad pasa a la historia y sus sistemas también', async () => {
    const store = new MdmMockStore();
    const { user } = await openUnits('ORG', { store });
    await rowAction(user, 'Contenedores vacíos (propuesta)', 'Terminar');
    const confirm = await screen.findByRole('dialog', { name: '¿Terminar Contenedores vacíos (propuesta) en ORG S.A.?' });
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    expect(within(confirm).getByText(/No se puede reactivar: para volver a operarla, asígnala de nuevo/)).toBeInTheDocument();
    await user.type(within(confirm).getByRole('textbox', { name: /Motivo/ }), 'Cierre del depósito de vacíos');
    await user.click(within(confirm).getByRole('button', { name: 'Terminar' }));
    expect(await screen.findByText('Unidad Contenedores vacíos (propuesta) terminada.')).toBeInTheDocument();
    const ended = [...store.businessUnitAssignments.values()].find((item) => item.partyId === ORG_PARTY_ID && item.businessUnitCode === 'EMPTY_CONTAINERS');
    expect(ended).toMatchObject({ status: 'Ended' });
    expect(ended?.systems.every((system) => system.status === 'Removed')).toBe(true);
  });
});

describe('BU-UC-09 y BU-UC-10: el rol habilitante y sus unidades', () => {
  it('terminar el rol Empresa del grupo avisa que terminará también sus unidades', async () => {
    const { user } = await openPartySection('ORG', { role: OWNER, section: 'roles' });
    await user.click(await screen.findByRole('button', { name: /Más acciones del rol Empresa del grupo/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Terminar' }));
    const confirm = await screen.findByRole('dialog', { name: '¿Terminar el rol Empresa del grupo?' });
    expect(within(confirm).getByText('Se terminarán también sus 2 unidades de negocio: Depósito (propuesta), Contenedores vacíos (propuesta).')).toBeInTheDocument();
  });

  it('tras renovar el rol, ofrece volver a asignar las unidades del anterior con sus sistemas precargados', async () => {
    const store = new MdmMockStore();
    await endGroupRole(store, 'UNILOG', '2025-04-30');
    const party = [...store.parties.values()].find((item) => item.code === 'UNILOG');
    party?.roles.push({ roleId: store.newId(), roleTypeCode: 'INTERNAL_COMPANY', status: 'Active', validFrom: '2026-01-01', validTo: null });
    const { user } = await openUnits('UNILOG', { store });
    await user.click(await screen.findByRole('button', { name: 'Volver a asignar Depósito (propuesta)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Asignar unidad de negocio' });
    expect(within(dialog).getByRole('combobox', { name: /Unidad de negocio/ })).toHaveValue('Depósito (propuesta)');
    expect(within(dialog).getByRole('button', { name: /Sistemas que usa/ })).toHaveTextContent(/WMS/);
  });
});

describe('Servicios habilitados por unidad (API-MDM-004 0.12.0 S-28, ADR-0296 D1.3)', () => {
  it('no consulta al abrir la pestaña (ADR-0283); «Ver servicios» los pide con la empresa y la unidad y los lista por uso, sin enlace', async () => {
    const search = vi.fn<(query: Parameters<MdmGateway['searchServiceUsageAssignments']>[0]) => void>();
    const { user, partyId } = await openUnits('ORG', {
      decorateGateway: (base) =>
        overrideGateway(base, {
          searchServiceUsageAssignments: (query, options) => {
            search(query);
            return base.searchServiceUsageAssignments(query, options);
          },
        }),
    });
    const depot = await rowOf('Depósito');
    expect(search).not.toHaveBeenCalled();
    const toggle = within(depot).getByRole('button', { name: 'Ver servicios de Depósito (propuesta)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const region = await screen.findByRole('region', { name: 'Servicios habilitados en Depósito (propuesta)' });
    const sales = within(region).getByRole('list', { name: 'Servicios de venta de Depósito (propuesta)' });
    expect(within(sales).queryAllByRole('link')).toHaveLength(0);
    expect(within(sales).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['AGEN-ADUANA-EXP', 'ALM-DIA', 'ALM-M3', 'MOV-CARGA-ALM']);
    const purchases = within(region).getByRole('list', { name: 'Servicios de compra de Depósito (propuesta)' });
    // La compra terminada de AGEN-ADUANA-EXP no se lista como habilitada.
    expect(within(purchases).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['ALM-M3', 'CUADRILLA-HORA', 'MOV-CARGA-ALM']);
    expect(within(region).queryByRole('button', { name: /Asociar|Terminar|Editar/ })).not.toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]?.[0]).toMatchObject({ partyId, businessUnitCode: 'DEPOT', limit: 200, cursor: null });
  });

  it('una unidad sin servicios lo dice por uso; lo terminado no se lista como habilitado', async () => {
    // Toda unidad de la semilla tiene servicios: la respuesta vacía se simula.
    const empty = await openUnits('ORG', {
      decorateGateway: (base) => overrideGateway(base, { searchServiceUsageAssignments: () => Promise.resolve({ items: [], nextCursor: null, hasMore: false }) }),
    });
    await empty.user.click(within(await rowOf('Depósito')).getByRole('button', { name: 'Ver servicios de Depósito (propuesta)' }));
    const scheduled = await screen.findByRole('region', { name: 'Servicios habilitados en Depósito (propuesta)' });
    expect(within(scheduled).getByText('Ningún servicio de venta habilitado.')).toBeInTheDocument();
    expect(within(scheduled).getByText('Ningún servicio de compra habilitado.')).toBeInTheDocument();
    cleanup();
    // ORG · Contenedores vacíos: la venta terminada de AGEN-ADUANA-IMP no sale; las vigentes sí y la programada, con su «desde».
    const { user } = await openUnits('ORG');
    await user.click(within(await rowOf('Contenedores vacíos')).getByRole('button', { name: 'Ver servicios de Contenedores vacíos (propuesta)' }));
    const region = await screen.findByRole('region', { name: 'Servicios habilitados en Contenedores vacíos (propuesta)' });
    const sales = within(region).getByRole('list', { name: 'Servicios de venta de Contenedores vacíos (propuesta)' });
    expect(within(sales).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['AGEN-MARITIMO', 'EMISION-BLdesde 01/12/2027', 'MOV-PATIO-VACIO', 'REPARACION-CNT']);
    expect(within(region).queryByText('AGEN-ADUANA-IMP')).not.toBeInTheDocument();
  });

  it('no abre la ficha ni ofrece asociar o terminar', async () => {
    const { user } = await openUnits('ORG');
    await user.click(within(await rowOf('Depósito')).getByRole('button', { name: 'Ver servicios de Depósito (propuesta)' }));
    const region = await screen.findByRole('region', { name: 'Servicios habilitados en Depósito (propuesta)' });
    expect(within(region).queryAllByRole('link')).toHaveLength(0);
    expect(within(region).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'ALM-DIA' })).not.toBeInTheDocument();
  });

  it('un error al leerlos se queda en la unidad', async () => {
    const { user } = await openUnits('ORG', { decorateGateway: (base) => overrideGateway(base, { searchServiceUsageAssignments: () => Promise.reject(forbiddenError()) }) });
    await user.click(within(await rowOf('Depósito')).getByRole('button', { name: 'Ver servicios de Depósito (propuesta)' }));
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /^Unidades de negocio de ORG/ })).toBeInTheDocument();
  });
});

describe('El código de la unidad abre su hoja (patrón de la suite)', () => {
  it('quien edita abre la hoja de edición; quien consulta, la de detalles sin campos editables, y el foco vuelve al código', async () => {
    const owner = await openUnits('ORG');
    await owner.user.click(within(await rowOf('Depósito')).getByRole('button', { name: 'DEPOT' }));
    expect(await screen.findByRole('dialog', { name: 'Editar Depósito (propuesta)' })).toBeInTheDocument();
    owner.unmount();

    const consultant = await openUnits('ORG', { role: 'CONSULTOR' });
    const code = within(await rowOf('Depósito')).getByRole('button', { name: 'DEPOT' });
    expect(code).toHaveAttribute('aria-haspopup', 'dialog');
    await consultant.user.click(code);
    const details = await screen.findByRole('dialog', { name: 'Unidad de negocio Depósito (propuesta)' });
    expect(within(details).getByText('DEPOT')).toBeInTheDocument();
    expect(within(details).getByText('WMS')).toBeInTheDocument();
    expect(within(details).getByText('Desde 01/03/2024')).toBeInTheDocument();
    expect(within(details).getByText('Vigente')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(async () => expect(within(await rowOf('Depósito')).getByRole('button', { name: 'DEPOT' })).toHaveFocus());
  });

  it('compact: el código de la tarjeta abre la hoja de detalles a quien consulta', async () => {
    const { user } = await openUnits('ORG', { role: 'CONSULTOR', width: WIDTHS.compact });
    const list = await screen.findByRole('list', { name: /^Unidades de negocio de ORG/ });
    await user.click(within(list).getByRole('button', { name: 'DEPOT' }));
    const details = await screen.findByRole('dialog', { name: 'Unidad de negocio Depósito (propuesta)' });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });
});
