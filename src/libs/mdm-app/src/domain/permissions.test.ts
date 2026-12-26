import { MDM_ROLES } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { MDM_ACTIONS, can } from './permissions.ts';

describe('matriz rol × acción (SUPUESTO, G-622)', () => {
  it('la responsable de MDM (carmen.rios en las cuentas de prueba) tiene todas las acciones, también contactos y su catálogo', () => {
    expect(MDM_ACTIONS.filter((action) => !can('RESPONSABLE_MDM', action))).toEqual([]);
    expect(can('RESPONSABLE_MDM', 'contact.read')).toBe(true);
    expect(can('RESPONSABLE_MDM', 'contact.maintain')).toBe(true);
    expect(can('RESPONSABLE_MDM', 'contactType.maintain')).toBe(true);
    expect(can('RESPONSABLE_MDM', 'fillingSite.maintain')).toBe(true);
  });

  it('lugares y zonas de llenado (PROP-MDM-005): los mantienen el analista y el responsable; el resto solo los lee', () => {
    expect(can('ANALISTA_DATOS_MAESTROS', 'fillingSite.maintain')).toBe(true);
    for (const role of ['CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'] as const) expect(can(role, 'fillingSite.maintain')).toBe(false);
  });

  it('contactos (ADR-0294): el analista los lee y mantiene; el consultor, el integrador y geografía, no', () => {
    expect(can('ANALISTA_DATOS_MAESTROS', 'contact.read') && can('ANALISTA_DATOS_MAESTROS', 'contact.maintain')).toBe(true);
    for (const role of ['CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'] as const) {
      expect([can(role, 'contact.read'), can(role, 'contact.maintain'), can(role, 'contactType.maintain')]).toEqual([false, false, false]);
    }
  });

  it('unidades de negocio (PROP-MDM-006 §7): asignar y el catálogo son del analista y del responsable; el resto solo las lee', () => {
    for (const role of ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'] as const) expect([can(role, 'businessUnit.assign'), can(role, 'businessUnit.maintain')]).toEqual([true, true]);
    for (const role of ['CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'] as const) expect([can(role, 'businessUnit.assign'), can(role, 'businessUnit.maintain')]).toEqual([false, false]);
  });

  it('categorías y unidades de medida (D-996, `service.catalog_admin`): las mantienen la analista y el responsable; aprobar sigue siendo del responsable', () => {
    for (const role of ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'] as const) expect(can(role, 'serviceCatalog.maintain')).toBe(true);
    for (const role of ['CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'] as const) expect(can(role, 'serviceCatalog.maintain')).toBe(false);
    expect(can('ANALISTA_DATOS_MAESTROS', 'service.approve')).toBe(false);
  });

  it('el responsable de servicios tiene exactamente su plantilla de UMS: leer, mantener y aprobar servicios y sus catálogos', () => {
    const granted = MDM_ACTIONS.filter((action) => can('RESPONSABLE_SERVICIOS', action));
    // Más la configuración de MDM (Studio), que hoy ve todo rol (G-654) y desde G-163 de SSM tiene su lectura propia.
    expect(granted).toEqual(['configuration.read', 'connection.read', 'service.read', 'service.maintain', 'service.approve', 'serviceCatalog.maintain']);
  });

  it('el gestor de socios de negocio solo lee y mantiene Socios de negocio, sin suspender ni archivar (G-163 de SSM)', () => {
    const granted = MDM_ACTIONS.filter((action) => can('GESTOR_ORGANIZACIONES', action));
    expect(granted).toEqual([
      'party.read',
      'organization.register',
      'organization.rename',
      'identifier.add',
      'role.assign',
      'establishment.maintain',
      'fillingSite.maintain',
      'relationship.maintain',
      'contact.read',
      'contact.maintain',
      'externalReference.maintain',
      'businessUnit.assign',
    ]);
  });

  it('leer cada área sigue siendo de todos los demás roles; el responsable de servicios solo lee Servicios', () => {
    const areas = ['party.read', 'geography.read', 'regional.read', 'logistics.read', 'vessel.read', 'product.read', 'tenant.read'] as const;
    for (const role of ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'INTEGRADOR_ERP', 'CONSULTOR', 'RESPONSABLE_GEOGRAFIA'] as const) {
      expect([...areas, 'service.read' as const].every((action) => can(role, action))).toBe(true);
    }
    expect(areas.filter((action) => can('RESPONSABLE_SERVICIOS', action))).toEqual([]);
  });

  it('mantener las sedes del Tenant es, por rol, lo mismo que mantener el Tenant: va aparte solo para el acceso por funciones', () => {
    for (const role of MDM_ROLES) expect(can(role, 'branch.maintain')).toBe(can(role, 'tenant.maintain'));
  });

  it('aprobar servicios sigue sin ser de la analista, el consultor, el integrador ni geografía', () => {
    for (const role of ['ANALISTA_DATOS_MAESTROS', 'CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'] as const) expect(can(role, 'service.approve')).toBe(false);
  });
});
