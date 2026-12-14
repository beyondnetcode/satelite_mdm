import type { MdmRole } from '@mdm/contracts';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

async function openCatalog(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ role: 'RESPONSABLE_MDM', ...options, path: '/mdm/tipos-de-contacto' });
  await screen.findByRole('heading', { level: 1, name: 'Tipos de contacto' });
  await screen.findByText(/\d+ tipos? de contacto/);
  return rendered;
}

type User = Awaited<ReturnType<typeof openCatalog>>['user'];

function rowOf(code: string): HTMLElement {
  const row = within(screen.getByRole('table', { name: /^Tipos de contacto/ }))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

async function openRowAction(user: User, name: string, action: 'Editar' | 'Desactivar' | 'Reactivar') {
  await user.click(screen.getByRole('button', { name: `Más acciones del tipo de contacto ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('P-MDM-09 Tipos de contacto (API-MDM-002 0.20.0 §3.11)', () => {
  it('la responsable de MDM ve los cuatro tipos sembrados, con código, nombre, descripción y estado', async () => {
    await openCatalog();
    expect(document.title).toBe('Tipos de contacto · MDM · Suite');
    expect(screen.getByText('4 tipos de contacto')).toBeInTheDocument();
    expect(within(rowOf('BILLING')).getByText('Cobranza')).toBeInTheDocument();
    expect(within(rowOf('COMMERCIAL')).getByText('Comercial')).toBeInTheDocument();
    expect(within(rowOf('CUSTOMS')).getByText('Aduanas')).toBeInTheDocument();
    expect(within(rowOf('OPERATIONS')).getByText('Operaciones')).toBeInTheDocument();
    expect(within(rowOf('BILLING')).getByText('Activo')).toBeInTheDocument();
  });

  it('el código de la fila abre su hoja de edición (solo quien mantiene el catálogo llega a la lista) y le devuelve el foco', async () => {
    const { user } = await openCatalog();
    await user.click(within(rowOf('BILLING')).getByRole('button', { name: 'BILLING' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de contacto Cobranza' });
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(rowOf('BILLING')).getByRole('button', { name: 'BILLING' })).toHaveFocus());
  });

  it('compact: el código de la tarjeta también abre la hoja de edición', async () => {
    const { user } = await openCatalog({ width: WIDTHS.compact });
    await user.click(screen.getByRole('button', { name: 'COMMERCIAL' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el tipo de contacto Comercial' })).toBeInTheDocument();
  });

  it('alta: el código se normaliza, no se reutiliza y el tipo nuevo aparece activo', async () => {
    const { user, store } = await openCatalog();
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de contacto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de contacto' });
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    await waitFor(() => expect(code).toHaveFocus());
    await user.type(code, 'billing');
    await user.tab();
    expect(await within(dialog).findByText('Ya existe un tipo de contacto con este código, aunque esté desactivado. Usa otro código.')).toBeInTheDocument();
    await user.clear(code);
    await user.type(code, 'legal y cumplimiento');
    expect(within(dialog).getByText('Se guardará como LEGAL_Y_CUMPLIMIENTO. No se puede cambiar después.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Legal');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText('Tipo de contacto LEGAL_Y_CUMPLIMIENTO creado.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('LEGAL_Y_CUMPLIMIENTO')).getByText('Legal')).toBeInTheDocument());
    expect(store.contactTypes.get('LEGAL_Y_CUMPLIMIENTO')).toMatchObject({ isActive: true, version: 1 });
  });

  it('editar el nombre con la versión del tipo y desactivar con confirmación; «Mostrar inactivos» lo trae de vuelta', async () => {
    const { user, store } = await openCatalog();
    await openRowAction(user, 'Cobranza', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de contacto Cobranza' });
    expect(within(dialog).getByText('Código: BILLING. No se puede cambiar.')).toBeInTheDocument();
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Facturación y cobranza');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.contactTypes.get('BILLING')).toMatchObject({ name: 'Facturación y cobranza', version: 2 });

    await waitFor(() => expect(within(rowOf('BILLING')).getByText('Facturación y cobranza')).toBeInTheDocument());
    await openRowAction(user, 'Facturación y cobranza', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el tipo de contacto Facturación y cobranza?' });
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Tipo de contacto Facturación y cobranza desactivado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('3 tipos de contacto')).toBeInTheDocument());
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(rowOf('BILLING')).getByText('Inactivo')).toBeInTheDocument();
  });

  it('en compact, tarjetas', async () => {
    await openCatalog({ width: WIDTHS.compact });
    expect(within(screen.getByRole('list', { name: 'Tipos de contacto' })).getByText('Aduanas')).toBeInTheDocument();
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s: si llega por la dirección, se le explica y no ve el catálogo', async (role) => {
    renderMdm({ role, path: '/mdm/tipos-de-contacto' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de contacto' })).toBeInTheDocument();
    expect(screen.getByText(/los mantiene quien administra los catálogos de MDM/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo tipo de contacto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
