import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionMenu } from './ActionMenu.tsx';
import { CollectionView, type CollectionColumn } from './patterns/collection-view/CollectionView.tsx';
import type { CollectionViewMode, CollectionViewState } from './patterns/collection-view/view-preference.ts';

/**
 * G-1590: el menú «⋮» de una fila no se veía, se desalineaba o quedaba tapado dentro de `CollectionView` (la región de la
 * tabla recorta con `overflow` y cada fila con `row-state` es un contexto de apilamiento). Ahora sube a la capa superior y
 * se coloca desde la caja del disparador. jsdom no tiene la API Popover ni maquetación: se simulan `showPopover`,
 * `hidePopover`, `:popover-open` y las cajas medidas.
 */
const opened = new WeakSet<Element>();
// eslint-disable-next-line @typescript-eslint/unbound-method -- se guarda el método nativo para llamarlo con .call(this) en el doble.
const nativeMatches = Element.prototype.matches;

/** Caja del disparador en la ventana (1024 × 768) y alto del menú medido. */
let anchorBox = new DOMRect(400, 100, 48, 48);
const MENU_HEIGHT = 120;

const ITEMS = [
  { id: 'edit', label: 'Editar', onSelect: () => undefined },
  { id: 'deactivate', label: 'Desactivar', onSelect: () => undefined },
];

beforeEach(() => {
  anchorBox = new DOMRect(400, 100, 48, 48);
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':popover-open' ? opened.has(this) : nativeMatches.call(this, selector);
  });
  Object.assign(HTMLElement.prototype, {
    showPopover(this: HTMLElement) {
      opened.add(this);
    },
    hidePopover(this: HTMLElement) {
      opened.delete(this);
    },
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.getAttribute('role') === 'menu' ? new DOMRect(0, 0, 224, MENU_HEIGHT) : anchorBox;
  });
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
  Object.assign(window, { innerWidth: 1024, innerHeight: 768 });
});

afterEach(() => {
  // Desmontar antes de quitar el doble: la limpieza baja el menú con hidePopover.
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
});

interface Contact {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}

const CONTACTS: readonly Contact[] = [
  { id: 'c1', name: 'Ana Ríos', status: 'Activo' },
  { id: 'c2', name: 'Luis Paz', status: 'Activo' },
];

const COLUMNS: ReadonlyArray<CollectionColumn<Contact>> = [
  { id: 'name', label: 'Nombre', required: true, render: (row) => row.name },
  { id: 'status', label: 'Estado', primary: true, render: (row) => row.status },
];

function preferenceOf(view: CollectionViewMode): CollectionViewState {
  return { view, hidden: [], setView: () => undefined, toggleColumn: () => undefined, resetColumns: () => undefined };
}

function Contacts({ view }: { readonly view: CollectionViewMode }) {
  return (
    <CollectionView
      label="Contactos"
      rows={CONTACTS}
      rowKey={(row) => row.id}
      columns={COLUMNS}
      preference={preferenceOf(view)}
      rowActions={{ label: 'Acciones', render: (row) => <ActionMenu scrollable label={`Más acciones de ${row.name}`} items={ITEMS} /> }}
    />
  );
}

describe('ActionMenu en la capa superior (G-1590)', () => {
  it('se abre al primer clic, ya colocado y en la capa superior, con aria-expanded al día', async () => {
    const user = userEvent.setup();
    render(<ActionMenu label="Más acciones" items={ITEMS} />);
    const trigger = screen.getByRole('button', { name: 'Más acciones' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    const menu = screen.getByRole('menu', { name: 'Más acciones' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', menu.id);
    expect(opened.has(menu)).toBe(true);
    expect(menu.style.position).toBe('fixed');
    expect(menu.style.visibility).not.toBe('hidden');
  });

  it.each<CollectionViewMode>(['table', 'compact', 'gallery'])('en la vista %s el menú de la fila sale del contenedor que recorta', async (view) => {
    const user = userEvent.setup();
    render(<Contacts view={view} />);
    await user.click(screen.getByRole('button', { name: 'Más acciones de Luis Paz' }));
    const menu = screen.getByRole('menu', { name: 'Más acciones de Luis Paz' });
    // En la capa superior y fijo a la ventana: ni el `overflow` de la región ni la fila (`row-state`) lo recortan o tapan.
    expect(opened.has(menu)).toBe(true);
    expect(menu).toHaveAttribute('popover', 'manual');
    expect(menu.style.position).toBe('fixed');
    expect(menu).not.toHaveClass('absolute');
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(2);
  });

  it('se coloca desde la caja del disparador: debajo y alineado a su borde derecho', async () => {
    const user = userEvent.setup();
    render(<ActionMenu label="Más acciones" items={ITEMS} />);
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    const menu = screen.getByRole('menu');
    // top = bottom del disparador (148) + 4; right = 1024 - 448.
    expect(menu.style.top).toBe('152px');
    expect(menu.style.bottom).toBe('auto');
    expect(menu.style.right).toBe('576px');
    expect(menu.style.left).toBe('auto');
    expect(menu.style.margin).toBe('0px');
  });

  it('se voltea hacia arriba si no cabe abajo y se recoloca al desplazar', async () => {
    const user = userEvent.setup();
    anchorBox = new DOMRect(400, 700, 48, 48);
    render(<ActionMenu label="Más acciones" items={ITEMS} />);
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    const menu = screen.getByRole('menu');
    // bottom = 768 - top del disparador (700) + 4.
    expect(menu.style.bottom).toBe('72px');
    expect(menu.style.top).toBe('auto');
    anchorBox = new DOMRect(400, 200, 48, 48);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(menu.style.top).toBe('252px');
  });

  it('el foco entra al menú, se mueve con flechas y Escape cierra, baja el menú y devuelve el foco a «⋮»', async () => {
    const user = userEvent.setup();
    render(<Contacts view="table" />);
    const trigger = screen.getByRole('button', { name: 'Más acciones de Ana Ríos' });
    await user.click(trigger);
    const menu = screen.getByRole('menu');
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Desactivar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(opened.has(menu)).toBe(false);
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
