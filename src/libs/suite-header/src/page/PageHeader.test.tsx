import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { WIDTHS, setWidth } from '@suite/ui/testing';
import { PageHeader } from './PageHeader.tsx';

/** La pantalla de destino: título con foco al llegar y un campo de texto, como «Nueva solicitud». */
function Destination() {
  return (
    <main>
      <PageHeader title="Nueva solicitud" focusTitle />
      <label>
        Expediente
        <input type="text" />
      </label>
    </main>
  );
}

/** Navega desde una pantalla con un enlace (PUSH) y retiene el cuadro en que el título tomaría el foco. */
async function arrive(): Promise<() => void> {
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => undefined);
  render(
    <MemoryRouter initialEntries={['/origin']}>
      <Routes>
        <Route path="/origin" element={<Link to="/new">Agregar solicitud</Link>} />
        <Route path="/new" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('link', { name: 'Agregar solicitud' }));
  await screen.findByRole('heading', { level: 1, name: 'Nueva solicitud' });
  return () => act(() => frames.splice(0).forEach((frame) => frame(performance.now())));
}

describe('PageHeader: el foco al llegar a la pantalla (WCAG 2.4.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('va al título en el cuadro siguiente si nadie lo movió', async () => {
    const nextFrame = await arrive();
    nextFrame();
    expect(screen.getByRole('heading', { level: 1, name: 'Nueva solicitud' })).toHaveFocus();
  });

  it('no se lo quita a un campo que la persona ya enfocó y en el que escribió antes de ese cuadro (G-1490)', async () => {
    const nextFrame = await arrive();
    const field = screen.getByRole('textbox', { name: 'Expediente' });
    await userEvent.type(field, 'EXP-00023');
    nextFrame();
    expect(field).toHaveFocus();
    expect(field).toHaveValue('EXP-00023');
  });
});

describe('PageHeader: acción principal y destinos del riel (UI-SUITE-001 §4.1, PS-01 y PS-04)', () => {
  afterEach(() => {
    cleanup();
  });

  function renderHeader(width: number, props: Partial<Parameters<typeof PageHeader>[0]> = {}) {
    setWidth(width);
    render(
      <MemoryRouter>
        <PageHeader title="Paquetes" primaryAction={{ label: 'Nuevo paquete', to: '/service-packages/new' }} {...props} />
      </MemoryRouter>,
    );
  }

  it('desde medium la acción principal es un botón relleno en la cabecera, no flotante', () => {
    renderHeader(WIDTHS.expanded);
    const action = screen.getByRole('link', { name: 'Nuevo paquete' });
    expect(action).toHaveAttribute('href', '/service-packages/new');
    expect(action.closest('header')).not.toBeNull();
    expect(action.className).not.toContain('fixed');
  });

  it('en compact la acción principal es un FAB extendido fijo, fuera de la cabecera, con su texto', () => {
    renderHeader(WIDTHS.compact);
    const action = screen.getByRole('link', { name: 'Nuevo paquete' });
    expect(action).toHaveTextContent('Nuevo paquete');
    expect(action.className).toContain('fixed');
    expect(action.closest('header')).toBeNull();
  });

  it('sin backTo no hay «Volver»: un destino del riel es la raíz de su navegación', () => {
    renderHeader(WIDTHS.expanded);
    expect(screen.queryByRole('link', { name: 'Volver' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Paquetes' })).toBeInTheDocument();
  });
});
