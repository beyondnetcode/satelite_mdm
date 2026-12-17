import type { SignInTenant, Site, SuiteSession } from '@suite/contracts';
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { createMdmSession, readSession, withCurrentProfile, writeSession, type MdmTestUser } from './mdm-session.ts';
import { MOCK_ACCESS_ENABLED } from './mock-access.ts';

interface Session {
  readonly session: SuiteSession | null;
  /** Entra con una persona de prueba en un tenant y, si tiene varias, en la sede elegida (la primera si no se elige). */
  readonly signIn: (user: MdmTestUser, tenant: SignInTenant, site?: Site) => void;
  /** Abre una sesión ya construida (el prototipo de niveles de acceso, que la rehace al cambiar de persona, sede o UMS). */
  readonly openSession: (next: SuiteSession) => void;
  readonly signOut: () => void;
  /** Cambia el perfil de MDM vigente (la sede). Devuelve `false` si el perfil no es de la sesión: la sesión no cambia. */
  readonly selectProfile: (profileId: string) => boolean;
}

const Context = createContext<Session | null>(null);

/** Sesión de MDM autónomo (D-051), siempre en un tenant (D-053): se lee una vez de `sessionStorage` y se escribe al entrar, al cambiar de sede y al salir. */
export function SessionProvider({ children }: { readonly children: ReactNode }) {
  // Sin acceso de prueba en el build (G-669), una sesión mock guardada no se acepta: nadie la pudo emitir.
  const [session, setSession] = useState(() => (MOCK_ACCESS_ENABLED ? readSession(globalThis.sessionStorage) : null));
  const signIn = useCallback((user: MdmTestUser, tenant: SignInTenant, site?: Site) => {
    const next = createMdmSession(user, tenant, Date.now(), site);
    writeSession(globalThis.sessionStorage, next);
    setSession(next);
  }, []);
  const openSession = useCallback((next: SuiteSession) => {
    writeSession(globalThis.sessionStorage, next);
    setSession(next);
  }, []);
  const signOut = useCallback(() => {
    writeSession(globalThis.sessionStorage, null);
    setSession(null);
  }, []);
  const selectProfile = useCallback(
    (profileId: string): boolean => {
      const next = session === null ? null : withCurrentProfile(session, profileId);
      if (next === null) return false;
      writeSession(globalThis.sessionStorage, next);
      setSession(next);
      return true;
    },
    [session],
  );
  const value = useMemo<Session>(
    () => ({ session, signIn, openSession, signOut, selectProfile }),
    [session, signIn, openSession, signOut, selectProfile],
  );
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const value = use(Context);
  if (value === null) throw new Error('useSession requiere un SessionProvider');
  return value;
}
