import type { SignInTenant, SuiteSession } from '@suite/contracts';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { devSession } from './dev-entry.ts';
import { GATEWAY_SESSION_ENABLED, readGatewaySession, signOutOfGateway } from './gateway-session.ts';
import { createMdmSession, readSession, withCurrentProfile, writeSession, type MdmTestUser } from './mdm-session.ts';
import { MOCK_ACCESS_ENABLED } from './mock-access.ts';

/**
 * Estado de la sesión. Con la sesión de prueba siempre es `ready`. Con la del gateway (H4): `loading` mientras se lee,
 * `ready` con la respuesta (con o sin sesión), `error` si el gateway no respondió y `closed` tras cerrar sesión en MDM, para
 * no volver a entrar solo mientras se sale al lanzador.
 */
export type SessionStatus = 'loading' | 'ready' | 'error' | 'closed';

interface Session {
  readonly session: SuiteSession | null;
  readonly status: SessionStatus;
  /** Scopes del token de MDM con la sesión del gateway (G-163 de SSM); `null` con la de prueba, que no los tiene. */
  readonly scopes: readonly string[] | null;
  /** Entra con una persona de prueba en un tenant y, si tiene varias, en la sede elegida (la primera si no se elige). */
  readonly signIn: (user: MdmTestUser, tenant: SignInTenant) => void;
  /** Abre una sesión ya construida (el prototipo de niveles de acceso, que la rehace al cambiar de persona, sede o UMS). */
  readonly openSession: (next: SuiteSession) => void;
  /** Cierra la sesión de MDM; con el gateway, también su subticket (`POST /auth/mdm/logout`). Resuelve al terminar. */
  readonly signOut: () => Promise<void>;
  /** Cambia el perfil de MDM vigente (la sede). Devuelve `false` si el perfil no es de la sesión: la sesión no cambia. */
  readonly selectProfile: (profileId: string) => boolean;
}

const Context = createContext<Session | null>(null);

/**
 * Sesión de MDM autónomo (D-051), siempre en un tenant (D-053). La de prueba se lee una vez de `sessionStorage` y se escribe al
 * entrar, al cambiar de sede y al salir. La del gateway (`VITE_MDM_SESSION=gateway`, H4) se lee de `/auth/mdm/session` y no se
 * guarda en el navegador: la tiene el gateway.
 */
export function SessionProvider({ children }: { readonly children: ReactNode }) {
  // Sin acceso de prueba en el build (G-669), una sesión mock guardada no se acepta: nadie la pudo emitir.
  const [session, setSession] = useState(() =>
    !GATEWAY_SESSION_ENABLED && MOCK_ACCESS_ENABLED ? (readSession(globalThis.sessionStorage) ?? devSession()) : null,
  );
  const [status, setStatus] = useState<SessionStatus>(GATEWAY_SESSION_ENABLED ? 'loading' : 'ready');
  const [scopes, setScopes] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (!GATEWAY_SESSION_ENABLED) return;
    let vigente = true;
    void readGatewaySession().then((read) => {
      if (!vigente) return;
      setSession(read.type === 'open' ? read.session : null);
      setScopes(read.type === 'open' ? read.scopes : null);
      setStatus(read.type === 'error' ? 'error' : 'ready');
    });
    return () => {
      vigente = false;
    };
  }, []);
  const signIn = useCallback((user: MdmTestUser, tenant: SignInTenant) => {
    const next = createMdmSession(user, tenant, Date.now());
    writeSession(globalThis.sessionStorage, next);
    setSession(next);
  }, []);
  const openSession = useCallback((next: SuiteSession) => {
    writeSession(globalThis.sessionStorage, next);
    setSession(next);
  }, []);
  const signOut = useCallback(async () => {
    setSession(null);
    if (GATEWAY_SESSION_ENABLED) {
      setStatus('closed');
      await signOutOfGateway();
      return;
    }
    writeSession(globalThis.sessionStorage, null);
  }, []);
  const selectProfile = useCallback(
    (profileId: string): boolean => {
      const next = session === null ? null : withCurrentProfile(session, profileId);
      if (next === null) return false;
      if (!GATEWAY_SESSION_ENABLED) writeSession(globalThis.sessionStorage, next);
      setSession(next);
      return true;
    },
    [session],
  );
  const value = useMemo<Session>(
    () => ({ session, status, scopes, signIn, openSession, signOut, selectProfile }),
    [session, status, scopes, signIn, openSession, signOut, selectProfile],
  );
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const value = use(Context);
  if (value === null) throw new Error('useSession requiere un SessionProvider');
  return value;
}
