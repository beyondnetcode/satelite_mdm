import { SERVICE_IDS } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../testing/dialog-polyfill.ts';
import { renderMdm } from '../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/**
 * `RESPONSABLE_SERVICIOS` de `ums/mdm-suite.json`: SERVICE READ, MAINTAIN, APPROVE y CATALOG_ADMIN, más PARTY READ y GEO READ (RS-22),
 * que necesitan sus pantallas de Servicios. La web solo le muestra Servicios por decisión de UX: es lo que fijan estas pruebas.
 */
const ROLE = 'RESPONSABLE_SERVICIOS';

function rail(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Navegación de MDM' });
}

describe('Responsable de servicios: entra a MDM y solo ve Servicios (API-MDM-004 §8)', () => {
  it('al entrar a MDM llega a «Servicios», con su rol en la cabecera', async () => {
    renderMdm({ path: '/mdm', role: ROLE });
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' })).toBeInTheDocument();
    expect(screen.getByText('Responsable de servicios · Organización S.A.')).toBeInTheDocument();
  });

  it('la entrada de la suite (/mdm/socios de negocio) lo lleva a «Servicios», no a una lista que no puede leer', async () => {
    renderMdm({ path: '/mdm/socios-de-negocio', role: ROLE });
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Socios de negocio' })).not.toBeInTheDocument();
  });

  it('el riel solo tiene el grupo «Servicios», con sus catálogos y los tributarios, y la configuración', async () => {
    renderMdm({ path: '/mdm/servicios', role: ROLE });
    await screen.findByRole('heading', { level: 1, name: 'Servicios' });
    const services = within(rail()).getByRole('list', { name: 'Servicios' });
    expect(within(services).getAllByRole('link').map((link) => link.textContent)).toEqual(['Servicios', 'Categorías de servicio', 'Unidades de medida', 'Afectaciones tributarias', 'Detracciones']);
    for (const group of ['Partes', 'Ubicaciones', 'Comercio exterior', 'Catálogos']) expect(within(rail()).queryByRole('list', { name: group })).not.toBeInTheDocument();
    // La configuración (Studio: D-053, D-054, D-061) la ven hoy todos los roles hasta que se decida el acceso (G-654).
    expect(within(within(rail()).getByRole('list', { name: 'Configuración' })).getAllByRole('link').map((link) => link.textContent)).toEqual(['Conexiones']);
    expect(within(rail()).getAllByRole('link')).toHaveLength(6);
  });

  it.each([
    ['/mdm/categorias-de-servicio', 'Categorías de servicio'],
    ['/mdm/unidades-de-medida', 'Unidades de medida'],
    ['/mdm/afectaciones-igv', 'Afectaciones tributarias'],
    ['/mdm/detracciones', 'Detracciones'],
  ])('abre %s', async (path, name) => {
    renderMdm({ path, role: ROLE });
    expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument();
    expect(screen.queryByText('Sin acceso a esta pantalla')).not.toBeInTheDocument();
  });

  it.each([
    '/mdm/socios-de-negocio/nuevo',
    '/mdm/socios-de-negocio/00000000-0000-4000-8000-000000000000',
    '/mdm/tipos-de-rol',
    '/mdm/unidades-de-negocio',
    '/mdm/geografia',
    '/mdm/geografia/fuentes',
    '/mdm/puertos',
    '/mdm/puertos-instituciones',
    '/mdm/tipos-de-operacion',
    '/mdm/contenedores/tipos',
    '/mdm/naves',
    '/mdm/productos',
    '/mdm/inquilinos',
  ])('no abre %s: dice que no tiene acceso y ofrece volver a «Servicios»', async (path) => {
    renderMdm({ path, role: ROLE });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sin acceso a esta pantalla' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Servicios' })).toHaveAttribute('href', '/mdm/servicios');
  });

  it('una dirección desconocida sigue siendo el 404 de MDM, que vuelve a «Servicios»', async () => {
    renderMdm({ path: '/mdm/paquetes', role: ROLE });
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Servicios' })).toHaveAttribute('href', '/mdm/servicios');
  });

  it('aprueba la solicitud de activación que pidió otra persona', async () => {
    const { user } = renderMdm({ role: ROLE, path: `/mdm/servicios/${SERVICE_IDS.pendingByOther}` });
    await screen.findByText(/Solicitada el .+ por jorge.quispe/);
    await user.click(screen.getByRole('button', { name: 'Aprobar activación' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Activar VB-DOCUMENTOS?' });
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar activación' }));
    expect(await screen.findByText('Servicio VB-DOCUMENTOS activado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Pendiente de aprobación')).not.toBeInTheDocument());
  });

  it('da de alta un servicio (`service.maintain`)', async () => {
    renderMdm({ role: ROLE, path: '/mdm/servicios/nuevo' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo servicio' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeEnabled();
  });
});

describe('Los demás roles no cambian', () => {
  it.each(['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'] as const)('%s: /mdm sigue llevando a «Socios de negocio» y abre Geografía', async (role) => {
    const first = renderMdm({ path: '/mdm', role });
    expect(await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
    expect(within(rail()).getByRole('list', { name: 'Partes' })).toBeInTheDocument();
    first.unmount();
    renderMdm({ path: '/mdm/geografia', role });
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Sin acceso a esta pantalla')).not.toBeInTheDocument();
  });
});
