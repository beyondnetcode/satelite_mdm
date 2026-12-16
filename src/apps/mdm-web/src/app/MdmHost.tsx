import { mdmModule } from '@mdm/app';
import { currentProfileOf, type SuiteSession, type SwitchOutcome, type SystemCode, type SystemContext } from '@suite/contracts';
import {
  HeaderThemeContext,
  SESSION_TEXTS,
  SitePickerDialog,
  SuiteHeaderContext,
  sessionOverview,
  sitePickerTexts,
  type HeaderTheme,
  type SuiteHeader,
} from '@suite/header';
import { useSnackbar } from '@suite/ui';
import { QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { DraftPreviewBar } from '../studio/DraftPreviewBar.tsx';
import { TenantTheme } from '../studio/TenantTheme.tsx';
import { networkSettingsOf } from '../studio/tenant-configuration.ts';
import { useTenantBranding } from '../studio/useTenantBranding.ts';
import { useTenantConfiguration } from '../studio/useTenantConfiguration.ts';
import { withCurrentProfile } from '../session/mdm-session.ts';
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

/** Lo que MDM autónomo ofrece en «Tu sesión» de la cabecera: cambiar el perfil de MDM y abrir el selector de sede. */
interface SessionActions {
  readonly chooseProfile: (system: SystemCode, profileId: string) => Promise<SwitchOutcome>;
  readonly openSiteChooser: () => void;
}

/**
 * Cabecera común sin notificaciones: las notificaciones son un servicio de la Shell, no de MDM. Lleva «Tu sesión» con la
 * organización, la sede de trabajo y el perfil de MDM, y desde ahí se cambia de sede (D-056).
 */
function headerOf(session: SuiteSession, signOut: () => void, actions: SessionActions): SuiteHeader {
  return {
    user: session.user,
    signOut,
    session: { session, systems: [mdmModule], ...actions },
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
 * Shell podrá montar más adelante; aquí MDM funciona sin ella. La sede la elige la persona dentro de MDM (D-056): `selectProfile`
 * cambia el perfil vigente y vuelve a montar la entrada, y la cabecera ofrece el cambio en «Tu sesión».
 */
export function MdmHost({ session, search }: { readonly session: SuiteSession; readonly search: string }) {
  const { signOut, selectProfile } = useSession();
  const { show } = useSnackbar();
  const [choosingSite, setChoosingSite] = useState(false);
  // Toda la configuración es del tenant de la sesión (SaaS multi-tenant, D-053).
  const configuration = useTenantConfiguration(session.tenant);
  // La marca también es del tenant de la sesión, nunca de uno elegido en pantalla (white labeling, D-054).
  const branding = useTenantBranding(session.tenant);
  const [initialSearch] = useState(search);
  const network = configuration.resolved.network;
  const settings = useMemo(() => networkSettingsOf(initialSearch, network), [initialSearch, network]);
  const theme = useSystemTheme();
  // El cambio de sede es local: la sesión de MDM autónomo es suya, así que no hay gateway que lo rechace salvo un perfil ajeno.
  const chooseProfile = useCallback(
    (_system: SystemCode, profileId: string): Promise<SwitchOutcome> => {
      const next = withCurrentProfile(session, profileId);
      return Promise.resolve(next !== null && selectProfile(profileId) ? { type: 'ok', session: next } : { type: 'rejected' });
    },
    [selectProfile, session],
  );
  const openSiteChooser = useCallback(() => setChoosingSite(true), []);
  const header = useMemo(() => headerOf(session, signOut, { chooseProfile, openSiteChooser }), [session, signOut, chooseProfile, openSiteChooser]);
  const sites = useMemo(() => sessionOverview(session, [mdmModule]).systems.find((group) => group.code === 'MDM') ?? null, [session]);
  const context = useMemo<SystemContext | null>(() => {
    const profile = currentProfileOf(session, 'MDM');
    const site = profile?.site ?? null;
    if (profile === null || site === null) return null;
    return {
      session,
      currentProfile: { ...profile, site },
      // Cambia el perfil vigente (la sede) en la sesión propia; con la nueva sesión se vuelve a montar MDM (`key` de `Entry`).
      selectProfile: (profileId: string) => {
        selectProfile(profileId);
      },
      networkSettings: settings,
      bffBase: configuration.resolved.node.baseUrl,
      configuration,
      branding,
    };
  }, [session, settings, configuration, branding, selectProfile]);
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
          <Entry key={context.currentProfile.profileId} context={context} />
        </SuiteHeaderContext>
        {sites !== null && (
          <SitePickerDialog
            isOpen={choosingSite}
            onClose={() => setChoosingSite(false)}
            systemCode="MDM"
            options={sites.options}
            currentId={sites.currentProfileId}
            actionLabel={sitePickerTexts('MDM').change}
            onConfirm={(profileId) => {
              setChoosingSite(false);
              if (profileId === sites.currentProfileId || !selectProfile(profileId)) return;
              const label = sites.options.find((option) => option.profileId === profileId)?.label ?? '';
              show({ text: SESSION_TEXTS.switched('MDM', label) });
            }}
          />
        )}
      </HeaderThemeContext>
      {branding.previewing && <DraftPreviewBar onExit={() => branding.setPreviewing(false)} />}
    </TenantTheme>
  );
}
