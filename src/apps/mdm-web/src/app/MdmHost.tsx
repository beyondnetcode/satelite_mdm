import { mdmModule } from '@mdm/app';
import { currentProfileOf, type SuiteSession, type SystemContext } from '@suite/contracts';
import { HeaderThemeContext, SuiteHeaderContext, type HeaderTheme, type SuiteHeader } from '@suite/header';
import { QueryClient } from '@tanstack/react-query';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { DraftPreviewBar } from '../studio/DraftPreviewBar.tsx';
import { TenantTheme } from '../studio/TenantTheme.tsx';
import { networkSettingsOf } from '../studio/tenant-configuration.ts';
import { useTenantBranding } from '../studio/useTenantBranding.ts';
import { useTenantConfiguration } from '../studio/useTenantConfiguration.ts';
import { useSession } from '../session/SessionContext.tsx';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function subscribeSystemTheme(notify: () => void): () => void {
  const query = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(DARK_QUERY) : null;
  query?.addEventListener('change', notify);
  return () => query?.removeEventListener('change', notify);
}

/** MDM autónomo sigue el tema del sistema operativo; el selector de tema es de la Shell (G-648). */
function useSystemTheme(): HeaderTheme {
  const dark = useSyncExternalStore(
    subscribeSystemTheme,
    () => (typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(DARK_QUERY).matches : false),
    () => false,
  );
  return useMemo(() => ({ effectiveTheme: dark ? 'dark' : 'light', themeSelector: null }), [dark]);
}

/** Cabecera común sin notificaciones: las notificaciones son un servicio de la Shell, no de MDM. */
function headerOf(session: SuiteSession, signOut: () => void): SuiteHeader {
  return {
    user: session.user,
    signOut,
    notifications: {
      queryClient: new QueryClient(),
      queryRoot: ['mdm', 'notificaciones'],
      profile: null,
      unreadCount: 0,
      recent: [],
      list: () => Promise.resolve({ items: [], nextCursor: null, unread: 0 }),
      markRead: () => Promise.resolve({ type: 'ok', unread: 0 }),
      markAllRead: () => Promise.resolve({ type: 'ok', markedCount: 0, unread: 0 }),
      announce: () => undefined,
    },
  };
}

/**
 * ANFITRIÓN PROPIO DE MDM (D-051). Hace lo que hacía la Shell, y nada más: con la sesión propia construye el
 * `SystemContext` del contrato —con la configuración del tenant (Studio, D-053)— y monta la entrada de MDM (`mdmModule.Entry`). Es el mismo adaptador que la
 * Shell podrá montar más adelante; aquí MDM funciona sin ella.
 */
export function MdmHost({ session, search }: { readonly session: SuiteSession; readonly search: string }) {
  const { signOut } = useSession();
  // Toda la configuración es del tenant de la sesión (SaaS multi-tenant, D-053).
  const configuration = useTenantConfiguration(session.tenant);
  // La marca también es del tenant de la sesión, nunca de uno elegido en pantalla (white labeling, D-054).
  const branding = useTenantBranding(session.tenant);
  const [initialSearch] = useState(search);
  const network = configuration.resolved.network;
  const settings = useMemo(() => networkSettingsOf(initialSearch, network), [initialSearch, network]);
  const theme = useSystemTheme();
  const header = useMemo(() => headerOf(session, signOut), [session, signOut]);
  const context = useMemo<SystemContext | null>(() => {
    const profile = currentProfileOf(session, 'MDM');
    const site = profile?.site ?? null;
    if (profile === null || site === null) return null;
    return {
      session,
      currentProfile: { ...profile, site },
      selectProfile: () => undefined,
      networkSettings: settings,
      bffBase: configuration.resolved.node.baseUrl,
      configuration,
      branding,
    };
  }, [session, settings, configuration, branding]);
  if (context === null) {
    return (
      <p role="alert" className="p-8 text-body-large">
        Tu sesión no tiene un perfil de MDM con sede.
      </p>
    );
  }
  const Entry = mdmModule.Entry;
  return (
    <TenantTheme kit={branding.inUse}>
      <HeaderThemeContext value={theme}>
        <SuiteHeaderContext value={header}>
          <Entry context={context} />
        </SuiteHeaderContext>
      </HeaderThemeContext>
      {branding.previewing && <DraftPreviewBar onExit={() => branding.setPreviewing(false)} />}
    </TenantTheme>
  );
}
