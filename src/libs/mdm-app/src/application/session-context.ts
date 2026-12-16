import type { MdmRole, MdmScope } from '@mdm/contracts';
import { profileWorkSite, type SystemContext } from '@suite/contracts';
import { createContext, use } from 'react';
import { actorLabel } from '../domain/actor-label.ts';
import { can, type MdmAction } from '../domain/permissions.ts';

/** Lo que MDM sabe de la sesión de la suite: el rol vigente, quién lo ejerce y el alcance de los datos (tenant y sede). */
export interface MdmSession {
  readonly role: MdmRole;
  readonly displayName: string;
  /**
   * `sub` de quien ejerce el rol (el id del usuario de la suite). Solo para no ofrecer lo que la regla del segundo
   * usuario impide (API-MDM-004 §3.2): el servidor decide igualmente.
   */
  readonly userId: string;
  /**
   * Alcance de los datos: MDM filtra siempre por el tenant de la sesión y, si hay sede seleccionada, por ella. Con la API el
   * tenant lo pone el BFF y solo viaja la sede (`X-Branch-Id`); con el simulador, el tenant elige el almacén.
   */
  readonly scope: MdmScope;
  /** Solo para no ofrecer lo que no se puede hacer: el servidor decide (SU-MDM-02). */
  readonly can: (action: MdmAction) => boolean;
}

export function createMdmSession(role: MdmRole, displayName: string, userId: string, scope: MdmScope): MdmSession {
  return { role, displayName, userId, scope, can: (action) => can(role, action) };
}

/**
 * El alcance que entrega el anfitrión: el tenant de la sesión y la sede del perfil vigente —su código (`siteRef.code` o, de un
 * emisor anterior, `site`), su nombre visible y su id en MDM (`siteRef.mdmReferenceId`) si la sesión lo trae—. Un perfil sin
 * sede deja `branch: null` (se ve todo lo del tenant); MDM en la web siempre tiene una (D-056). El id de la sede NO se deduce
 * del nombre: sin `mdmReferenceId` queda `null` y no se acota por sede.
 */
export function scopeOf(context: Pick<SystemContext, 'session' | 'currentProfile'>): MdmScope {
  const profile = context.currentProfile;
  const site = profileWorkSite(profile);
  const tenantCode = context.session.tenant.code;
  return { tenantCode, branch: site === null ? null : { ...site, id: profile.siteRef?.mdmReferenceId ?? null } };
}

export const MdmSessionContext = createContext<MdmSession | null>(null);

export function useMdmSession(): MdmSession {
  const session = use(MdmSessionContext);
  if (session === null) throw new Error('useMdmSession requiere el contexto de sesión de MDM');
  return session;
}

/** El alcance de los datos de la sesión de MDM (tenant y sede seleccionada). */
export function useMdmScope(): MdmScope {
  return useMdmSession().scope;
}

/**
 * Cómo se nombra en pantalla a quien hizo algo (`createdBy`, `requestedBy`...): con el nombre de la sesión si es quien
 * mira y «otro usuario» si no; nunca con su GUID (`domain/actor-label.ts`, G-565). Sin sesión, no lanza: oculta el GUID.
 */
export function useActorLabel(): (actor: string | null | undefined) => string {
  const session = use(MdmSessionContext);
  return (actor) => actorLabel(actor, session);
}
