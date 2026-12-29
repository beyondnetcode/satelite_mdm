import type { MdmRole } from '@mdm/contracts';
import { WIDTHS } from '@suite/ui/testing';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderMdm } from '../../testing/mdm-harness.tsx';

function rail(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Navegación de MDM' });
}

/**
 * La barra superior del marco. jsdom también expone como «banner» el `header` de `PageHeader`, aunque esté dentro de `main`
 * (un navegador no lo hace): la barra es el único que no es la cabecera de la pantalla.
 */
function frameBar(): HTMLElement {
  const bars = screen.getAllByRole('banner').filter((header) => header.dataset.pattern !== 'page-header');
  expect(bars).toHaveLength(1);
  return bars[0]!;
}

describe('Marco de MDM: el mismo riel que SIL (UI-MDM-001 §3.1, G-584)', () => {
  it('la cabecera lleva un acceso fijo a la configuración, antes de «Ayuda», en todos los tamaños (D-053)', async () => {
    for (const width of [WIDTHS.compact, WIDTHS.expanded]) {
      const { unmount } = renderMdm({ path: '/mdm/servicios', width });
      await screen.findByRole('heading', { level: 1, name: 'Servicios' });
      const studio = within(frameBar()).getByRole('link', { name: 'Configuración de MDM' });
      expect(studio).toHaveAttribute('href', '/mdm/configuracion');
      const help = within(frameBar()).getByRole('button', { name: 'Ayuda' });
      expect(studio.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      unmount();
    }
  });

  it('la entrada de la configuración lleva a su primera sección (D-061)', async () => {
    renderMdm({ path: '/mdm/configuracion' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Conexiones' })).toBeInTheDocument();
    expect(within(rail()).getByRole('link', { name: 'Conexiones' })).toHaveAttribute('aria-current', 'page');
  });

  it('la marca no se edita en MDM: es de toda la suite (D-063)', async () => {
    renderMdm({ path: '/mdm/configuracion/marca' });
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
    expect(within(rail()).queryByRole('link', { name: 'Marca del tenant' })).not.toBeInTheDocument();
  });

  it('«Comunicación y red» no va en el riel, pero en desarrollo se abre por su dirección (D-062)', async () => {
    renderMdm({ path: '/mdm/configuracion/comunicacion' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Comunicación y red' })).toBeInTheDocument();
    expect(within(rail()).queryByRole('link', { name: 'Comunicación y red' })).not.toBeInTheDocument();
  });

  it('el riel agrupa los veintiséis destinos de quien administra en Partes, Ubicaciones, Comercio exterior, Servicios, Catálogos y Configuración, con «Servicios» activo', async () => {
    renderMdm({ path: '/mdm/servicios' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' })).toBeInTheDocument();
    const groups = ['Partes', 'Ubicaciones', 'Comercio exterior', 'Servicios', 'Catálogos', 'Configuración'].map((name) =>
      within(within(rail()).getByRole('list', { name })).getAllByRole('link').map((link) => link.textContent),
    );
    expect(groups).toEqual([['Socios de negocio', 'Inquilinos'], ['Geografía', 'Sitios', 'Puertos', 'Puertos e instituciones'], ['Tipos de operación', 'Contenedores', 'Clases IMO', 'Tipos de carga', 'Naves', 'Productos'], ['Servicios', 'Categorías de servicio', 'Unidades de medida'], ['Tipos de rol', 'Tipos de relación', 'Tipos de documento', 'Tipos de contacto', 'Unidades de negocio', 'Sistemas', 'Configuración regional', 'Monedas', 'Esquemas de código', 'Fuentes y licencias'], ['Conexiones']]);
    expect(within(rail()).getByRole('link', { name: 'Servicios' })).toHaveAttribute('aria-current', 'page');
    const studio = within(within(rail()).getByRole('list', { name: 'Configuración' }));
    expect(studio.getByRole('link', { name: 'Conexiones' })).toHaveAttribute('href', '/mdm/configuracion/conexiones');
    expect(within(rail()).getAllByRole('link')).toHaveLength(26);
  });

  it('el responsable de MDM ve los veintiocho destinos, con los tributarios en Servicios y «Tipos de contacto» en Catálogos', async () => {
    renderMdm({ path: '/mdm/servicios', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' })).toBeInTheDocument();
    const services = within(within(rail()).getByRole('list', { name: 'Servicios' })).getAllByRole('link');
    expect(services.map((link) => link.textContent)).toEqual(['Servicios', 'Categorías de servicio', 'Unidades de medida', 'Afectaciones IGV', 'Detracciones']);
    expect(within(within(rail()).getByRole('list', { name: 'Catálogos' })).getByRole('link', { name: 'Tipos de contacto' })).toHaveAttribute('href', '/mdm/tipos-de-contacto');
    expect(within(rail()).getAllByRole('link')).toHaveLength(28);
  });

  it('«Tipos de contacto» (P-MDM-09) va en Catálogos, activo en su dirección y con un icono que no repite otro destino', async () => {
    renderMdm({ path: '/mdm/tipos-de-contacto', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de contacto' })).toBeInTheDocument();
    const settings = within(rail()).getByRole('list', { name: 'Catálogos' });
    expect(within(settings).getByRole('link', { name: 'Tipos de contacto' })).toHaveAttribute('aria-current', 'page');
    const icons = within(rail())
      .getAllByRole('link')
      .map((link) => link.querySelector('svg path')?.getAttribute('d'));
    expect(new Set(icons).size).toBe(icons.length);
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s: sin `party.catalog_admin`, «Tipos de contacto» no figura en el riel', async (role) => {
    renderMdm({ role });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    expect(within(rail()).queryByRole('link', { name: 'Tipos de contacto' })).not.toBeInTheDocument();
  });

  it('«Unidades de negocio» (P-MDM-10) sigue a «Tipos de contacto», activa en su dirección y con un icono que no repite otro destino', async () => {
    renderMdm({ path: '/mdm/unidades-de-negocio', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Unidades de negocio' })).toBeInTheDocument();
    const settings = within(rail()).getByRole('list', { name: 'Catálogos' });
    expect(within(settings).getByRole('link', { name: 'Unidades de negocio' })).toHaveAttribute('aria-current', 'page');
    const names = within(settings)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names.indexOf('Unidades de negocio')).toBe(names.indexOf('Tipos de contacto') + 1);
    const icons = within(rail())
      .getAllByRole('link')
      .map((link) => link.querySelector('svg path')?.getAttribute('d'));
    expect(new Set(icons).size).toBe(icons.length);
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s: sin `party.catalog_admin`, «Unidades de negocio» no figura en el riel', async (role) => {
    renderMdm({ role });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    expect(within(rail()).queryByRole('link', { name: 'Unidades de negocio' })).not.toBeInTheDocument();
  });

  it('«Paquetes» ya no existe: /mdm/paquetes es el 404 de MDM y el riel no lo ofrece ni marca nada activo', async () => {
    renderMdm({ path: '/mdm/paquetes', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
    expect(within(rail()).queryByRole('link', { name: 'Paquetes' })).not.toBeInTheDocument();
    expect(within(rail()).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')).toEqual([]);
  });

  it.each([
    ['/mdm/categorias-de-servicio', 'Categorías de servicio'],
    ['/mdm/unidades-de-medida', 'Unidades de medida'],
  ])('incluye %s en Servicios y la marca activa', async (path, name) => {
    renderMdm({ path });
    expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument();
    const services = within(rail()).getByRole('list', { name: 'Servicios' });
    expect(within(services).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  });

  it.each(['/mdm/tipos-de-operacion', '/mdm/tipos-de-operacion/regimenes'])('incluye «Tipos de operación» en Comercio exterior, activo también en su pestaña: %s', async (path) => {
    renderMdm({ path });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de operación' })).toBeInTheDocument();
    const trade = within(rail()).getByRole('list', { name: 'Comercio exterior' });
    expect(within(trade).getByRole('link', { name: 'Tipos de operación' })).toHaveAttribute('aria-current', 'page');
    expect(within(rail()).queryByRole('link', { name: 'Regímenes' })).not.toBeInTheDocument();
  });

  it.each(['/mdm/contenedores/tipos', '/mdm/contenedores/tamanos', '/mdm/contenedores/tecnologias'])('incluye «Contenedores» en Comercio exterior, activo en cada pestaña: %s', async (path) => {
    renderMdm({ path });
    expect(await screen.findByRole('heading', { level: 1, name: 'Contenedores' })).toBeInTheDocument();
    const trade = within(rail()).getByRole('list', { name: 'Comercio exterior' });
    expect(within(trade).getByRole('link', { name: 'Contenedores' })).toHaveAttribute('aria-current', 'page');
  });

  it.each(['/mdm/clases-imo', '/mdm/clases-imo/categorias', '/mdm/clases-imo/imo?categoria=2'])('incluye «Clases IMO» en Comercio exterior, tras «Contenedores» y activo en cada pestaña: %s', async (path) => {
    renderMdm({ path });
    expect(await screen.findByRole('heading', { level: 1, name: 'Clases IMO' })).toBeInTheDocument();
    const trade = within(rail()).getByRole('list', { name: 'Comercio exterior' });
    expect(within(trade).getAllByRole('link').map((link) => link.textContent)).toEqual(['Tipos de operación', 'Contenedores', 'Clases IMO', 'Tipos de carga', 'Naves', 'Productos']);
    expect(within(trade).getByRole('link', { name: 'Clases IMO' })).toHaveAttribute('aria-current', 'page');
    const icons = within(rail())
      .getAllByRole('link')
      .map((link) => link.querySelector('svg path')?.getAttribute('d'));
    expect(new Set(icons).size).toBe(icons.length);
  });

  it.each(['/mdm/puertos', '/mdm/puertos/PECLL', '/mdm/puertos/importaciones'])('incluye «Puertos» en Ubicaciones, después de Geografía, activo en %s (UX-MDM-005 §4.1)', async (path) => {
    renderMdm({ path, role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    const places = within(rail()).getByRole('list', { name: 'Ubicaciones' });
    expect(within(places).getAllByRole('link').map((link) => link.textContent)).toEqual(['Geografía', 'Sitios', 'Puertos', 'Puertos e instituciones']);
    expect(within(places).getByRole('link', { name: 'Puertos' })).toHaveAttribute('aria-current', 'page');
    expect(within(places).getByRole('link', { name: 'Geografía' })).not.toHaveAttribute('aria-current');
    expect(within(places).getByRole('link', { name: 'Puertos e instituciones' })).not.toHaveAttribute('aria-current');
  });

  it.each<MdmRole>(['RESPONSABLE_MDM', 'CONSULTOR'])('%s: «Puertos e instituciones» (PROP-MDM-008 §6) sigue a «Puertos», activa solo en su dirección y con icono propio', async (role) => {
    renderMdm({ path: '/mdm/puertos-instituciones', role });
    expect(await screen.findByRole('heading', { level: 1, name: 'Puertos e instituciones' })).toBeInTheDocument();
    const places = within(rail()).getByRole('list', { name: 'Ubicaciones' });
    expect(within(places).getByRole('link', { name: 'Puertos e instituciones' })).toHaveAttribute('aria-current', 'page');
    expect(within(places).getByRole('link', { name: 'Puertos e instituciones' })).toHaveAttribute('href', '/mdm/puertos-instituciones');
    expect(within(places).getByRole('link', { name: 'Puertos' })).not.toHaveAttribute('aria-current');
    const icons = within(rail())
      .getAllByRole('link')
      .map((link) => link.querySelector('svg path')?.getAttribute('d'));
    expect(new Set(icons).size).toBe(icons.length);
  });

  it.each([
    ['/mdm/inquilinos', 'Inquilinos'],
    ['/mdm/inquilinos/f1000000-0000-4000-8000-000000000001', 'ORG'],
    ['/mdm/inquilinos/f1000000-0000-4000-8000-000000000001/sedes', 'ORG'],
  ])('«Inquilinos» va en Partes, junto a «Socios de negocio», y es el único activo en %s (D-081)', async (path, heading) => {
    renderMdm({ path, role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    const parties = within(within(rail()).getByRole('list', { name: 'Partes' }));
    expect(parties.getAllByRole('link').map((link) => link.textContent)).toEqual(['Socios de negocio', 'Inquilinos']);
    expect(parties.getByRole('link', { name: 'Inquilinos' })).toHaveAttribute('href', '/mdm/inquilinos');
    expect(within(rail()).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)).toEqual(['Inquilinos']);
    const icons = within(rail())
      .getAllByRole('link')
      .map((link) => link.querySelector('svg path')?.getAttribute('d'));
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('sin `tenant.read`, «Inquilinos» no figura en el riel', async () => {
    renderMdm({ path: '/mdm/servicios', role: 'RESPONSABLE_SERVICIOS' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' })).toBeInTheDocument();
    expect(within(rail()).queryByRole('link', { name: 'Inquilinos' })).not.toBeInTheDocument();
  });

  it.each([
    '/mdm/geografia',
    '/mdm/geografia/paises/PE',
    '/mdm/geografia/lugares/90000000-0000-4000-8000-000000000004',
  ])('incluye Geografía en el riel y la marca activa en %s', async (path) => {
    renderMdm({ path });
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(within(rail()).getByRole('link', { name: 'Geografía' })).toHaveAttribute('aria-current', 'page');
  });

  it.each([
    ['/mdm/geografia/esquemas-de-codigo', 'Esquemas de código'],
    ['/mdm/geografia/esquemas-de-codigo/UBIGEO-INEI', 'Esquemas de código'],
    ['/mdm/geografia/fuentes', 'Fuentes y licencias'],
    ['/mdm/geografia/fuentes/INEI', 'Fuentes y licencias'],
  ])('en %s solo el destino propio está activo, no «Geografía» (destino más específico, AC-GEO-30)', async (path, name) => {
    renderMdm({ path });
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    const active = within(rail()).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');
    expect(active.map((link) => link.textContent)).toEqual([name]);
  });

  it.each(['/mdm/socios-de-negocio', '/mdm/socios-de-negocio/nuevo', '/mdm/socios-de-negocio/00000000-0000-4000-8000-000000000000'])(
    'expanded: menú de 256 dp con «Socios de negocio» activo en %s',
    async (path) => {
      renderMdm({ path });
      expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(rail().parentElement?.className).toContain('drawer-width');
      expect(within(rail()).getByRole('link', { name: 'Socios de negocio' })).toHaveAttribute('aria-current', 'page');
    },
  );

  it('la cabecera es la de la suite: conmutador, marca, «MDM», rol y tenant, campana, ayuda y cuenta', async () => {
    renderMdm({ width: WIDTHS.medium });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    const header = frameBar();
    expect(header.className).toContain('bg-surface-container');
    expect(within(header).getByText('MDM')).toBeInTheDocument();
    expect(within(header).getByText('Analista de datos maestros · Organización S.A.')).toBeInTheDocument();
    const order = [...header.querySelectorAll('a, button')].map((control) => control.getAttribute('aria-label') ?? control.textContent);
    // «Cambiar de sistema» como en el portal y UMS (D-037 de satelite_ssm), no el enlace degradado «Ir al portal».
    expect(order.slice(0, 2)).toEqual(['Cambiar de sistema', 'Suite, inicio']);
    expect(order.at(-2)).toBe('Ayuda');
    expect(order.at(-1)).toMatch(/^Cuenta de /);
  });

  it('MDM se segmenta solo por tenant (D-059): la cabecera no nombra la sede ni la unidad aunque la sesión las traiga', async () => {
    renderMdm({ width: WIDTHS.medium, siteRef: { code: 'UNI_CALLAO', name: 'Operaciones Callao', mdmReferenceId: null } });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    const header = frameBar();
    expect(within(header).getByText('Analista de datos maestros · Organización S.A.')).toBeInTheDocument();
    expect(within(header).queryByText(/Callao|Todas las unidades/)).not.toBeInTheDocument();
  });

  it.each<MdmRole>(['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'])('%s: «Nuevo socio de negocio» va en la pantalla, no en el riel', async (role) => {
    renderMdm({ role });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    expect(within(rail()).queryByRole('link', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
    const action = screen.getByRole('link', { name: 'Nuevo socio de negocio' });
    expect(action).toHaveAttribute('href', '/mdm/socios-de-negocio/nuevo');
    expect(screen.getAllByRole('link', { name: 'Nuevo socio de negocio' })).toEqual([action]);
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s: sin la acción, ni en el riel ni en la pantalla (SU-MDM-02)', async (role) => {
    renderMdm({ role });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    expect(within(rail()).getByRole('link', { name: 'Socios de negocio' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
  });

  it('medium: riel contraído, solo con destinos; su botón de menú abre el riel modal, también sin la acción (D-080)', async () => {
    const { user } = renderMdm({ width: WIDTHS.medium });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    expect(rail().parentElement?.className).toContain('w-24');
    expect(within(rail()).queryByRole('link', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }));
    const modal = screen.getByRole('dialog', { name: 'Navegación de MDM' });
    expect(within(modal).getByRole('link', { name: 'Socios de negocio' })).toHaveAttribute('aria-current', 'page');
    expect(within(modal).queryByRole('link', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
  });

  it('compact: menú que abre el cajón y la acción «Nuevo socio de negocio» en la pantalla', async () => {
    const { user } = renderMdm({ width: WIDTHS.compact });
    await screen.findByText('Busca un socio de negocio para ver resultados.');
    expect(screen.queryByRole('navigation', { name: 'Navegación de MDM' })).not.toBeInTheDocument();
    // La acción principal de `PageHeader` en `compact` es un FAB extendido fijo abajo a la derecha (UI-SUITE-001 §4.1, PS-04).
    const fab = screen.getByRole('link', { name: 'Nuevo socio de negocio' });
    expect(fab).toHaveAttribute('data-page-fab');
    expect(fab.className).toContain('fixed');
    await user.click(fab);
    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }));
    expect(within(screen.getByRole('dialog', { name: 'Navegación de MDM' })).getByRole('link', { name: 'Socios de negocio' })).toHaveAttribute('aria-current', 'page');
  });
});
