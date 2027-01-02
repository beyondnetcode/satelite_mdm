import { createContext } from 'react';
import type { MdmAction } from '../domain/permissions.ts';

/**
 * PERMISOS QUE UMS CONCEDE EN MDM (G-163 de SSM). El token de MDM trae en `scope` las opciones del menú de MDM que UMS concede
 * al perfil, como `<opción>.<acción>` de la spec de MDM en UMS (`satelite_ums/src/provisioning/mdm/mdm-suite.json`). Cada acción
 * de la web ligada a una de esas opciones solo se ofrece si el token la trae: UMS RESTRINGE lo que el rol permite, nunca lo amplía
 * (la matriz rol × acción de `domain/permissions.ts` sigue siendo el techo). Con sesión de UMS manda UMS: cada área tiene en la spec
 * su opción de ver y la de gestionar —Organizaciones, Geografía y Servicios, además, la de aprobar, que solo recibe el responsable (D-116, D-140)—, y lo que no tenga opción NO se ofrece (fail-closed; G-699: antes lo decidía el rol y el
 * consultor veía todo el menú). La spec definitiva la publicará MDM (UMS-G-085). Ocultar no es
 * control de acceso: mdm-api exige el scope igualmente (ADR-0165 P-SEC-01).
 */
const VIEW_ORGANIZATIONS = 'mdm_ver_organizaciones.view';
const MANAGE_ORGANIZATIONS = 'mdm_gestionar_organizaciones.manage';
/** Las acciones sobre socios que mdm-api reserva al responsable (G-798, D-140). */
const APPROVE_ORGANIZATIONS = 'mdm_aprobar_organizaciones.approve';

export const UMS_SCOPE_OF: Readonly<Partial<Record<MdmAction, string>>> = {
  'party.read': VIEW_ORGANIZATIONS,
  'contact.read': VIEW_ORGANIZATIONS,
  'organization.register': MANAGE_ORGANIZATIONS,
  'organization.rename': MANAGE_ORGANIZATIONS,
  'organization.suspend': APPROVE_ORGANIZATIONS,
  'organization.archive': APPROVE_ORGANIZATIONS,
  'identifier.add': MANAGE_ORGANIZATIONS,
  'identifier.expire': APPROVE_ORGANIZATIONS,
  'role.assign': MANAGE_ORGANIZATIONS,
  'role.terminate': APPROVE_ORGANIZATIONS,
  'establishment.maintain': MANAGE_ORGANIZATIONS,
  'establishment.close': APPROVE_ORGANIZATIONS,
  'fillingSite.maintain': MANAGE_ORGANIZATIONS,
  'relationship.maintain': MANAGE_ORGANIZATIONS,
  'contact.maintain': MANAGE_ORGANIZATIONS,
  'externalReference.maintain': MANAGE_ORGANIZATIONS,
  'businessUnit.assign': MANAGE_ORGANIZATIONS,
  'roleType.read': 'mdm_ver_tipos_de_rol.view',
  'roleType.maintain': 'mdm_gestionar_tipos_de_rol.manage',
  // Las demás áreas, una opción de ver y otra de gestionar por área en la spec de MDM en UMS (G-699).
  'partyCatalog.read': 'mdm_ver_catalogos_de_partes.view',
  'externalSystem.maintain': 'mdm_gestionar_catalogos_de_partes.manage',
  'identifierScheme.maintain': 'mdm_gestionar_catalogos_de_partes.manage',
  'relationshipKind.maintain': 'mdm_gestionar_catalogos_de_partes.manage',
  'contactType.maintain': 'mdm_gestionar_catalogos_de_partes.manage',
  'businessUnit.maintain': 'mdm_gestionar_catalogos_de_partes.manage',
  'configuration.read': 'mdm_ver_configuracion.view',
  'connection.read': 'mdm_ver_conexiones.view',
  'connection.maintain': 'mdm_gestionar_conexiones.manage',
  'tenant.read': 'mdm_ver_inquilinos.view',
  'branch.maintain': 'mdm_gestionar_inquilinos.manage',
  'geography.read': 'mdm_ver_geografia.view',
  'geography.maintain': 'mdm_gestionar_geografia.manage',
  // Aprobar no es mantener (G-758): mdm-api pide esta misma opción para decidir una importación y para aprobar una sucesión.
  'geography.approve': 'mdm_aprobar_geografia.approve',
  'port.approve': 'mdm_aprobar_geografia.approve',
  // Lo regional de cada país no es Geografía: tiene sus propias opciones (D-070).
  'regional.read': 'mdm_ver_configuracion_regional.view',
  'regional.approve': 'mdm_gestionar_configuracion_regional.manage',
  'logistics.read': 'mdm_ver_comercio_exterior.view',
  'logistics.maintain': 'mdm_gestionar_comercio_exterior.manage',
  'logistics.approve': 'mdm_gestionar_comercio_exterior.manage',
  'vessel.read': 'mdm_ver_naves.view',
  'vessel.maintain': 'mdm_gestionar_naves.manage',
  'vessel.correctIdentifier': 'mdm_gestionar_naves.manage',
  'product.read': 'mdm_ver_productos.view',
  'product.maintain': 'mdm_gestionar_productos.manage',
  'service.read': 'mdm_ver_servicios.view',
  'service.maintain': 'mdm_gestionar_servicios.manage',
  'service.approve': 'mdm_aprobar_servicios.approve',
  'serviceCatalog.maintain': 'mdm_gestionar_servicios.manage',
  'taxCatalog.maintain': 'mdm_aprobar_servicios.approve',
};

/** `can` del rol acotado por los scopes del token: cada acción exige además el scope de su opción en UMS; sin opción, no se ofrece. */
export function gateByScopes(can: (action: MdmAction) => boolean, scopes: readonly string[]): (action: MdmAction) => boolean {
  const granted = new Set(scopes.map((scope) => scope.toLowerCase()));
  return (action) => {
    const required = UMS_SCOPE_OF[action];
    return required !== undefined && can(action) && granted.has(required);
  };
}

/**
 * Los scopes del token de MDM que entrega el anfitrión (la sesión del gateway de la suite). `null`: el anfitrión no los conoce
 * (sesión de prueba, prototipo) y decide solo el rol, como siempre.
 */
export const MdmGrantedScopesContext = createContext<readonly string[] | null>(null);
