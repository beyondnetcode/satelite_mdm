import { describe, expect, it } from 'vitest';
import { can } from '../domain/permissions.ts';
import { gateByScopes } from '../application/granted-scopes.ts';
import { canOpen } from './mdm-access.ts';

describe('qué direcciones abre cada acceso (G-163 de SSM)', () => {
  it('el gestor de organizaciones con su permiso de UMS abre Organizaciones y nada de Tipos de rol, catálogos ni Studio', () => {
    const gated = gateByScopes((action) => can('GESTOR_ORGANIZACIONES', action), ['mdm_ver_organizaciones.view', 'mdm_gestionar_organizaciones.manage']);
    expect(canOpen('/mdm/organizaciones', gated)).toBe(true);
    expect(canOpen('/mdm/organizaciones/nueva', gated)).toBe(true);
    for (const path of ['/mdm/tipos-de-rol', '/mdm/sistemas-externos', '/mdm/configuracion', '/mdm/configuracion/marca', '/mdm/configuracion/conexiones', '/mdm/geografia', '/mdm/servicios']) {
      expect(canOpen(path, gated), path).toBe(false);
    }
  });

  it('la marca tiene su propia lectura, más específica que la configuración de MDM', () => {
    // La marca se concede aparte (`mdm_ver_marca.view`); la configuración de MDM aún no la declara UMS, así que no se abre (G-699).
    const gated = gateByScopes((action) => can('CONSULTOR', action), ['mdm_ver_organizaciones.view', 'mdm_ver_tipos_de_rol.view', 'mdm_ver_marca.view']);
    expect(canOpen('/mdm/configuracion/marca', gated)).toBe(true);
    expect(canOpen('/mdm/configuracion', gated)).toBe(false);
    expect(canOpen('/mdm/tipos-de-rol', gated)).toBe(true);
  });
});
