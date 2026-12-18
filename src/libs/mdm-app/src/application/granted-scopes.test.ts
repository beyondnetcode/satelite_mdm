import { describe, expect, it } from 'vitest';
import { can } from '../domain/permissions.ts';
import { gateByScopes } from './granted-scopes.ts';

const ORGANIZATIONS = ['mdm_ver_organizaciones.view', 'mdm_gestionar_organizaciones.manage'];

describe('los scopes de UMS acotan lo que el rol permite (G-163 de SSM)', () => {
  it('el analista con solo Organizaciones en UMS deja de ver Tipos de rol y Marca, y conserva lo que UMS aún no declara', () => {
    const gated = gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), ORGANIZATIONS);
    expect(gated('party.read')).toBe(true);
    expect(gated('organization.register')).toBe(true);
    expect(gated('roleType.read')).toBe(false);
    expect(gated('roleType.maintain')).toBe(false);
    expect(gated('branding.read')).toBe(false);
    // Geografía no está en la spec mínima de UMS: decide el rol.
    expect(gated('geography.read')).toBe(true);
  });

  it('un scope no amplía lo que el rol no permite', () => {
    const gated = gateByScopes((action) => can('CONSULTOR', action), [...ORGANIZATIONS, 'mdm_gestionar_tipos_de_rol.manage']);
    expect(gated('party.read')).toBe(true);
    expect(gated('organization.register')).toBe(false);
    expect(gated('roleType.maintain')).toBe(false);
  });

  it('sin el scope de ver organizaciones no se leen, aunque el rol pueda; el scope no distingue mayúsculas', () => {
    expect(gateByScopes((action) => can('GESTOR_ORGANIZACIONES', action), [])('party.read')).toBe(false);
    expect(gateByScopes((action) => can('GESTOR_ORGANIZACIONES', action), ['MDM_VER_ORGANIZACIONES.VIEW'])('party.read')).toBe(true);
  });
});
