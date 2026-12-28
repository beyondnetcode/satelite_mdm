import { isMdmRole, MDM_ROLE_LABEL, mdmRoleLabel } from '@mdm/contracts';
import { getLocale } from '@suite/ui';

/**
 * Nombre visible de un rol de MDM en el idioma actual (G-703), o `null` si MDM no lo conoce. Es el `roleLabel` del
 * descriptor que ve la suite: se lee al pintar, así que sigue al idioma elegido.
 */
export function localizedRoleLabel(role: string): string | null {
  return isMdmRole(role) ? mdmRoleLabel(role, getLocale()) : null;
}

/**
 * El rol de la sesión tal como lo pinta la cabecera: el nombre de MDM en el idioma actual o, si el anfitrión lo
 * sustituyó (el acceso simulado del prototipo), el que él dio.
 */
export function sessionRoleLabel(session: { readonly role: string; readonly roleLabel: string }): string {
  if (isMdmRole(session.role) && session.roleLabel === MDM_ROLE_LABEL[session.role]) return mdmRoleLabel(session.role, getLocale());
  return session.roleLabel;
}
