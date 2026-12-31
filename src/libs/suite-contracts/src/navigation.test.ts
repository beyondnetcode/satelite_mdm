import { describe, expect, it } from 'vitest';
import { activeDestinationPath, flattenEntries, isDestinationActive, isDestinationRoot, isNavGroup, type NavDestination, type NavEntry, type NavGroup } from './navigation.ts';

const ORGANIZATIONS: NavDestination = { path: '/mdm/business-partners', label: 'Organizaciones', icon: 'domain' };
const REQUESTS: NavDestination = { path: '/service-requests', label: 'Expedientes', icon: 'list_alt', matchPrefixes: ['/files'] };

describe('destino activo de la navegación local (ADR-0245 D4.1)', () => {
  it.each(['/mdm/business-partners', '/mdm/business-partners/', '/mdm/business-partners/new', '/mdm/business-partners/0b6f-1'])(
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
    const geography: NavDestination = { path: '/mdm/geography', label: 'Geografía', icon: 'public' };
    const sources: NavDestination = { path: '/mdm/geography/sources', label: 'Fuentes y licencias', icon: 'storage' };
    const entries: readonly NavEntry[] = [ORGANIZATIONS, { id: 'ubicaciones', label: 'Ubicaciones', items: [geography, sources] }, REQUESTS];
    expect(activeDestinationPath(entries, '/mdm/geography/sources')).toBe('/mdm/geography/sources');
    expect(activeDestinationPath(entries, '/mdm/geography/sources/INEI')).toBe('/mdm/geography/sources');
    expect(activeDestinationPath(entries, '/mdm/geography/countries/PE')).toBe('/mdm/geography');
    expect(activeDestinationPath(entries, '/mdm/geography/fuentesx')).toBe('/mdm/geography');
    expect(activeDestinationPath(entries, '/files/SIL-00001')).toBe('/service-requests');
    expect(activeDestinationPath(entries, '/mdm/business-partners/new')).toBe('/mdm/business-partners');
    expect(activeDestinationPath(entries, '/otra')).toBeNull();
  });

  it('una pantalla de primer nivel es exactamente la dirección de un destino', () => {
    expect(isDestinationRoot([ORGANIZATIONS, REQUESTS], '/mdm/business-partners')).toBe(true);
    expect(isDestinationRoot([ORGANIZATIONS, REQUESTS], '/service-requests')).toBe(true);
    expect(isDestinationRoot([ORGANIZATIONS, REQUESTS], '/mdm/business-partners/new')).toBe(false);
    expect(isDestinationRoot([], '/service-requests')).toBe(false);
  });
});
