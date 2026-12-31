import { WIDTHS } from '@suite/ui/testing';
import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeaveGuard } from '../LeaveGuardContext.tsx';
import { RAIL_COLLAPSED_KEY, renderFrame } from '../testing/frame-harness.tsx';

describe('SystemFrame: marco común de un sistema (ADR-0245 D4.1)', () => {
  beforeEach(() => globalThis.localStorage.removeItem(RAIL_COLLAPSED_KEY));

  it('expanded: menú de 256 dp con el FAB extendido arriba y los destinos, y el botón para plegarlo', () => {
    renderFrame();
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(rail.parentElement?.className).toContain('drawer-width');
    const links = within(rail).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Nueva organización', 'Organizaciones', 'Personas']);
    expect(links[0]).toHaveAttribute('href', '/mdm/business-partners/new');
    expect(within(rail).getByRole('link', { name: 'Organizaciones' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail).getByRole('link', { name: 'Personas' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: 'Plegar menú de navegación' })).toHaveAttribute('aria-expanded', 'true');
    // El botón va en el riel, al pie (D-994), no en la cabecera de la suite (ADR-0245 D4.1).
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: /menú de navegación/ })).not.toBeInTheDocument();
    expect(screen.getByText('Suite')).toBeInTheDocument();
  });

  it('expanded: el botón pliega el riel a 96 dp, lo recuerda y lo vuelve a desplegar', async () => {
    globalThis.localStorage.removeItem('suite.rail.collapsed');
    const { user } = renderFrame();
    await user.click(screen.getByRole('button', { name: 'Plegar menú de navegación' }));
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(rail.parentElement?.className).toContain('w-24');
    expect(screen.getByRole('button', { name: 'Desplegar menú de navegación' })).toHaveAttribute('aria-expanded', 'false');
    // El botón del pie cambia de elemento al plegar: el foco pasa al nuevo y no se pierde (WCAG 2.4.3).
    expect(screen.getByRole('button', { name: 'Desplegar menú de navegación' })).toHaveFocus();
    expect(globalThis.localStorage.getItem('suite.rail.collapsed')).toBe('1');
    // Plegado, cada destino es de solo icono: sin texto visible, con su nombre accesible y en el tooltip (D-080).
    const organizations = within(rail).getByRole('link', { name: 'Organizaciones' });
    expect(organizations).toHaveTextContent(/^$/);
    expect(organizations).toHaveAttribute('aria-current', 'page');
    await user.hover(organizations);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Organizaciones');
    await user.click(screen.getByRole('button', { name: 'Desplegar menú de navegación' }));
    expect(within(rail).getByRole('link', { name: 'Organizaciones' })).toHaveTextContent('Organizaciones');
    expect(rail.parentElement?.className).toContain('drawer-width');
    expect(globalThis.localStorage.getItem('suite.rail.collapsed')).toBe('0');
  });

  it('medium: riel contraído de 96 dp con el FAB de solo icono, que conserva el nombre accesible, y el botón de menú arriba', () => {
    renderFrame({ width: WIDTHS.medium });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(rail.parentElement?.className).toContain('w-24');
    const fab = within(rail).getByRole('link', { name: 'Nueva organización' });
    expect(fab).not.toHaveTextContent('Nueva organización');
    for (const name of ['Organizaciones', 'Personas']) expect(within(rail).getByRole('link', { name })).toHaveTextContent(/^$/);
    const menu = screen.getByRole('button', { name: 'Abrir menú de navegación' });
    expect(menu).toHaveAttribute('aria-haspopup', 'dialog');
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: /menú de navegación/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Plegar|Desplegar/ })).not.toBeInTheDocument();
  });

  it('medium: el botón de menú abre el riel expandido modal con el FAB extendido y los destinos, sin «Ir al portal» (D-080)', async () => {
    const { user } = renderFrame({ width: WIDTHS.medium });
    const menu = screen.getByRole('button', { name: 'Abrir menú de navegación' });
    await user.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    const modal = screen.getByRole('dialog', { name: 'Navegación de MDM' });
    const nav = within(modal).getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Nueva organización', 'Organizaciones', 'Personas']);
    await user.click(within(modal).getByRole('button', { name: 'Cerrar menú de navegación' }));
    expect(screen.queryByRole('dialog', { name: 'Navegación de MDM' })).not.toBeInTheDocument();
    expect(menu).toHaveAttribute('aria-expanded', 'false');
  });

  it('sin acción principal no hay FAB en ningún tamaño, y el riel conserva su botón de menú', () => {
    renderFrame({ props: { primaryAction: undefined } });
    expect(screen.queryByRole('link', { name: 'Nueva organización' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plegar menú de navegación' })).toBeInTheDocument();
  });

  it('desde medium la cabecera sigue el orden de la suite: conmutador, marca, sistema, perfil, ayuda y cuenta, sobre surface-container', () => {
    renderFrame({ width: WIDTHS.medium });
    const header = screen.getByRole('banner');
    expect(header.className).toContain('bg-surface-container');
    expect(header.className).not.toMatch(/shadow/);
    expect(within(header).getByText('MDM')).toBeInTheDocument();
    expect(within(header).getByText('Analista de datos maestros · Callao')).toBeInTheDocument();
    const order = [...header.querySelectorAll('a, button')].map((control) => control.getAttribute('aria-label') ?? control.textContent);
    expect(order).toEqual(['Ir al portal', 'Suite, inicio', 'Idioma: Español', 'Ayuda', 'Cuenta de Rosa Medina']);
  });

  it('sin «Ir al portal» (SIL, D-081) la cabecera empieza por la marca, que es la salida al portal', () => {
    renderFrame({ width: WIDTHS.medium, props: { portalLink: false } });
    const header = screen.getByRole('banner');
    const order = [...header.querySelectorAll('a, button')].map((control) => control.getAttribute('aria-label') ?? control.textContent);
    expect(order).toEqual(['Suite, inicio', 'Idioma: Español', 'Ayuda', 'Cuenta de Rosa Medina']);
    expect(within(header).getByRole('link', { name: 'Suite, inicio' })).toHaveAttribute('href', '/');
  });

  it('la campana de la suite aparece salvo que el sistema la apague', () => {
    renderFrame({ props: { notifications: true } });
    expect(screen.getByRole('button', { name: /Notificaciones/ })).toBeInTheDocument();
  });

  it('el menú de cuenta recibe los ítems del sistema antes de «Cerrar sesión»', async () => {
    const { user } = renderFrame({ props: { accountExtras: <p>Herramientas de prueba</p> } });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Rosa Medina' }));
    expect(screen.getByText('Herramientas de prueba')).toBeInTheDocument();
    const signOut = screen.getByRole('button', { name: 'Cerrar sesión' });
    expect(signOut.parentElement?.lastElementChild).toBe(signOut);
  });

  it('el primer foco es el salto al contenido, que apunta a `<main>` enfocable por programa (WCAG 2.4.1)', async () => {
    const { user } = renderFrame();
    await user.tab();
    const skip = screen.getByRole('link', { name: 'Ir al contenido principal' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#contenido');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'contenido');
    expect(main).toHaveAttribute('tabindex', '-1');
  });

  it('al cambiar de pantalla desde el riel el foco pasa a `<main>`', async () => {
    const { user } = renderFrame();
    await user.click(within(screen.getByRole('navigation', { name: 'Navegación de MDM' })).getByRole('link', { name: 'Personas' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Pantalla /mdm/personas' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('la clave de pantalla del sistema evita robar el foco al cambiar solo de pestaña', async () => {
    const { user } = renderFrame({ path: '/mdm/personas/1', props: { screenKey: (path) => path.split('/').slice(0, 3).join('/') } });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    await user.click(within(rail).getByRole('link', { name: 'Personas' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Pantalla /mdm/personas' })).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveFocus();
  });

  it('salir al portal (conmutador o marca) pasa por la salida protegida del sistema', async () => {
    const request = vi.fn<LeaveGuard['request']>();
    const { user } = renderFrame({ guard: { request } });
    await user.click(screen.getByRole('link', { name: 'Ir al portal' }));
    await user.click(screen.getByRole('link', { name: 'Suite, inicio' }));
    expect(request).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('heading', { name: 'Portal' })).not.toBeInTheDocument();
    act(() => request.mock.calls[0]?.[0]());
    expect(screen.getByRole('heading', { name: 'Portal' })).toBeInTheDocument();
  });
});
