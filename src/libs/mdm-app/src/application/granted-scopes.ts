import { createContext } from 'react';
import type { MdmAction } from '../domain/permissions.ts';

/**
 * PERMISOS QUE UMS CONCEDE EN MDM (G-163 de SSM). El token de MDM trae en `scope` las opciones del menú de MDM que UMS concede
 * al perfil, como `<opción>.<acción>` de la spec de MDM en UMS (`satelite_ums/src/provisioning/mdm/mdm-suite.json`). Cada acción
 * de la web ligada a una de esas opciones solo se ofrece si el token la trae: UMS RESTRINGE lo que el rol permite, nunca lo amplía
 * (la matriz rol × acción de `domain/permissions.ts` sigue siendo el techo). Lo que la spec de UMS aún no declara (geografía,
 * servicios…) queda como decide el rol hasta que la spec definitiva la publique MDM (UMS-G-085). Ocultar no es control de
 * acceso: mdm-api exige el scope igualmente (ADR-0165 P-SEC-01).
 */
const VIEW_ORGANIZATIONS = 'mdm_ver_organizaciones.view';
const MANAGE_ORGANIZATIONS = 'mdm_gestionar_organizaciones.manage';

export const UMS_SCOPE_OF: Readonly<Partial<Record<MdmAction, string>>> = {
  'party.read': VIEW_ORGANIZATIONS,
  'contact.read': VIEW_ORGANIZATIONS,
  'organization.register': MANAGE_ORGANIZATIONS,
  'organization.rename': MANAGE_ORGANIZATIONS,
  'organization.suspend': MANAGE_ORGANIZATIONS,
  'organization.archive': MANAGE_ORGANIZATIONS,
  'identifier.add': MANAGE_ORGANIZATIONS,
  'identifier.expire': MANAGE_ORGANIZATIONS,
  'role.assign': MANAGE_ORGANIZATIONS,
  'role.terminate': MANAGE_ORGANIZATIONS,
  'establishment.maintain': MANAGE_ORGANIZATIONS,
  'establishment.close': MANAGE_ORGANIZATIONS,
  'fillingSite.maintain': MANAGE_ORGANIZATIONS,
  'relationship.maintain': MANAGE_ORGANIZATIONS,
  'contact.maintain': MANAGE_ORGANIZATIONS,
  'externalReference.maintain': MANAGE_ORGANIZATIONS,
  'businessUnit.assign': MANAGE_ORGANIZATIONS,
  'roleType.read': 'mdm_ver_tipos_de_rol.view',
  'roleType.maintain': 'mdm_gestionar_tipos_de_rol.manage',
  'branding.read': 'mdm_ver_marca.view',
};

/** `can` del rol acotado por los scopes del token: lo ligado a una opción de UMS exige además su scope. */
export function gateByScopes(can: (action: MdmAction) => boolean, scopes: readonly string[]): (action: MdmAction) => boolean {
  const granted = new Set(scopes.map((scope) => scope.toLowerCase()));
  return (action) => {
    const required = UMS_SCOPE_OF[action];
    return can(action) && (required === undefined || granted.has(required));
  };
}

/**
 * Los scopes del token de MDM que entrega el anfitrión (la sesión del gateway de la suite). `null`: el anfitrión no los conoce
 * (sesión de prueba, prototipo) y decide solo el rol, como siempre.
 */
export const MdmGrantedScopesContext = createContext<readonly string[] | null>(null);
