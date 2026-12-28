import { WIDTHS } from '@suite/ui/testing';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SystemFrameProps } from './SystemFrame.tsx';
import { RAIL_COLLAPSED_KEY, renderFrame } from '../testing/frame-harness.tsx';

describe('SystemFrame: destinos activos y grupos del riel', () => {
  beforeEach(() => globalThis.localStorage.removeItem(RAIL_COLLAPSED_KEY));

  it('el destino está activo en sus subrutas y en sus `matchPrefixes`', () => {
    renderFrame({ path: '/mdm/organizaciones/nueva' });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Organizaciones' })).toHaveAttribute('aria-current', 'page');
  });

  it('las raíces declaradas en `matchPrefixes` también activan el destino', () => {
    renderFrame({ path: '/mdm/contactos/7' });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Personas' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail).getByRole('link', { name: 'Organizaciones' })).not.toHaveAttribute('aria-current');
  });

  it('contraído (medium): los estados y el anillo de foco del destino se pintan en su indicador, no en el enlace (G-601)', () => {
    renderFrame({ width: WIDTHS.medium });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    const destinations = [...rail.querySelectorAll('li a')];
    expect(destinations.length).toBeGreaterThan(1);
    for (const link of destinations) {
      expect(link.className).not.toMatch(/(?<![\w-])(?:state-layer|outline-[\w-]+)(?![\w-])/);
      const indicator = link.firstElementChild;
      expect(indicator).toHaveClass('state-layer-indicator', 'size-14', 'rounded-full');
    }
    expect(within(rail).getByRole('link', { name: 'Organizaciones' }).firstElementChild).toHaveClass('bg-primary-container');
  });

  describe('destinos agrupados (NavGroup)', () => {
    const GROUPED: Partial<SystemFrameProps> = {
      destinations: [
        { id: 'partes', label: 'Partes', items: [{ path: '/mdm/organizaciones', label: 'Organizaciones', icon: 'group' }] },
        {
          id: 'configuracion',
          label: 'Configuración',
          items: [
            { path: '/mdm/tipos-de-rol', label: 'Tipos de rol', icon: 'list_alt' },
            { path: '/mdm/sistemas-externos', label: 'Sistemas externos', icon: 'apps' },
          ],
        },
      ],
    };
    beforeEach(() => globalThis.localStorage.removeItem('suite.nav.groups.mdm'));

    it('expanded: cada grupo lleva su encabezado y su lista nombrada por él; el del destino activo no se pliega', () => {
      renderFrame({ props: GROUPED });
      const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
      expect(within(rail).getByRole('list', { name: 'Partes' })).toBeInTheDocument();
      expect(within(rail).queryByRole('button', { name: 'Partes' })).not.toBeInTheDocument();
      expect(within(rail).getByRole('button', { name: 'Configuración' })).toHaveAttribute('aria-expanded', 'true');
      expect(within(rail).getByRole('link', { name: 'Organizaciones' })).toHaveAttribute('aria-current', 'page');
    });

    it('expanded: el encabezado pliega y despliega su grupo y lo recuerda por sistema', async () => {
      const { user } = renderFrame({ props: GROUPED });
      const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
      await user.click(within(rail).getByRole('button', { name: 'Configuración' }));
      expect(within(rail).getByRole('button', { name: 'Configuración' })).toHaveAttribute('aria-expanded', 'false');
      expect(within(rail).queryByRole('link', { name: 'Tipos de rol' })).not.toBeInTheDocument();
      expect(globalThis.localStorage.getItem('suite.nav.groups.mdm')).toBe('["configuracion"]');
      await user.click(within(rail).getByRole('button', { name: 'Configuración' }));
      expect(within(rail).getByRole('link', { name: 'Tipos de rol' })).toBeVisible();
      expect(globalThis.localStorage.getItem('suite.nav.groups.mdm')).toBe('[]');
    });

    it('expanded: un grupo plegado se abre solo al entrar en uno de sus destinos', () => {
      globalThis.localStorage.setItem('suite.nav.groups.mdm', '["configuracion"]');
      renderFrame({ props: GROUPED, path: '/mdm/tipos-de-rol' });
      const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
      expect(within(rail).getByRole('link', { name: 'Tipos de rol' })).toHaveAttribute('aria-current', 'page');
      expect(within(rail).queryByRole('button', { name: 'Configuración' })).not.toBeInTheDocument();
    });

    it('medium: sin encabezados, todos los destinos visibles y cada lista nombrada por su grupo', () => {
      globalThis.localStorage.setItem('suite.nav.groups.mdm', '["configuracion"]');
      renderFrame({ props: GROUPED, width: WIDTHS.medium });
      const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
      expect(within(rail).queryByRole('button', { name: 'Configuración' })).not.toBeInTheDocument();
      expect(within(rail).getByRole('list', { name: 'Configuración' })).toBeInTheDocument();
      expect(within(rail).getByRole('link', { name: 'Sistemas externos' })).toBeInTheDocument();
    });

    it('el FAB de compact aparece en el primer nivel de un destino agrupado', () => {
      renderFrame({ props: GROUPED, width: WIDTHS.compact, path: '/mdm/sistemas-externos' });
      expect(screen.getByRole('link', { name: 'Nueva organización' })).toBeInTheDocument();
    });
  });

  describe('grupos que el riel contraído pinta como un solo destino (collapsedAs)', () => {
    const MAESTROS = { path: '/sil/master-catalogs', label: 'Maestros', icon: 'storage' } as const;
    const COLLAPSIBLE: Partial<SystemFrameProps> = {
      systemName: 'SIL',
      primaryAction: undefined,
      destinations: [
        { path: '/sil/files', label: 'Expedientes', icon: 'list_alt' },
        {
          id: 'maestros-sil',
          label: 'Maestros de SIL',
          collapsedAs: MAESTROS,
          items: [
            { path: '/sil/master-catalogs/vessels', label: 'Naves' },
            { path: '/sil/master-catalogs/voyages', label: 'Viajes' },
          ],
        },
        { id: 'maestros-mdm', label: 'Maestros de MDM (consulta)', collapsedAs: MAESTROS, defaultCollapsed: true, items: [{ path: '/sil/master-catalogs/customers', label: 'Clientes' }] },
        { id: 'vacio', label: 'Sin destinos', items: [] },
      ],
    };
    beforeEach(() => {
      globalThis.localStorage.removeItem('suite.nav.groups.sil');
      globalThis.localStorage.removeItem('suite.nav.groups.sil.abiertos');
    });

    it('contraído (medium): los dos grupos son UN destino «Maestros», activo en la pantalla de un hijo', () => {
      renderFrame({ props: COLLAPSIBLE, width: WIDTHS.medium, path: '/sil/master-catalogs/customers' });
      const rail = screen.getByRole('navigation', { name: 'Navegación de SIL' });
      const masters = within(rail).getAllByRole('link', { name: 'Maestros' });
      expect(masters).toHaveLength(1);
      expect(masters[0]).toHaveAttribute('href', '/sil/master-catalogs');
      expect(masters[0]).toHaveAttribute('aria-current', 'true');
      expect(within(rail).queryByRole('link', { name: 'Naves' })).not.toBeInTheDocument();
      expect(within(rail).queryByRole('list', { name: 'Sin destinos' })).not.toBeInTheDocument();
      expect(within(rail).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual(['Expedientes', 'Maestros']);
    });

    it('contraído: en su propia pantalla, «Maestros» es la página actual', () => {
      renderFrame({ props: COLLAPSIBLE, width: WIDTHS.medium, path: '/sil/master-catalogs' });
      expect(within(screen.getByRole('navigation', { name: 'Navegación de SIL' })).getByRole('link', { name: 'Maestros' })).toHaveAttribute('aria-current', 'page');
    });

    it('expandido: los dos grupos con sus hijos sin icono; el de MDM arranca plegado y se abre al pedirlo', async () => {
      const { user } = renderFrame({ props: COLLAPSIBLE, path: '/sil/master-catalogs/vessels' });
      const rail = screen.getByRole('navigation', { name: 'Navegación de SIL' });
      const ships = within(rail).getByRole('link', { name: 'Naves' });
      expect(ships).toHaveAttribute('aria-current', 'page');
      expect(ships.querySelector('svg')).toBeNull();
      expect(within(rail).queryByRole('link', { name: 'Maestros' })).not.toBeInTheDocument();
      const mdm = within(rail).getByRole('button', { name: 'Maestros de MDM (consulta)' });
      expect(mdm).toHaveAttribute('aria-expanded', 'false');
      expect(within(rail).queryByRole('link', { name: 'Clientes' })).not.toBeInTheDocument();
      expect(within(rail).queryByRole('button', { name: 'Sin destinos' })).not.toBeInTheDocument();
      await user.click(mdm);
      expect(within(rail).getByRole('link', { name: 'Clientes' })).toBeVisible();
      expect(globalThis.localStorage.getItem('suite.nav.groups.sil.abiertos')).toBe('["maestros-mdm"]');
      // La clave de siempre no cambia: un sistema sin `defaultCollapsed` sigue igual.
      expect(globalThis.localStorage.getItem('suite.nav.groups.sil')).toBeNull();
    });

    it('expandido: el grupo plegado de inicio se ve abierto si contiene la pantalla activa', () => {
      renderFrame({ props: COLLAPSIBLE, path: '/sil/master-catalogs/customers' });
      const rail = screen.getByRole('navigation', { name: 'Navegación de SIL' });
      expect(within(rail).getByRole('link', { name: 'Clientes' })).toHaveAttribute('aria-current', 'page');
    });

    it('la pantalla del destino del grupo contraído es de primer nivel (FAB de compact)', () => {
      renderFrame({ props: { ...COLLAPSIBLE, primaryAction: { path: '/sil/new', label: 'Nuevo', icon: 'add' } }, width: WIDTHS.compact, path: '/sil/master-catalogs' });
      expect(screen.getByRole('link', { name: 'Nuevo' })).toBeInTheDocument();
    });
  });
});
