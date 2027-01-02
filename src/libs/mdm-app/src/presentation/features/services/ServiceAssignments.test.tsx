import { MdmProblemError, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { MdmMockStore, SERVICE_IDS, ORG_PARTY_ID } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/**
 * Pestaña «Empresas y unidades» de la ficha del servicio (API-MDM-004 0.12.0 S-25 a S-27, `organizacion_arch#ADR-0296` D1.3,
 * D-976): por uso, asociar a una empresa del grupo y una de sus unidades y terminar, solo con `service.approve`.
 */

const APPROVER: MdmRole = 'RESPONSABLE_MDM';

function openTab(serviceId: string, options: { readonly role?: MdmRole; readonly store?: MdmMockStore; readonly width?: number; readonly decorateGateway?: (base: MdmGateway) => MdmGateway } = {}) {
  return renderMdm({ role: APPROVER, ...options, path: `/mdm/services/${serviceId}/business-units` });
}

async function rowOf(company: string, unit: RegExp): Promise<HTMLElement> {
  const rows = await screen.findAllByRole('row');
  const row = rows.find((item) => within(item).queryByRole('rowheader', { name: company }) !== null && unit.test(item.textContent));
  if (row === undefined) throw new Error(`Sin fila para ${company}`);
  return row;
}

type User = ReturnType<typeof renderMdm>['user'];

async function openSheet(user: User): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: 'Asociar empresa y unidad' }));
  return screen.findByRole('dialog', { name: /^Asociar la venta a una empresa y unidad/ });
}

async function choose(user: User, dialog: HTMLElement, unit: string, company: RegExp): Promise<void> {
  await user.selectOptions(within(dialog).getByRole('combobox', { name: /Unidad de negocio/ }), unit);
  const select = within(dialog).getByRole('combobox', { name: /Empresa del grupo/ });
  await waitFor(() => expect(within(select).getByRole('option', { name: company })).toBeInTheDocument());
  await user.selectOptions(select, within(select).getByRole('option', { name: company }));
}

describe('Ficha del servicio: pestaña «Empresas y unidades» (lectura)', () => {
  it('va tras «Usos y tributación» y lista por uso la empresa, la unidad con su nombre, la vigencia y el estado derivado', async () => {
    openTab(SERVICE_IDS.storage);
    const tabs = within(await screen.findByRole('tablist', { name: /Secciones/ }));
    const labels = tabs.getAllByRole('tab').map((tab) => tab.textContent);
    expect(labels.indexOf('Empresas y unidades')).toBe(labels.findIndex((label) => label.startsWith('Usos y tributación')) + 1);
    expect(tabs.getByRole('tab', { name: 'Empresas y unidades' })).toHaveAttribute('aria-selected', 'true');
    const table = await screen.findByRole('table', { name: 'Empresas y unidades de la venta, 2 resultados' });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Empresa', 'Unidad de negocio', 'Sedes', 'Vigencia', 'Estado', 'Acciones']);
    const current = await rowOf('ORG', /Depósito/);
    expect(within(current).getByText('Sede Callao')).toBeInTheDocument();
    expect(within(current).getByText('Depósito (propuesta)')).toBeInTheDocument();
    expect(within(current).getByText('Desde 01/03/2024')).toBeInTheDocument();
    expect(within(current).getByText('Vigente')).toBeInTheDocument();
    expect(within(await rowOf('UNILOG', /Depósito/)).getByText('Programada')).toBeInTheDocument();
    // Sin sedes en la semilla: se lee como lo emite `mdm-api`, sin sede informada (G-1256).
    expect(within(await rowOf('UNILOG', /Depósito/)).getByText('Sin dato')).toBeInTheDocument();
  });

  it('con venta y compra elige el uso con pestañas secundarias; la terminada sale como historia con quién la terminó', async () => {
    const first = openTab(SERVICE_IDS.distribution);
    expect(await screen.findByRole('table', { name: /de la venta, 1 resultado/ })).toBeInTheDocument();
    await first.user.click(screen.getByRole('tab', { name: 'Compra' }));
    expect(await screen.findByRole('table', { name: /de la compra, 1 resultado/ })).toBeInTheDocument();
    expect(within(await rowOf('ORG-TRANSPORTES', /Transportes/)).getByText('Vigente')).toBeInTheDocument();
    first.unmount();

    openTab(SERVICE_IDS.customsAgency);
    const ended = await rowOf('ORG', /Contenedores vacíos/);
    expect(within(ended).getByText('Terminada')).toBeInTheDocument();
    expect(within(ended).getByText('Terminada por carmen.rios')).toBeInTheDocument();
    expect(within(ended).queryByRole('button', { name: /Acciones de/ })).not.toBeInTheDocument();
  });

  it('vacía invita a asociar a quien aprueba; la analista la ve en solo lectura, sin «Asociar» ni «Terminar»', async () => {
    const first = openTab(SERVICE_IDS.oceanFreight);
    expect(await screen.findByText('Ninguna empresa del grupo tiene habilitada la venta de este servicio.')).toBeInTheDocument();
    expect(screen.getByText('Asócialo a la empresa del grupo y a la unidad de negocio que lo ofrecen.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Asociar empresa y unidad' })).toBeEnabled();
    first.unmount();

    renderMdm({ role: 'ANALISTA_DATOS_MAESTROS', path: `/mdm/services/${SERVICE_IDS.storage}/business-units` });
    await rowOf('ORG', /Depósito/);
    expect(screen.queryByRole('button', { name: 'Asociar empresa y unidad' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acciones de/ })).not.toBeInTheDocument();
  });

  it('con la solicitud de activación pendiente, «Asociar» va deshabilitado con su motivo', async () => {
    openTab(SERVICE_IDS.pendingByOther);
    const add = await screen.findByRole('button', { name: 'Asociar empresa y unidad' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Hay una solicitud de activación pendiente: retírala o espera la respuesta.')).toBeInTheDocument();
  });

  it('en compact pinta tarjetas, sin tabla', async () => {
    openTab(SERVICE_IDS.storage, { width: WIDTHS.compact });
    expect(await screen.findByRole('list', { name: 'Empresas y unidades de la venta, 2 resultados' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('un error al leer se queda en la pestaña y se reintenta', async () => {
    const failing = vi.fn(() => Promise.reject(new MdmProblemError({ status: 422, code: 'validation.filter_required', title: 'x', detail: null, instance: 'c-1', errors: {} }, 'c-1')));
    openTab(SERVICE_IDS.storage, { decorateGateway: (base) => overrideGateway(base, { listServiceUsageAssignments: failing }) });
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'ALM-DIA' })).toBeInTheDocument();
  });
});

describe('Asociar empresa y unidad (S-26)', () => {
  it('unidad → empresas que la tienen → «Desde» propuesto; asocia, avisa y la fila aparece vigente', async () => {
    const store = new MdmMockStore();
    const { user } = openTab(SERVICE_IDS.oceanFreight, { store });
    const dialog = await openSheet(user);
    const company = within(dialog).getByRole('combobox', { name: /Empresa del grupo/ });
    expect(company).toBeDisabled();
    expect(company).toHaveAccessibleDescription('Elige primero la unidad de negocio.');
    await choose(user, dialog, 'DEPOT', /^ORG S\.A\. \(ORG\) · desde 01\/03\/2024/);
    // UNILOG tiene la unidad programada: también se ofrece, para asociar desde que empiece.
    expect(within(company).getByRole('option', { name: /\(UNILOG\) · desde 01\/02\/2027/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Asociar' }));
    expect(await screen.findByText('Servicio asociado a ORG · Depósito (propuesta).')).toBeInTheDocument();
    expect(within(await rowOf('ORG', /Depósito/)).getByText('Vigente')).toBeInTheDocument();
    const usage = store.services.get(SERVICE_IDS.oceanFreight)?.usages.find((item) => item.kind === 'SALE');
    expect(usage?.assignments).toEqual([expect.objectContaining({ partyId: ORG_PARTY_ID, businessUnitCode: 'DEPOT', status: 'Active', establishmentIds: [] })]);
    // Sin sedes: S-26 no las admite (G-1827).
    expect(within(await rowOf('ORG', /Depósito/)).getByText('Sin dato')).toBeInTheDocument();
  });

  it('valida antes de enviar: unidad y empresa obligatorias, «Desde» dentro de la unidad en la empresa y «Hasta» no anterior', async () => {
    const save = vi.fn();
    const { user } = openTab(SERVICE_IDS.oceanFreight, { decorateGateway: (base) => overrideGateway(base, { addServiceUsageAssignment: save }) });
    const dialog = await openSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Asociar' }));
    // El envío valida en una acción: con la suite en paralelo el error se pinta después del clic.
    await waitFor(() =>
      expect(within(dialog).getByRole('combobox', { name: /Unidad de negocio/ })).toHaveAccessibleDescription('Elige la unidad de negocio.'),
    );
    await choose(user, dialog, 'DEPOT', /\(UNILOG\)/);
    const from = within(dialog).getByRole('textbox', { name: /^Desde/ });
    expect(from).toHaveValue('01/02/2027');
    await user.clear(from);
    await user.type(from, '01122026');
    const to = within(dialog).getByRole('textbox', { name: /^Hasta/ });
    await user.type(to, '30112026');
    await user.click(within(dialog).getByRole('button', { name: 'Asociar' }));
    await waitFor(() => expect(from).toHaveAccessibleDescription(/La unidad está asignada a la empresa desde el 01\/02\/2027/));
    expect(to).toHaveAccessibleDescription('La fecha de fin no puede ser anterior a la de inicio.');
    expect(save).not.toHaveBeenCalled();
  });

  it('412: otra persona cambió el servicio; avisa, recarga la ficha y no reintenta', async () => {
    const store = new MdmMockStore();
    const { user } = openTab(SERVICE_IDS.oceanFreight, { store });
    const dialog = await openSheet(user);
    await choose(user, dialog, 'DEPOT', /\(ORG\)/);
    store.simulateConcurrentServiceEdit(SERVICE_IDS.oceanFreight);
    await user.click(within(dialog).getByRole('button', { name: 'Asociar' }));
    expect(await within(dialog).findByText('Otra persona cambió este servicio. Recarga para ver la versión actual.')).toBeInTheDocument();
    expect(store.services.get(SERVICE_IDS.oceanFreight)?.usages.find((item) => item.kind === 'SALE')?.assignments).toHaveLength(0);
  });

  it('409 por solape y 422 de la unidad no asignada: Problem Details en lenguaje claro, el formulario sigue abierto', async () => {
    const first = openTab(SERVICE_IDS.storage);
    let dialog = await openSheet(first.user);
    const { user } = first;
    await choose(user, dialog, 'DEPOT', /\(ORG\)/);
    await user.click(within(dialog).getByRole('button', { name: 'Asociar' }));
    expect(await within(dialog).findByText('Este uso ya está asociado a esa empresa y unidad en esas fechas.')).toBeInTheDocument();
    expect(within(dialog).getByText('Cambia las fechas o termina antes la asociación que se cruza.')).toBeInTheDocument();
    first.unmount();

    const unassigned = new MdmProblemError({ status: 422, code: 'service.usage_assignment.business_unit_not_assigned', title: 'x', detail: null, instance: 'c-2', errors: {} }, 'c-2');
    const second = renderMdm({
      role: APPROVER,
      path: `/mdm/services/${SERVICE_IDS.oceanFreight}/business-units`,
      decorateGateway: (base) => overrideGateway(base, { addServiceUsageAssignment: () => Promise.reject(unassigned) }),
    });
    dialog = await openSheet(second.user);
    await choose(second.user, dialog, 'DEPOT', /\(ORG\)/);
    await second.user.click(within(dialog).getByRole('button', { name: 'Asociar' }));
    expect(await within(dialog).findByText('La unidad de negocio no está asignada a esa empresa en la fecha de inicio.')).toBeInTheDocument();
  });
});

describe('Terminar una asociación (S-27)', () => {
  it('confirmación terminal con «Termina el» y motivo; queda como terminada, sin borrarse', async () => {
    const store = new MdmMockStore();
    const { user } = openTab(SERVICE_IDS.storage, { store });
    const row = await rowOf('ORG', /Depósito/);
    await user.click(within(row).getByRole('button', { name: 'Acciones de ORG · Depósito (propuesta)' }));
    await user.click(screen.getByRole('menuitem', { name: 'Terminar' }));
    const confirm = await screen.findByRole('dialog', { name: '¿Terminar la asociación con ORG · Depósito (propuesta)?' });
    expect(within(confirm).getByText(/No se puede reactivar/)).toBeInTheDocument();
    await user.type(within(confirm).getByRole('textbox', { name: /Motivo/ }), 'La unidad deja de ofrecerlo');
    await user.click(within(confirm).getByRole('button', { name: 'Terminar' }));
    expect(await screen.findByText('Asociación terminada.')).toBeInTheDocument();
    expect(within(await rowOf('ORG', /Depósito/)).getByText('Terminada')).toBeInTheDocument();
    const record = store.services.get(SERVICE_IDS.storage)?.usages.find((item) => item.kind === 'SALE')?.assignments.find((item) => item.partyId === ORG_PARTY_ID);
    expect(record).toMatchObject({ status: 'Ended', endReason: 'La unidad deja de ofrecerlo' });
  });

  it('una programada propone el día anterior a su inicio y queda anulada (G-1828)', async () => {
    const { user } = openTab(SERVICE_IDS.storage);
    const row = await rowOf('UNILOG', /Depósito/);
    await user.click(within(row).getByRole('button', { name: 'Acciones de UNILOG · Depósito (propuesta)' }));
    await user.click(screen.getByRole('menuitem', { name: 'Terminar' }));
    const confirm = await screen.findByRole('dialog', { name: '¿Terminar la asociación con UNILOG · Depósito (propuesta)?' });
    expect(within(confirm).getByRole('textbox', { name: /Termina el/ })).toHaveValue('31/01/2027');
    await user.click(within(confirm).getByRole('button', { name: 'Terminar' }));
    expect(await screen.findByText('Asociación terminada.')).toBeInTheDocument();
    expect(within(await rowOf('UNILOG', /Depósito/)).getByText('Anulada')).toBeInTheDocument();
  });
});

describe('La empresa de la asociación abre su hoja (patrón de la suite)', () => {
  it('una asociación no se edita: quien aprueba y quien solo consulta abren la hoja de detalles, sin campos editables', async () => {
    const approver = openTab(SERVICE_IDS.storage);
    const company = within(await rowOf('ORG', /Depósito/)).getByRole('button', { name: 'ORG' });
    expect(company).toHaveAttribute('aria-haspopup', 'dialog');
    await approver.user.click(company);
    const own = await screen.findByRole('dialog', { name: 'ORG · Depósito (propuesta)' });
    expect(within(own).getByText('Venta')).toBeInTheDocument();
    expect(within(own).getByText('Sede Callao')).toBeInTheDocument();
    expect(within(own).getByText('Vigente')).toBeInTheDocument();
    expect(within(own).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(own).queryByRole('button', { name: 'Terminar' })).not.toBeInTheDocument();
    approver.unmount();

    const analyst = openTab(SERVICE_IDS.storage, { role: 'ANALISTA_DATOS_MAESTROS' });
    await analyst.user.click(within(await rowOf('UNILOG', /Depósito/)).getByRole('button', { name: 'UNILOG' }));
    const details = await screen.findByRole('dialog', { name: 'UNILOG · Depósito (propuesta)' });
    expect(within(details).getByText('Programada')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await analyst.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(async () => expect(within(await rowOf('UNILOG', /Depósito/)).getByRole('button', { name: 'UNILOG' })).toHaveFocus());
  });

  it('compact: la empresa de la tarjeta abre la hoja de detalles', async () => {
    const { user } = openTab(SERVICE_IDS.storage, { role: 'ANALISTA_DATOS_MAESTROS', width: WIDTHS.compact });
    await user.click(await screen.findByRole('button', { name: 'ORG' }));
    const details = await screen.findByRole('dialog', { name: 'ORG · Depósito (propuesta)' });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });
});
