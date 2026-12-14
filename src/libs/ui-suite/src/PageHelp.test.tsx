import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageHelp } from './PageHelp.tsx';

const HELP = { summary: 'El régimen es el marco legal de la operación.', points: ['Cada tipo pertenece a un régimen.'] } as const;
const NAME = 'Qué es esta pantalla';

function renderHelp() {
  return render(
    <>
      <h1>Tipos de operación</h1>
      <PageHelp help={HELP}>
        <a href="#regimenes">Ver regímenes</a>
      </PageHelp>
      <button type="button">Después</button>
    </>,
  );
}

const trigger = () => screen.getByRole('button', { name: NAME });
const panel = () => document.getElementById(trigger().getAttribute('aria-controls') ?? '');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PageHelp: ayuda de pantalla (toggletip, D-1061)', () => {
  it('empieza cerrada: botón con aria-expanded="false" que controla un globo oculto', () => {
    renderHelp();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(panel()).not.toBeNull();
    expect(panel()).not.toBeVisible();
    expect(screen.queryByText(HELP.summary)).not.toBeVisible();
  });

  it('se fija con un clic y se cierra con otro', async () => {
    const user = userEvent.setup();
    renderHelp();
    await user.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(HELP.summary)).toBeVisible();
    expect(screen.getByText(HELP.points[0])).toBeVisible();
    await user.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(HELP.summary)).not.toBeVisible();
  });

  it('con el teclado: se abre al enfocar, Intro y Espacio la fijan y la sueltan, Escape la cierra', async () => {
    const user = userEvent.setup();
    renderHelp();
    await user.tab();
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Enter}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Enter}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard(' ');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveFocus();
  });

  it('Tab llega a los enlaces del globo y salir de él lo cierra', async () => {
    const user = userEvent.setup();
    renderHelp();
    await user.click(trigger());
    await user.tab();
    expect(screen.getByRole('link', { name: 'Ver regímenes' })).toHaveFocus();
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Después' })).toHaveFocus();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('al pasar el puntero se muestra; llevar el puntero al texto no la cierra; salir sí (WCAG 1.4.13)', async () => {
    const user = userEvent.setup();
    renderHelp();
    await user.hover(trigger());
    await vi.waitFor(() => expect(trigger()).toHaveAttribute('aria-expanded', 'true'));
    // Como el navegador: el puntero sale del botón hacia el texto (`relatedTarget`), que es hijo del mismo contenedor.
    const text = screen.getByText(HELP.summary);
    fireEvent.mouseOut(trigger(), { relatedTarget: text });
    fireEvent.mouseOver(text, { relatedTarget: trigger() });
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.mouseOut(text, { relatedTarget: screen.getByRole('heading', { level: 1 }) });
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('Escape la descarta aunque la haya abierto el puntero y el foco esté en otra parte', async () => {
    const user = userEvent.setup();
    renderHelp();
    await user.hover(trigger());
    await vi.waitFor(() => expect(trigger()).toHaveAttribute('aria-expanded', 'true'));
    await user.keyboard('{Escape}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('un clic fuera la cierra', async () => {
    const user = userEvent.setup();
    renderHelp();
    await user.click(trigger());
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('no guarda nada en el navegador: cada visita empieza cerrada y un almacenamiento que falla no la afecta', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota agotada');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const user = userEvent.setup();
    const { unmount } = renderHelp();
    await user.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    unmount();
    renderHelp();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(setItem).not.toHaveBeenCalled();
  });
});
