import type { MdmRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { can, type MdmAction } from '../domain/permissions.ts';
import { UMS_SCOPE_OF, gateByScopes } from './granted-scopes.ts';

const ORGANIZATIONS = ['mdm_ver_organizaciones.view', 'mdm_gestionar_organizaciones.manage'];

describe('los scopes de UMS acotan lo que el rol permite (G-163 de SSM)', () => {
  it('el analista con solo Socios de negocio en UMS deja de ver Tipos de rol y lo que UMS no declara', () => {
    const gated = gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), ORGANIZATIONS);
    expect(gated('party.read')).toBe(true);
    expect(gated('organization.register')).toBe(true);
    expect(gated('roleType.read')).toBe(false);
    expect(gated('roleType.maintain')).toBe(false);
    // Geografía no está en la spec de UMS: UMS no la concede, así que no se ofrece (G-699).
    expect(gated('geography.read')).toBe(false);
    expect(gated('configuration.read')).toBe(false);
  });

  it('un scope no amplía lo que el rol no permite', () => {
    const gated = gateByScopes((action) => can('CONSULTOR', action), [...ORGANIZATIONS, 'mdm_gestionar_tipos_de_rol.manage']);
    expect(gated('party.read')).toBe(true);
    expect(gated('organization.register')).toBe(false);
    expect(gated('roleType.maintain')).toBe(false);
  });

  it('sin el scope de ver socios de negocio no se leen, aunque el rol pueda; el scope no distingue mayúsculas', () => {
    expect(gateByScopes((action) => can('GESTOR_ORGANIZACIONES', action), [])('party.read')).toBe(false);
    expect(gateByScopes((action) => can('GESTOR_ORGANIZACIONES', action), ['MDM_VER_ORGANIZACIONES.VIEW'])('party.read')).toBe(true);
  });

  it('el consultor con ver Socios de negocio y Tipos de rol solo ve esas dos opciones del menú (carlos.vega, G-699)', () => {
    const gated = gateByScopes((action) => can('CONSULTOR', action), ['mdm_ver_organizaciones.view', 'mdm_ver_tipos_de_rol.view']);
    expect(gated('party.read')).toBe(true);
    expect(gated('roleType.read')).toBe(true);
    for (const area of ['partyCatalog.read', 'geography.read', 'logistics.read', 'vessel.read', 'product.read', 'service.read',
      'tenant.read', 'configuration.read'] as const) {
      expect(gated(area), area).toBe(false);
    }
  });

  it('las conexiones tienen su propio permiso: gestionar la configuración de MDM no permite verlas ni crearlas (D-060)', () => {
    const analyst = (scopes: readonly string[]) => gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), scopes);
    const configuration = analyst(['mdm_ver_configuracion.view', 'mdm_gestionar_configuracion.manage']);
    expect(configuration('connection.read')).toBe(false);
    expect(configuration('connection.maintain')).toBe(false);
    expect(analyst(['mdm_ver_conexiones.view'])('connection.read')).toBe(true);
    expect(analyst(['mdm_ver_conexiones.view'])('connection.maintain')).toBe(false);
    expect(analyst(['mdm_ver_conexiones.view', 'mdm_gestionar_conexiones.manage'])('connection.maintain')).toBe(true);
    expect(analyst(['mdm_ver_conexiones.view', 'mdm_gestionar_conexiones.manage'])('configuration.read')).toBe(false);
    expect(gateByScopes((action) => can('CONSULTOR', action), ['mdm_gestionar_conexiones.manage'])('connection.maintain')).toBe(false);
  });

  it('lo regional de cada país no viaja con Geografía: ni la una abre la otra (D-070)', () => {
    const analyst = (scopes: readonly string[]) => gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), scopes);
    const geography = analyst(['mdm_ver_geografia.view', 'mdm_gestionar_geografia.manage']);
    expect([geography('geography.maintain'), geography('regional.read'), geography('regional.approve')]).toEqual([true, false, false]);
    const regional = analyst(['mdm_ver_configuracion_regional.view', 'mdm_gestionar_configuracion_regional.manage']);
    expect([regional('regional.read'), regional('regional.approve'), regional('geography.read')]).toEqual([true, true, false]);
  });

  it('gestionar no deja aprobar: Geografía y Servicios tienen su propia opción para aprobar (G-758, D-116)', () => {
    const owner = (scopes: readonly string[]) => gateByScopes((action) => can('RESPONSABLE_MDM', action), scopes);
    const approvals = (gated: ReturnType<typeof owner>) => [gated('geography.approve'), gated('port.approve'), gated('service.approve')];
    const manage = ['mdm_gestionar_geografia.manage', 'mdm_gestionar_servicios.manage'];
    expect([owner(manage)('geography.maintain'), owner(manage)('service.maintain')]).toEqual([true, true]);
    expect(approvals(owner(manage))).toEqual([false, false, false]);
    expect(approvals(owner([...manage, 'mdm_aprobar_geografia.approve']))).toEqual([true, true, false]);
    expect(approvals(owner([...manage, 'mdm_aprobar_servicios.approve']))).toEqual([false, false, true]);
    // La opción no amplía el rol: el analista no aprueba puertos ni servicios aunque UMS se la diera.
    const analyst = gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), ['mdm_aprobar_geografia.approve', 'mdm_aprobar_servicios.approve']);
    expect([analyst('port.approve'), analyst('service.approve')]).toEqual([false, false]);
  });

  it('gestionar socios no deja suspender, activar, archivar, vencer, terminar ni cerrar: piden su propia opción (G-798, D-140)', () => {
    const reserved = ['organization.suspend', 'organization.archive', 'identifier.expire', 'role.terminate', 'establishment.close'] as const;
    const maintained = ['organization.rename', 'identifier.add', 'role.assign', 'establishment.maintain', 'fillingSite.maintain'] as const;
    const as = (role: MdmRole, scopes: readonly string[]) => gateByScopes((action) => can(role, action), scopes);
    const approve = 'mdm_aprobar_organizaciones.approve';
    const granted = (gated: ReturnType<typeof as>, actions: readonly MdmAction[]) => actions.filter((action) => gated(action));
    expect(granted(as('RESPONSABLE_MDM', ORGANIZATIONS), reserved)).toEqual([]);
    expect(granted(as('RESPONSABLE_MDM', ORGANIZATIONS), maintained)).toEqual(maintained);
    expect(granted(as('RESPONSABLE_MDM', [...ORGANIZATIONS, approve]), reserved)).toEqual(reserved);
    expect(granted(as('RESPONSABLE_MDM', [approve]), maintained)).toEqual([]);
    // UMS restringe el rol, no lo amplía: el analista no las tiene aunque le llegara la opción.
    expect(granted(as('ANALISTA_DATOS_MAESTROS', [...ORGANIZATIONS, approve]), [...maintained, ...reserved])).toEqual(maintained);
  });

  it('el analista con todas las opciones de UMS recupera cada área que su rol permite (G-699)', () => {
    const todas = [...new Set(Object.values(UMS_SCOPE_OF))];
    const gated = gateByScopes((action) => can('ANALISTA_DATOS_MAESTROS', action), todas);
    for (const area of ['party.read', 'roleType.read', 'partyCatalog.read', 'geography.read', 'regional.read', 'logistics.read', 'vessel.read',
      'product.read', 'service.read', 'configuration.read'] as const) {
      expect(gated(area), area).toBe(true);
    }
    expect(gated('geography.maintain')).toBe(can('ANALISTA_DATOS_MAESTROS', 'geography.maintain'));
  });
});
