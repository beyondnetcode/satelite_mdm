import type { MdmGateway, ProductQuery } from '@mdm/contracts';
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

/** «Productos» (API-MDM-005 0.8.0 §3.13, PROP-MDM-009 §9.1): lista que abre vacía, ficha, alta, edición y estado. */

const ANALYST = 'ANALISTA_DATOS_MAESTROS';
const SEARCH = 'Buscar por código, subpartida o nombre';

function spying(calls: ProductQuery[]) {
  return (base: MdmGateway): MdmGateway =>
    overrideGateway(base, {
      listProducts: (query, options) => {
        calls.push(query);
        return base.listProducts(query, options);
      },
    });
}

async function openPage(options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path: '/mdm/productos', role: ANALYST, ...options });
  await screen.findByRole('heading', { level: 1, name: 'Productos' });
  return rendered;
}

function results(): HTMLElement {
  return screen.getByRole('table', { name: 'Productos encontrados' });
}

function rowOf(code: string): HTMLElement {
  const row = within(results())
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

async function searchFor(user: ReturnType<typeof renderMdm>['user'], text: string): Promise<void> {
  await user.type(screen.getByRole('combobox', { name: SEARCH }), `${text}{Enter}`);
  await screen.findByRole('table', { name: 'Productos encontrados' });
}

describe('lista con filtro mínimo (ADR-0283)', () => {
  it('abre vacía, sin consultar, con la invitación a buscar y «Nuevo producto» para quien mantiene', async () => {
    const calls: ProductQuery[] = [];
    await openPage({ decorateGateway: spying(calls) });
    expect(screen.getByText(/Escribe al menos 3 caracteres del código, la subpartida o el nombre/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo producto' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('«uva» lista el producto con sus columnas; «Sin tipo de producto» acota a los que no tienen', async () => {
    const calls: ProductQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await searchFor(user, 'uva');
    expect(calls.at(-1)).toMatchObject({ search: 'uva', limit: 50, cursor: null });
    expect(within(results()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Nombre', 'Subpartida', 'Tipos de producto', 'Estado', 'Acciones']);
    expect(within(rowOf('UVA-FRESCA')).getByText('0806100000')).toBeInTheDocument();
    await user.clear(screen.getByRole('combobox', { name: SEARCH }));
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('button', { name: 'Sin tipo de producto' }));
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ search: null, withoutProductTypes: true }));
    expect(await within(await screen.findByRole('table', { name: 'Productos encontrados' })).findByText('HARINA-DE-PESCADO')).toBeInTheDocument();
  });

  it('«Opciones de búsqueda» aplica el tipo de producto, lo muestra como chip y «Quitar filtros» vuelve al estado vacío', async () => {
    const calls: ProductQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    const type = within(dialog).getByRole('combobox', { name: 'Tipo de producto' });
    await waitFor(() => expect(within(type).getAllByRole('option').length).toBeGreaterThan(1));
    await user.selectOptions(type, 'REFRIGERADO');
    expect(calls, 'el borrador no consulta').toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await screen.findByRole('table', { name: 'Productos encontrados' });
    expect(calls.at(-1)).toMatchObject({ productTypeCode: 'REFRIGERADO', search: null });
    expect(screen.getByRole('button', { name: /^Quitar el filtro de tipo REFRIGERADO/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opciones de búsqueda, 1 aplicado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText(/Escribe al menos 3 caracteres del código/)).toBeInTheDocument();
  });

  it('«Cancelar» y «Escape» cierran la búsqueda avanzada sin consultar; «Restablecer» vacía el borrador', async () => {
    const calls: ProductQuery[] = [];
    const { user } = await openPage({ decorateGateway: spying(calls) });
    const trigger = screen.getByRole('button', { name: 'Opciones de búsqueda' });
    await user.click(trigger);
    let dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Solo productos sin tipo de producto' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Opciones de búsqueda' })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    dialog = await screen.findByRole('dialog', { name: 'Opciones de búsqueda' });
    expect(within(dialog).getByRole('checkbox', { name: 'Solo productos sin tipo de producto' })).not.toBeChecked();
    await user.type(within(dialog).getByRole('textbox', { name: /^Código, subpartida o nombre/ }), 'uv');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    expect(within(dialog).getByRole('textbox', { name: /^Código, subpartida o nombre/ })).toHaveAccessibleDescription(/Escribe al menos 3 caracteres/);
    await user.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(within(dialog).getByRole('textbox', { name: /^Código, subpartida o nombre/ })).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Opciones de búsqueda' })).not.toBeInTheDocument());
    expect(calls).toHaveLength(0);
  });

  it('el código abre la ficha (PD-03) también para quien solo consulta', async () => {
    const { user } = await openPage({ role: 'CONSULTOR' });
    expect(screen.queryByRole('button', { name: 'Nuevo producto' })).not.toBeInTheDocument();
    await searchFor(user, 'uva');
    await user.click(within(rowOf('UVA-FRESCA')).getByRole('button', { name: 'UVA-FRESCA' }));
    const details = await screen.findByRole('dialog', { name: 'Producto UVA-FRESCA' });
    expect(await within(details).findByText('-0.5 a 0.5 °C')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('alta, edición y estado', () => {
  it('«Nuevo producto» valida en el navegador y crea el producto con su tipo', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo producto' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Código/ }), 'kion-fresco');
    await user.type(within(dialog).getByRole('textbox', { name: /^Subpartida/ }), '0910');
    await user.click(within(dialog).getByRole('button', { name: 'Crear producto' }));
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /^Nombre/ })).toHaveAccessibleDescription('Escribe el nombre del producto.'));
    expect(within(dialog).getByRole('textbox', { name: /^Subpartida/ })).toHaveAccessibleDescription('La subpartida arancelaria tiene 10 dígitos.');
    await user.type(within(dialog).getByRole('textbox', { name: /^Nombre/ }), 'Kion fresco');
    await user.type(within(dialog).getByRole('textbox', { name: /^Subpartida/ }), '.11.00.00');
    await user.click(within(dialog).getByRole('checkbox', { name: /^REFRIGERADO/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear producto' }));
    expect(await screen.findByText('Producto KION-FRESCO creado.')).toBeInTheDocument();
    expect([...store.products.values()].find((product) => product.code === 'KION-FRESCO')).toMatchObject({ name: 'Kion fresco', hsCode: '0910110000', isActive: true });
  });

  it('«Editar» guarda el nombre y deja el código fijo', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, 'mango');
    await user.click(within(rowOf('MANGO')).getByRole('button', { name: 'Más acciones del producto MANGO' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar el producto MANGO' });
    expect(within(dialog).queryByRole('textbox', { name: /^Código/ })).not.toBeInTheDocument();
    const name = within(dialog).getByRole('textbox', { name: /^Nombre/ });
    await user.clear(name);
    await user.type(name, 'Mango Kent');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Producto MANGO guardado.')).toBeInTheDocument();
    expect([...store.products.values()].find((product) => product.code === 'MANGO')?.name).toBe('Mango Kent');
  });

  it('reactivar el producto inactivo pide confirmación', async () => {
    const store = new MdmMockStore();
    const { user } = await openPage({ store });
    await searchFor(user, 'quinua');
    await user.click(within(rowOf('QUINUA-PERLADA')).getByRole('button', { name: 'Más acciones del producto QUINUA-PERLADA' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Reactivar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Reactivar el producto QUINUA-PERLADA?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Producto QUINUA-PERLADA reactivado.')).toBeInTheDocument();
    expect([...store.products.values()].find((product) => product.code === 'QUINUA-PERLADA')?.isActive).toBe(true);
  });
});
