import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WIDTHS, setWidth } from '../../testing/index.ts';
import { TableToolbar, type TableToolbarTexts, type TableViewOptions } from './index.ts';

/*
 * `TableToolbar` no sabe de las bandejas: estas pruebas la montan con OTRA configuración (facturas, con otros textos) para
 * comprobar que todo sale de los parámetros.
 */

type InvoiceColumn = 'client' | 'amount';

const TEXTS: TableToolbarTexts = {
  refresh: 'Actualizar las facturas',
  actionsLabel: 'Acciones de las facturas',
  moreActions: 'Más acciones de las facturas',
  columnsSection: 'Columnas visibles',
  densitySection: 'Altura de fila',
  compactDensity: 'Filas compactas',
};

function setup(overrides: { readonly summary?: string; readonly onRefresh?: (() => void) | undefined; readonly withOptions?: boolean } = {}) {
  const onVisibleChange = vi.fn();
  const onDensityChange = vi.fn();
  const options: TableViewOptions<InvoiceColumn> = {
    columns: [
      { id: 'client', label: 'Cliente' },
      { id: 'amount', label: 'Importe' },
    ],
    visible: ['client', 'amount'],
    onVisibleChange,
    density: 'comfortable',
    onDensityChange,
  };
  const onRefresh = 'onRefresh' in overrides ? overrides.onRefresh : vi.fn();
  render(
    <TableToolbar
      texts={TEXTS}
      summary={overrides.summary ?? '2 facturas en esta página'}
      readAt={Date.now()}
      onRefresh={onRefresh}
      actions={<button type="button">Descargar facturas</button>}
      options={overrides.withOptions === false ? undefined : options}
    />,
  );
  return { user: userEvent.setup(), onRefresh, onVisibleChange, onDensityChange };
}

describe('TableToolbar (barra compartida de las bandejas)', () => {
  it('la línea de resultado se anuncia y las acciones van en orden: Actualizar · acciones · Más', async () => {
    setWidth(WIDTHS.expanded);
    const { user, onRefresh } = setup();
    expect(screen.getByRole('status')).toHaveTextContent('2 facturas en esta página');
    const actions = screen.getByRole('group', { name: 'Acciones de las facturas' });
    expect(within(actions).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([
      'Actualizar las facturas',
      'Descargar facturas',
      'Más acciones de las facturas',
    ]);
    await user.click(screen.getByRole('button', { name: 'Actualizar las facturas' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('sin nada que actualizar, «Actualizar» se ve deshabilitado; sin resumen no se dice la antigüedad', () => {
    setWidth(WIDTHS.expanded);
    setup({ summary: '', onRefresh: undefined });
    expect(screen.getByRole('button', { name: 'Actualizar las facturas' })).toBeDisabled();
    expect(screen.queryByText(/actualizado/)).not.toBeInTheDocument();
  });

  it('el menú «⋮» ofrece columnas y densidad con los textos de la pantalla y avisa lo que se elige', async () => {
    setWidth(WIDTHS.expanded);
    const { user, onVisibleChange, onDensityChange } = setup();
    await user.click(screen.getByRole('button', { name: 'Más acciones de las facturas' }));
    const menu = screen.getByRole('menu', { name: 'Más acciones de las facturas' });
    expect(within(within(menu).getByRole('group', { name: 'Columnas visibles' })).getAllByRole('menuitemcheckbox').map((item) => item.textContent)).toEqual(['Cliente', 'Importe']);
    await user.click(within(menu).getByRole('menuitemcheckbox', { name: 'Importe' }));
    expect(onVisibleChange).toHaveBeenCalledWith(['client']);
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Filas compactas' }));
    expect(onDensityChange).toHaveBeenCalledWith('compact');
  });

  it('en compact, o sin `options`, no hay menú «⋮»', () => {
    setWidth(WIDTHS.compact);
    setup();
    expect(screen.queryByRole('button', { name: 'Más acciones de las facturas' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualizar las facturas' })).toBeInTheDocument();
  });

  it('sin `options` la barra no ofrece el menú «⋮»', () => {
    setWidth(WIDTHS.expanded);
    setup({ withOptions: false });
    expect(screen.queryByRole('button', { name: 'Más acciones de las facturas' })).not.toBeInTheDocument();
  });
});
