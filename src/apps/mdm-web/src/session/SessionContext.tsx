import type { SignInTenant, SuiteSession } from '@suite/contracts';
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { createMdmSession, readSession, writeSession, type MdmTestUser } from './mdm-session.ts';

interface Session {
  readonly session: SuiteSession | null;
  readonly signIn: (user: MdmTestUser, tenant: SignInTenant) => void;
  readonly signOut: () => void;
}

const Context = createContext<Session | null>(null);

/** Sesión de MDM autónomo (D-051), siempre en un tenant (D-053): se lee una vez de `sessionStorage` y se escribe al entrar y al salir. */
export function SessionProvider({ children }: { readonly children: ReactNode }) {
  const [session, setSession] = useState(() => readSession(globalThis.sessionStorage));
  const signIn = useCallback((user: MdmTestUser, tenant: SignInTenant) => {
    const next = createMdmSession(user, tenant);
    writeSession(globalThis.sessionStorage, next);
    setSession(next);
  }, []);
  const signOut = useCallback(() => {
    writeSession(globalThis.sessionStorage, null);
    setSession(null);
  }, []);
  const value = useMemo<Session>(() => ({ session, signIn, signOut }), [session, signIn, signOut]);
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const value = use(Context);
  if (value === null) throw new Error('useSession requiere un SessionProvider');
  return value;
}
