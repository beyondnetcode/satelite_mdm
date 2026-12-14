import type { MdmRole } from '@mdm/contracts';
import { createContext, use } from 'react';
import { actorLabel } from '../domain/actor-label.ts';
import { can, type MdmAction } from '../domain/permissions.ts';

/** Lo que MDM sabe de la sesión de la suite: el rol vigente y quién lo ejerce. */
export interface MdmSession {
  readonly role: MdmRole;
  readonly displayName: string;
  /**
   * `sub` de quien ejerce el rol (el id del usuario de la suite). Solo para no ofrecer lo que la regla del segundo
   * usuario impide (API-MDM-004 §3.2): el servidor decide igualmente.
   */
  readonly userId: string;
  /** Solo para no ofrecer lo que no se puede hacer: el servidor decide (SU-MDM-02). */
  readonly can: (action: MdmAction) => boolean;
}

export function createMdmSession(role: MdmRole, displayName: string, userId: string): MdmSession {
  return { role, displayName, userId, can: (action) => can(role, action) };
}

export const MdmSessionContext = createContext<MdmSession | null>(null);

export function useMdmSession(): MdmSession {
  const session = use(MdmSessionContext);
  if (session === null) throw new Error('useMdmSession requiere el contexto de sesión de MDM');
  return session;
}

/**
 * Cómo se nombra en pantalla a quien hizo algo (`createdBy`, `requestedBy`...): con el nombre de la sesión si es quien
 * mira y «otro usuario» si no; nunca con su GUID (`domain/actor-label.ts`, G-565). Sin sesión, no lanza: oculta el GUID.
 */
export function useActorLabel(): (actor: string | null | undefined) => string {
  const session = use(MdmSessionContext);
  return (actor) => actorLabel(actor, session);
}
