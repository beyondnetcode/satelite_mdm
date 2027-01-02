import type { MdmGateway, MdmRole } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

/** P-MDM-10 «Unidades de negocio» (PROP-MDM-006 §9.3, BU-UC-01 y BU-UC-06). */

const OWNER: MdmRole = 'RESPONSABLE_MDM';

async function openCatalog(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ role: OWNER, ...options, path: '/mdm/business-units' });
  await screen.findByRole('heading', { level: 1, name: 'Unidades de negocio' });
  return rendered;
}

type User = Awaited<ReturnType<typeof openCatalog>>['user'];

async function rowAction(user: User, name: string, action: 'Editar' | 'Desactivar' | 'Reactivar' | 'Ver empresas') {
  await user.click(await screen.findByRole('button', { name: `Más acciones de la unidad de negocio ${name}` }));
  await user.click(screen.getByRole('menuitem', { name: action }));
}

describe('P-MDM-10 Unidades de negocio', () => {
  it('lista las tres propuestas con código, nombre, descripción y estado, en tabla plana', async () => {
    await openCatalog();
    const table = await screen.findByRole('table', { name: /^Unidades de negocio/ });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Código', 'Nombre', 'Descripción', 'Estado', 'Acciones']);
    expect(within(table).getByText('Depósito (propuesta)')).toBeInTheDocument();
    expect(within(table).getByText('EMPTY_CONTAINERS')).toBeInTheDocument();
    expect(screen.getByText('3 unidades de negocio')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Mostrar inactivas' })).toBeInTheDocument();
  });

  it('el código de la fila abre su hoja de edición (solo quien mantiene el catálogo llega a la lista) y le devuelve el foco', async () => {
    const { user } = await openCatalog();
    const table = await screen.findByRole('table', { name: /^Unidades de negocio/ });
    await user.click(within(table).getByRole('button', { name: 'DEPOT' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar la unidad de negocio Depósito (propuesta)' });
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(table).getByRole('button', { name: 'DEPOT' })).toHaveFocus());
  });

  it('sin `party.catalog_admin` se explica y no se lista', async () => {
    await openCatalog({ role: 'CONSULTOR' });
    expect(screen.getByText(/Las unidades de negocio las mantiene quien administra los catálogos/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('da de alta una unidad normalizando el código, y el código no se reutiliza', async () => {
    const { user, store } = await openCatalog();
    await user.click(screen.getByRole('button', { name: 'Nueva unidad de negocio' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva unidad de negocio' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'almacenes frios');
    expect(within(dialog).getByText('Se guardará como ALMACENES_FRIOS. No se puede cambiar después.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Almacenes fríos');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText('Unidad de negocio ALMACENES_FRIOS creada.')).toBeInTheDocument();
    expect(store.businessUnits.get('ALMACENES_FRIOS')).toMatchObject({ name: 'Almacenes fríos', isActive: true, version: 1 });

    await user.click(screen.getByRole('button', { name: 'Nueva unidad de negocio' }));
    const again = await screen.findByRole('dialog', { name: 'Nueva unidad de negocio' });
    await user.type(within(again).getByRole('textbox', { name: 'Código (obligatorio)' }), 'depot');
    await user.type(within(again).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Otro');
    await user.click(within(again).getByRole('button', { name: 'Crear' }));
    expect(await within(again).findByRole('link', { name: /^Ya existe una unidad de negocio con este código/ })).toBeInTheDocument();
  });

  it('desactivar dice cuántas empresas la tienen vigente y que la conservan; se envía con la versión de la unidad', async () => {
    const deactivate = vi.fn<(version: number) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        deactivateBusinessUnit: (code, ifMatch) => {
          deactivate(ifMatch);
          return base.deactivateBusinessUnit(code, ifMatch);
        },
      });
    const { user, store } = await openCatalog({ decorateGateway });
    await rowAction(user, 'Depósito (propuesta)', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar la unidad de negocio Depósito (propuesta)?' });
    expect(await within(confirm).findByText('Una empresa del grupo la tiene vigente.')).toBeInTheDocument();
    expect(within(confirm).getByText(/Las empresas que ya la tienen la conservan/)).toBeInTheDocument();
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Unidad de negocio Depósito (propuesta) desactivada.')).toBeInTheDocument();
    expect(deactivate).toHaveBeenCalledWith(1);
    expect(store.businessUnits.get('DEPOT')?.isActive).toBe(false);
  });

  it('«Ver empresas» abre BU-06 con la unidad: las empresas que la operan hoy, con enlace a su pestaña', async () => {
    const { user } = await openCatalog();
    await rowAction(user, 'Transportes (propuesta)', 'Ver empresas');
    const dialog = await screen.findByRole('dialog', { name: 'Empresas que operan Transportes (propuesta)' });
    const link = await within(dialog).findByRole('link', { name: 'ORG TRANSPORTES S.A.C.' });
    expect(link).toHaveAttribute('href', expect.stringContaining('section=business-units'));
    expect(within(dialog).getByText('ERP · PRD-100, TMS')).toBeInTheDocument();
  });

  it('quien ve servicios y no organizaciones no consulta qué empresas la operan, tampoco al desactivar (D-133)', async () => {
    const search = vi.fn<MdmGateway['searchBusinessUnitAssignments']>();
    const { user } = await openCatalog({
      scopes: ['mdm_ver_catalogos_de_partes.view', 'mdm_gestionar_catalogos_de_partes.manage', 'mdm_ver_servicios.view'],
      decorateGateway: (base) => overrideGateway(base, { searchBusinessUnitAssignments: search }),
    });
    await user.click(await screen.findByRole('button', { name: 'Más acciones de la unidad de negocio Depósito (propuesta)' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Editar', 'Desactivar']);
    await user.click(screen.getByRole('menuitem', { name: 'Desactivar' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('No puedes ver cuántas empresas la tienen: hace falta permiso para ver organizaciones.')).toHaveAttribute('role', 'status');
    expect(search).not.toHaveBeenCalled();
  });

  it('una unidad sin empresas que la operen lo dice', async () => {
    const store = new MdmMockStore();
    store.businessUnitAssignments.clear();
    const { user } = await openCatalog({ store });
    await rowAction(user, 'Depósito (propuesta)', 'Ver empresas');
    const dialog = await screen.findByRole('dialog', { name: 'Empresas que operan Depósito (propuesta)' });
    expect(await within(dialog).findByText('Ninguna empresa del grupo la opera hoy.')).toBeInTheDocument();
  });
});
