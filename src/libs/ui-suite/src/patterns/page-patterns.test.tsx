import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActiveStatus } from '../ActiveStatus.tsx';
import { DockedActionBar } from './DockedActionBar.tsx';
import { ListPage, ResultCount } from './ListPage.tsx';

/* Patrones de página de la suite (UI-SUITE-001): listado, indicador de estado y barra de acciones del formulario. */
describe('ListPage (UI-SUITE-001 §4.2, PS-02)', () => {
  it('compone cabecera, búsqueda hasta 720 dp, filtros y resultados sin tarjeta envolvente', () => {
    const { container } = render(
      <ListPage header={<h1>Naves</h1>} search={<input aria-label="Buscar" />} filters={<button type="button">Estado</button>}>
        <p>Resultados</p>
      </ListPage>,
    );
    const page = container.querySelector('[data-pattern="list-page"]');
    expect(page).not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Buscar' }).parentElement?.className).toContain('max-w-180');
    expect(page?.className).not.toMatch(/bg-surface-container|rounded-xl/);
    const order = [screen.getByRole('heading', { name: 'Naves' }), screen.getByRole('textbox', { name: 'Buscar' }), screen.getByRole('button', { name: 'Estado' }), screen.getByText('Resultados')];
    order.slice(1).forEach((node, index) => expect(order[index]?.compareDocumentPosition(node) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING));
  });

  it('ResultCount es región en vivo (status) con el contador', () => {
    render(<ResultCount>5 paquetes</ResultCount>);
    expect(screen.getByRole('status')).toHaveTextContent('5 paquetes');
  });
});

describe('ActiveStatus (UI-SUITE-001 §4.5, PS-05)', () => {
  it('lo nominal calla: «Activo» con icono y sin relleno; lo inactivo, neutro', () => {
    const { container, rerender } = render(<ActiveStatus active />);
    expect(screen.getByText('Activo')).toBeInTheDocument();
    expect(container.firstElementChild?.className).not.toMatch(/bg-/);
    rerender(<ActiveStatus active={false} inactiveText="Inactiva" />);
    expect(screen.getByText('Inactiva')).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('text-on-surface-variant');
  });
});

describe('DockedActionBar (UI-SUITE-001 §4.4, PS-08)', () => {
  it('es una región con nombre y no sangra fuera de la columna', () => {
    render(
      <DockedActionBar label="Acciones del formulario" note="Guardar no envía nada.">
        <button type="button">Guardar</button>
      </DockedActionBar>,
    );
    const bar = screen.getByRole('region', { name: 'Acciones del formulario' });
    expect(bar.className).not.toMatch(/-mx-/);
    expect(within(bar).getByRole('button', { name: 'Guardar' })).toBeInTheDocument();
  });
});
