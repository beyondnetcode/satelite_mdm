import { describe, expect, it } from 'vitest';
import { can } from '../domain/permissions.ts';
import { gateByScopes } from '../application/granted-scopes.ts';
import { canOpen, configurationHomePath } from './mdm-access.ts';

describe('qué direcciones abre cada acceso (G-163 de SSM)', () => {
  it('el gestor de socios de negocio con su permiso de UMS abre Socios de negocio y nada de Tipos de rol, catálogos ni Studio', () => {
    const gated = gateByScopes((action) => can('GESTOR_ORGANIZACIONES', action), [
      'mdm_ver_organizaciones.view', 'mdm_gestionar_organizaciones.manage',
      // UMS le da leer Geografía para elegir el lugar de una sede (G-749); la pantalla de Geografía sigue cerrada.
      'mdm_ver_geografia.view',
    ]);
    expect(canOpen('/mdm/socios-de-negocio', gated)).toBe(true);
    expect(canOpen('/mdm/socios-de-negocio/nuevo', gated)).toBe(true);
    for (const path of ['/mdm/tipos-de-rol', '/mdm/sistemas-externos', '/mdm/configuracion/comunicacion', '/mdm/configuracion/conexiones', '/mdm/geografia', '/mdm/servicios']) {
      expect(canOpen(path, gated), path).toBe(false);
    }
    expect(configurationHomePath(gated)).toBeNull();
  });

  it('cada sección de la configuración tiene su lectura, y la entrada lleva a la primera que se puede abrir (D-061)', () => {
    // UMS concede cada sección aparte: `mdm_ver_conexiones.view` y `mdm_ver_configuracion.view`.
    const gated = gateByScopes((action) => can('CONSULTOR', action), ['mdm_ver_organizaciones.view', 'mdm_ver_tipos_de_rol.view', 'mdm_ver_conexiones.view']);
    expect(canOpen('/mdm/configuracion/conexiones', gated)).toBe(true);
    expect(canOpen('/mdm/configuracion/comunicacion', gated)).toBe(false);
    expect(configurationHomePath(gated)).toBe('/mdm/configuracion/conexiones');
    const analyst = (scopes: string[]) => gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), scopes);
    // «Comunicación y red» se abre por su dirección, pero no es una sección del tenant (D-062).
    expect(canOpen('/mdm/configuracion/comunicacion', analyst(['mdm_ver_configuracion.view']))).toBe(true);
    expect(configurationHomePath(analyst(['mdm_ver_configuracion.view']))).toBeNull();
    expect(configurationHomePath(analyst(['mdm_ver_configuracion.view', 'mdm_ver_conexiones.view']))).toBe('/mdm/configuracion/conexiones');
    expect(canOpen('/mdm/tipos-de-rol', gated)).toBe(true);
  });
});
