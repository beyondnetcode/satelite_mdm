import { WIDTHS } from '@suite/ui/testing';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeaveGuard } from '../LeaveGuardContext.tsx';
import type { SystemFrameProps } from './SystemFrame.tsx';
import { useSystemFrame } from './SystemFrameContext.tsx';
import { RAIL_COLLAPSED_KEY, WithCompactHeader, renderFrame } from '../testing/frame-harness.tsx';

describe('SystemFrame: compact y unidad de negocio del perfil', () => {
  beforeEach(() => globalThis.localStorage.removeItem(RAIL_COLLAPSED_KEY));

  describe('compact', () => {
    it('la hoja «Tu sesión» es estado del marco: la abre el avatar y el contexto la refleja', async () => {
      function SheetState() {
        const frame = useSystemFrame();
        return <p>{frame?.sessionSheetOpen === true ? 'Hoja abierta' : 'Hoja cerrada'}</p>;
      }
      const { user } = renderFrame({ width: WIDTHS.compact, content: <SheetState /> });
      expect(screen.getByText('Hoja cerrada')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cuenta de Rosa Medina' }));
      expect(screen.getByRole('dialog', { name: 'Tu sesión' })).toBeInTheDocument();
      expect(screen.getByText('Hoja abierta')).toBeInTheDocument();
    });

    it('sin riel visible: botón de menú, y el FAB flotante solo en la pantalla de primer nivel (R-18)', () => {
      renderFrame({ width: WIDTHS.compact });
      expect(screen.getByRole('button', { name: 'Abrir menú de navegación' })).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('navigation', { name: 'Navegación de MDM' })).not.toBeInTheDocument();
      const fab = screen.getByRole('link', { name: 'Nueva organización' });
      expect(fab.className).toContain('fixed');
      expect(fab).toHaveTextContent('Nueva organización');
    });

    it('fuera de la pantalla de primer nivel no hay FAB flotante; el sistema puede elegir dónde', () => {
      renderFrame({ width: WIDTHS.compact, path: '/mdm/business-partners/7' });
      expect(screen.queryByRole('link', { name: 'Nueva organización' })).not.toBeInTheDocument();
    });

    it('el sistema decide dónde va el FAB flotante y qué pantallas cubren la barra', () => {
      renderFrame({ width: WIDTHS.compact, path: '/mdm/business-partners/7', props: { showCompactFab: () => true, hidesBarInCompact: (path) => path.endsWith('/7') } });
      expect(screen.getByRole('link', { name: 'Nueva organización' })).toBeInTheDocument();
      expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    });

    it('el cajón abre con los destinos, el FAB y «Ir al portal», y se cierra al elegir un destino', async () => {
      const { user } = renderFrame({ width: WIDTHS.compact });
      await user.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }));
      const drawer = screen.getByRole('dialog', { name: 'Navegación de MDM' });
      const nav = within(drawer).getByRole('navigation', { name: 'Navegación de MDM' });
      expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Nueva organización', 'Organizaciones', 'Personas', 'Ir al portal']);
      await user.click(within(nav).getByRole('link', { name: 'Personas' }));
      expect(screen.getByRole('heading', { level: 1, name: 'Pantalla /mdm/personas' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Navegación de MDM' })).not.toBeInTheDocument();
    });

    it('sin «Ir al portal» (D-081) la marca encabeza el cajón, cierra el cajón y pasa por la salida protegida', async () => {
      const request = vi.fn<LeaveGuard['request']>();
      const { user } = renderFrame({ width: WIDTHS.compact, content: <WithCompactHeader />, props: { portalLink: false }, guard: { request } });
      // La pantalla con cabecera propia oculta la marca de la barra: la salida al portal queda en el cajón.
      expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'Suite, inicio' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Abrir menú desde la pantalla' }));
      const drawer = screen.getByRole('dialog', { name: 'Navegación de MDM' });
      const nav = within(drawer).getByRole('navigation', { name: 'Navegación de MDM' });
      expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Nueva organización', 'Organizaciones', 'Personas']);
      const brand = within(drawer).getByRole('link', { name: 'Suite, inicio' });
      expect(brand).toHaveTextContent('Suite');
      await user.click(brand);
      expect(request).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog', { name: 'Navegación de MDM' })).not.toBeInTheDocument();
      act(() => request.mock.calls[0]?.[0]());
      expect(screen.getByRole('heading', { name: 'Portal' })).toBeInTheDocument();
    });

    it('rol y sede van en el menú de cuenta', async () => {
      const { user } = renderFrame({ width: WIDTHS.compact });
      await user.click(screen.getByRole('button', { name: 'Cuenta de Rosa Medina' }));
      expect(screen.getByText('Rol:').parentElement).toHaveTextContent('Rol:Analista de datos maestros');
      expect(screen.getByText('Sede:').parentElement).toHaveTextContent('Sede:Callao');
    });

    it('una pantalla que registra su cabecera sustituye al menú y al nombre del sistema', () => {
      renderFrame({ width: WIDTHS.compact, content: <WithCompactHeader /> });
      expect(screen.queryByRole('button', { name: 'Abrir menú de navegación' })).not.toBeInTheDocument();
      expect(within(screen.getByRole('banner')).queryByText('MDM')).not.toBeInTheDocument();
    });

    describe('UI-04 y R-18 al desplazar', () => {
      afterEach(() => vi.unstubAllGlobals());

      it('la barra pasa a surface-container y el FAB se contrae a icono sin cambiar su nombre accesible', () => {
        let notify: ((entries: Array<{ isIntersecting: boolean }>) => void) | undefined;
        class FakeObserver {
          constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
            notify = callback;
          }
          observe = vi.fn();
          disconnect = vi.fn();
        }
        vi.stubGlobal('IntersectionObserver', FakeObserver);
        renderFrame({ width: WIDTHS.compact });
        const bar = screen.getByRole('banner');
        expect(bar).not.toHaveAttribute('data-scrolled');
        act(() => notify?.([{ isIntersecting: false }]));
        expect(bar).toHaveAttribute('data-scrolled');
        const fab = screen.getByRole('link', { name: 'Nueva organización' });
        expect(fab.querySelector('.sr-only')).toHaveTextContent('Nueva organización');
      });
    });
  });

  describe('unidad de negocio del perfil (organizacion_arch#ADR-0296 D6.4)', () => {
    const SCOPED: Partial<SystemFrameProps> = { signIn: { fullName: 'Rosa Medina', roleLabel: 'Analista de datos maestros', site: 'Callao', businessUnit: { code: 'ADUANAS' } } };

    it('desde medium la barra dice rol, sede y unidad del perfil vigente; el nombre va en el avatar (PS-11)', () => {
      renderFrame({ width: WIDTHS.medium, props: SCOPED });
      expect(within(screen.getByRole('banner')).getByText('Analista de datos maestros · Callao · ADUANAS')).toBeInTheDocument();
    });

    it('un perfil sin acotar dice «Todas las unidades», como la sede sin fijar dice «Todas las sedes»', () => {
      renderFrame({ props: { signIn: { fullName: 'Rosa Medina', roleLabel: 'Analista de datos maestros', site: 'Callao', businessUnit: null } } });
      expect(within(screen.getByRole('banner')).getByText('Analista de datos maestros · Callao · Todas las unidades')).toBeInTheDocument();
    });

    it('el menú de cuenta nombra cada dato como término y valor, también desde medium, donde la barra puede truncarlo (WCAG 1.3.1, 1.4.10)', async () => {
      const { user } = renderFrame({ props: SCOPED });
      await user.click(screen.getByRole('button', { name: 'Cuenta de Rosa Medina' }));
      const terms = screen.getAllByRole('term').map((term) => [term.textContent, term.nextElementSibling?.textContent]);
      expect(terms).toEqual([
        ['Rol:', 'Analista de datos maestros'],
        ['Sistema:', 'MDM'],
        ['Sede:', 'Callao'],
        ['Unidad:', 'ADUANAS'],
      ]);
      // Responsivo por CSS: jsdom no aplica Tailwind, así que lo que se comprueba es que la lista no se oculta desde medium.
      expect(screen.getByText('Unidad:').closest('dl')).not.toHaveClass('medium:hidden');
    });

    it('sin la unidad, la barra y el menú siguen como antes (un sistema que aún no la pasa)', async () => {
      const { user } = renderFrame({ width: WIDTHS.compact });
      await user.click(screen.getByRole('button', { name: 'Cuenta de Rosa Medina' }));
      expect(screen.queryByText('Unidad:')).not.toBeInTheDocument();
      expect(screen.queryByText('Sistema:')).not.toBeInTheDocument();
    });

    it('el código se pinta como texto: un código con marcado no crea elementos', () => {
      renderFrame({ props: { signIn: { fullName: 'Rosa Medina', roleLabel: 'Analista', site: 'Callao', businessUnit: { code: '<img src=x>' } } } });
      const banner = screen.getByRole('banner');
      expect(within(banner).getByText('Analista · Callao · <img src=x>')).toBeInTheDocument();
      expect(banner.querySelector('img[src="x"]')).toBeNull();
    });
  });
});
