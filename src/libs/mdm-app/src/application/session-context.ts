import { MDM_ROLE_LABEL, type MdmRole, type MdmScope } from '@mdm/contracts';
import type { SystemContext } from '@suite/contracts';
import { createContext, use } from 'react';
import { actorLabel } from '../domain/actor-label.ts';
import { can, type MdmAction } from '../domain/permissions.ts';
import type { AccessBlock, MdmAccessOverride } from './access-override.ts';
import { gateByScopes } from './granted-scopes.ts';

/** Lo que MDM sabe de la sesión de la suite: el rol vigente, quién lo ejerce y el alcance de los datos (solo el tenant). */
export interface MdmSession {
  readonly role: MdmRole;
  /** Nombre visible del rol vigente (cabecera): el de MDM o, con el acceso simulado del prototipo, el del rol del token. */
  readonly roleLabel: string;
  readonly displayName: string;
  /**
   * `sub` de quien ejerce el rol (el id del usuario de la suite). Solo para no ofrecer lo que la regla del segundo
   * usuario impide (API-MDM-004 §3.2): el servidor decide igualmente.
   */
  readonly userId: string;
  /**
   * Alcance de los datos: MDM filtra SOLO por el tenant de la sesión; no hay filtro por sede (decisión del propietario
   * 2026-12-18, deja sin efecto D-058). Con la API el tenant lo pone el BFF; con el simulador, el tenant elige el almacén.
   */
  readonly scope: MdmScope;
  /** Solo para no ofrecer lo que no se puede hacer: el servidor decide (SU-MDM-02). */
  readonly can: (action: MdmAction) => boolean;
  /**
   * Motivo y salida de una acción que el rol no puede, si el anfitrión los da (el acceso simulado del prototipo, que depende de
   * la sede): la pantalla la muestra bloqueada en vez de ocultarla. `null` siempre fuera del prototipo: se oculta, como siempre.
   */
  readonly blockOf: (action: MdmAction) => AccessBlock | null;
}

export function createMdmSession(role: MdmRole, displayName: string, userId: string, scope: MdmScope): MdmSession {
  return { role, roleLabel: MDM_ROLE_LABEL[role], displayName, userId, scope, can: (action) => can(role, action), blockOf: () => null };
}

/** La sesión acotada por los scopes del token de MDM (G-163 de SSM); sin scopes conocidos (`null`), la misma sesión. */
export function withGrantedScopes(session: MdmSession, scopes: readonly string[] | null): MdmSession {
  return scopes === null ? session : { ...session, can: gateByScopes(session.can, scopes) };
}

/**
 * La sesión con el acceso que deduce el anfitrión del token simulado (`MdmAccessOverride`, solo en modo simulado): su `can`
 * sustituye a la matriz por rol y sus motivos solo cuentan para lo que no puede. Sin acceso simulado, la misma sesión.
 */
export function withAccessOverride(session: MdmSession, access: MdmAccessOverride | null): MdmSession {
  if (access === null) return session;
  return { ...session, roleLabel: access.roleLabel, can: access.can, blockOf: (action) => (access.can(action) ? null : access.blockOf(action)) };
}

/**
 * El alcance que entrega el anfitrión: SOLO el tenant de la sesión. La sede del perfil vigente no acota los datos (decisión
 * del propietario 2026-12-18): como mucho se muestra como etiqueta del perfil en el marco.
 */
export function scopeOf(context: Pick<SystemContext, 'session'>): MdmScope {
  return { tenantCode: context.session.tenant.code };
}

export const MdmSessionContext = createContext<MdmSession | null>(null);

export function useMdmSession(): MdmSession {
  const session = use(MdmSessionContext);
  if (session === null) throw new Error('useMdmSession requiere el contexto de sesión de MDM');
  return session;
}

/** El alcance de los datos de la sesión de MDM (solo el tenant). */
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
