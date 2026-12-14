import { describe, expect, it } from 'vitest';
import { activeDestinationPath, flattenEntries, isDestinationActive, isDestinationRoot, isNavGroup, type NavDestination, type NavEntry, type NavGroup } from './navigation.ts';

const ORGANIZATIONS: NavDestination = { path: '/mdm/organizaciones', label: 'Organizaciones', icon: 'domain' };
const REQUESTS: NavDestination = { path: '/service-requests', label: 'Expedientes', icon: 'list_alt', matchPrefixes: ['/files'] };

describe('destino activo de la navegación local (ADR-0245 D4.1)', () => {
  it.each(['/mdm/organizaciones', '/mdm/organizaciones/', '/mdm/organizaciones/nueva', '/mdm/organizaciones/0b6f-1'])(
    '«Organizaciones» está activo en %s',
    (pathname) => {
      expect(isDestinationActive(ORGANIZATIONS, pathname)).toBe(true);
    },
  );

  it.each(['/mdm', '/mdm/organizacionesx', '/mdm/org', '/service-requests'])('«Organizaciones» no está activo en %s', (pathname) => {
    expect(isDestinationActive(ORGANIZATIONS, pathname)).toBe(false);
  });

  it('también cuenta las raíces declaradas en `matchPrefixes`', () => {
    expect(isDestinationActive(REQUESTS, '/files/SIL-00001')).toBe(true);
    expect(isDestinationActive(REQUESTS, '/filesx')).toBe(false);
  });

  it('los grupos se aplanan en su orden y sus destinos cuentan como primer nivel', () => {
    const locations: NavGroup = { id: 'ubicaciones', label: 'Ubicaciones', items: [REQUESTS] };
    const entries: readonly NavEntry[] = [ORGANIZATIONS, locations];
    expect(isNavGroup(locations)).toBe(true);
    expect(isNavGroup(ORGANIZATIONS)).toBe(false);
    expect(flattenEntries(entries)).toEqual([ORGANIZATIONS, REQUESTS]);
    expect(isDestinationRoot(entries, '/service-requests')).toBe(true);
    expect(isDestinationRoot(entries, '/files')).toBe(false);
  });

  it('con destinos anidados, el activo es el de la raíz más específica; sin anidamiento, el que la contiene', () => {
    const geography: NavDestination = { path: '/mdm/geografia', label: 'Geografía', icon: 'public' };
    const sources: NavDestination = { path: '/mdm/geografia/fuentes', label: 'Fuentes y licencias', icon: 'storage' };
    const entries: readonly NavEntry[] = [ORGANIZATIONS, { id: 'ubicaciones', label: 'Ubicaciones', items: [geography, sources] }, REQUESTS];
    expect(activeDestinationPath(entries, '/mdm/geografia/fuentes')).toBe('/mdm/geografia/fuentes');
    expect(activeDestinationPath(entries, '/mdm/geografia/fuentes/INEI')).toBe('/mdm/geografia/fuentes');
    expect(activeDestinationPath(entries, '/mdm/geografia/paises/PE')).toBe('/mdm/geografia');
    expect(activeDestinationPath(entries, '/mdm/geografia/fuentesx')).toBe('/mdm/geografia');
    expect(activeDestinationPath(entries, '/files/SIL-00001')).toBe('/service-requests');
    expect(activeDestinationPath(entries, '/mdm/organizaciones/nueva')).toBe('/mdm/organizaciones');
    expect(activeDestinationPath(entries, '/otra')).toBeNull();
  });

  it('una pantalla de primer nivel es exactamente la dirección de un destino', () => {
    expect(isDestinationRoot([ORGANIZATIONS, REQUESTS], '/mdm/organizaciones')).toBe(true);
    expect(isDestinationRoot([ORGANIZATIONS, REQUESTS], '/service-requests')).toBe(true);
    expect(isDestinationRoot([ORGANIZATIONS, REQUESTS], '/mdm/organizaciones/nueva')).toBe(false);
    expect(isDestinationRoot([], '/service-requests')).toBe(false);
  });
});
