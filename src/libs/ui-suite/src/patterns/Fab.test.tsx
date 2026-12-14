import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from '../Button.tsx';
import { WIDTHS, setWidth } from '../testing/index.ts';
import { Fab, FabHost } from './Fab.tsx';

function renderWith(width: number, content: ReactNode) {
  setWidth(width);
  return render(
    <MemoryRouter>
      <FabHost>{content}</FabHost>
    </MemoryRouter>,
  );
}

const stack = (): HTMLElement => document.querySelector<HTMLElement>('[data-fab-stack]')!;

describe('Fab con el flag floating', () => {
  afterEach(() => setWidth(WIDTHS.expanded));

  it('en compact se acomoda solo en la pila fija de abajo a la derecha y se ve solo el icono', () => {
    renderWith(WIDTHS.compact, <Fab floating to="/nueva" icon="add" label="Nueva solicitud" />);
    const link = screen.getByRole('link', { name: 'Nueva solicitud' });
    expect(stack()).toContainElement(link);
    expect(stack().className).toContain('fixed');
    expect(stack().className).toContain('bottom-4');
    expect(stack().className).toContain('right-4');
    expect(link).toHaveAttribute('href', '/nueva');
    expect(link.className).toContain('w-14');
    expect(link.querySelector('.sr-only')).toHaveTextContent('Nueva solicitud');
  });

  it('en tableta (medium) también flota, con su texto visible', () => {
    renderWith(WIDTHS.medium, <Fab floating to="/nueva" icon="add" label="Nueva solicitud" />);
    const link = screen.getByRole('link', { name: 'Nueva solicitud' });
    expect(stack()).toContainElement(link);
    expect(link.querySelector('.sr-only')).toBeNull();
    expect(link.className).not.toContain('w-14');
  });

  it('varios se apilan: el primero queda abajo y el `order` mayor, más arriba', () => {
    renderWith(
      WIDTHS.compact,
      <>
        <Fab floating to="/a" icon="add" label="Primero" />
        <Fab floating to="/b" icon="edit" label="Tercero" order={2} />
        <Fab floating to="/c" icon="edit" label="Segundo" order={1} />
      </>,
    );
    expect(stack().className).toContain('flex-col-reverse');
    const orders = [...stack().querySelectorAll<HTMLElement>('a')].map((a) => [a.textContent, a.style.order]);
    expect(orders).toEqual([['Primero', '0'], ['Tercero', '2'], ['Segundo', '1']]);
  });

  it('en laptop (expanded) no flota: queda en línea, donde se coloque', () => {
    renderWith(WIDTHS.expanded, <Fab floating to="/nueva" icon="add" label="Nueva solicitud" />);
    const link = screen.getByRole('link', { name: 'Nueva solicitud' });
    expect(stack()).not.toContainElement(link);
    expect(link).toHaveTextContent('Nueva solicitud');
  });

  it('un Button existente con el flag también se acomoda: pila en teléfono (solo icono) y en línea en laptop', () => {
    const view = renderWith(WIDTHS.compact, <Button variant="filled" icon="list_alt" floating>Expedientes</Button>);
    const button = screen.getByRole('button', { name: 'Expedientes' });
    expect(stack()).toContainElement(button);
    expect(button.className).toContain('w-14');
    view.unmount();
    renderWith(WIDTHS.expanded, <Button variant="filled" icon="list_alt" floating>Expedientes</Button>);
    expect(stack()).not.toContainElement(screen.getByRole('button', { name: 'Expedientes' }));
  });

  it('sin el flag es un FAB en línea, donde se coloque, en cualquier tamaño', () => {
    renderWith(WIDTHS.compact, <Fab to="/nueva" icon="add" label="Nueva solicitud" />);
    expect(stack()).not.toContainElement(screen.getByRole('link', { name: 'Nueva solicitud' }));
  });
});
