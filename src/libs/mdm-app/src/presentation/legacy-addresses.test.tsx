import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderMdm } from '../testing/mdm-harness.tsx';
import { LEGACY_AREAS, currentAddress } from './legacy-addresses.ts';
import { canOpen } from './mdm-access.ts';

/** La dirección completa, como se escribe en el navegador. */
function translate(address: string): string | null {
  const url = new URL(address, 'http://suite.invalid');
  const current = currentAddress({ pathname: url.pathname, search: url.search });
  return current === null ? null : `${current.pathname}${current.search}`;
}

describe('direcciones anteriores, en español (D-103)', () => {
  it.each([
    ['/mdm/organizaciones?q=acme', '/mdm/business-partners?q=acme'],
    ['/mdm/organizaciones/nueva', '/mdm/business-partners/new'],
    ['/mdm/socios-de-negocio/0b6f-1/establecimientos', '/mdm/business-partners/0b6f-1/establishments'],
    ['/mdm/socios-de-negocio/0b6f-1?seccion=unidades-negocio', '/mdm/business-partners/0b6f-1?section=business-units'],
    ['/mdm/socios-de-negocio?rol=CARRIER&rol=CUSTOMER&estado=suspendida&orden=razon-social&dir=desc&pagina=3&filas=50', '/mdm/business-partners?role=CARRIER&role=CUSTOMER&status=suspended&sort=legal-name&dir=desc&page=3&page-size=50'],
    ['/mdm/servicios/0b6f-1/usos', '/mdm/services/0b6f-1/usages'],
    ['/mdm/servicios?uso=compra&integral=si&sabana=si&sede=s1&categoria=FLETE', '/mdm/services?usage=purchase&integrated=yes&sheet=yes&establishment=s1&category=FLETE'],
    ['/mdm/puertos/PECLL', '/mdm/ports/PECLL'],
    ['/mdm/puertos/importaciones/7?ver=requieren-decision', '/mdm/ports/imports/7?view=needs-decision'],
    ['/mdm/puertos?pais=PE&funcion=puerto&validos=no&inactivos=si', '/mdm/ports?country=PE&function=seaport&usable=no&inactive=yes'],
    ['/mdm/geografia/lugares/7', '/mdm/geography/places/7'],
    ['/mdm/geografia?tipo=todos&estado=vigente&padre=7&nivel=3', '/mdm/geography?type=all&status=active&parent=7&level=3'],
    ['/mdm/clases-imo/imo?categoria=2', '/mdm/dangerous-goods/divisions?class=2'],
    ['/mdm/tipos-de-operacion/regimenes', '/mdm/operation-types/regimes'],
    ['/mdm/configuracion/conexiones', '/mdm/settings/connections'],
  ])('%s → %s', (former, current) => {
    expect(translate(former)).toBe(current);
  });

  it('el texto que escribe la persona no se traduce, aunque coincida con un valor antiguo', () => {
    expect(translate('/mdm/servicios?q=activo')).toBe('/mdm/services?q=activo');
  });

  it('lo que no es una dirección antigua no se toca', () => {
    expect(translate('/mdm/services?status=active')).toBeNull();
    expect(translate('/mdm/paquetes')).toBeNull();
    expect(translate('/mdm/constructor')).toBeNull();
    expect(translate('/sil/organizaciones')).toBeNull();
  });

  it('cada área antigua lleva a un área que MDM reconoce, y ninguna vuelve a redirigir', () => {
    for (const area of LEGACY_AREAS) {
      const target = currentAddress({ pathname: `/mdm/${area}`, search: '' })?.pathname ?? '';
      expect(currentAddress({ pathname: target, search: '' }), area).toBeNull();
      // `settings` sola no es una pantalla: lleva a la primera de sus secciones (D-061).
      if (area !== 'configuracion') expect(canOpen(target, () => false), area).toBe(false);
    }
  });

  it('abre la pantalla con su consulta', async () => {
    renderMdm({ path: '/mdm/organizaciones?q=acme' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'ACME' })).toBeInTheDocument();
  });

  it('abre el alta', async () => {
    renderMdm({ path: '/mdm/organizaciones/nueva' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).toBeInTheDocument();
  });

  it.each([
    ['/mdm/organizaciones?q=acme', 'organizaciones'],
    ['/mdm/socios-de-negocio/nuevo', 'socios-de-negocio'],
  ])('avisa una vez del uso de %s, solo con su primer segmento (D-105)', async (path, area) => {
    const onLegacyAddress = vi.fn();
    renderMdm({ path, onLegacyAddress });
    await screen.findByRole('heading', { level: 1 });
    expect(onLegacyAddress.mock.calls).toEqual([[area]]);
  });

  it('la dirección actual no avisa', async () => {
    const onLegacyAddress = vi.fn();
    renderMdm({ path: '/mdm/business-partners?q=acme', onLegacyAddress });
    await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' });
    expect(onLegacyAddress).not.toHaveBeenCalled();
  });

  it('la redirección no salta la guarda por área: sin la lectura, «Sin acceso»', async () => {
    renderMdm({ path: '/mdm/socios-de-negocio/nuevo', role: 'RESPONSABLE_SERVICIOS' });
    expect(await screen.findByRole('heading', { name: /acceso/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
  });
});
