import {
  MdmGrantedScopesContext,
  MdmLegacyAddressContext,
  MdmPartyApiContext,
  MdmTenantAdminContext,
  MdmTenantRegionContext,
  MdmTenantTypeContext,
  mdmModule,
} from "@mdm/app";
import {
  currentProfileOf,
  type SuiteSession,
  type SwitchOutcome,
  type SystemCode,
  type SystemContext,
  type SystemDescriptor,
} from "@suite/contracts";
import {
  HeaderThemeContext,
  SESSION_TEXTS,
  SitePickerDialog,
  SuiteHeaderContext,
  sessionOverview,
  sitePickerTexts,
  type HeaderTheme,
  type SuiteHeader,
} from "@suite/header";
import { useSnackbar } from "@suite/ui";
import { QueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { TenantTheme } from "../studio/TenantTheme.tsx";
import { networkSettingsOf } from "../studio/tenant-configuration.ts";
import { useTenantAdminUrl } from "../studio/useTenantAdminUrl.ts";
import { useTenantBranding } from "../studio/useTenantBranding.ts";
import { useTenantRegion } from "../studio/useTenantRegion.ts";
import { useTenantType } from "../studio/useTenantType.ts";
import { useTenantConfiguration } from "../studio/useTenantConfiguration.ts";
import {
  GATEWAY_SESSION_ENABLED,
  reportLegacyAddress,
} from "../session/gateway-session.ts";
import { mdmGrantedProfile, withCurrentProfile } from "../session/mdm-session.ts";
import { useSession } from "../session/SessionContext.tsx";
import { volverALaSuite } from "../session/salida-al-lanzador.ts";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeSystemTheme(notify: () => void): () => void {
  const query =
    typeof globalThis.matchMedia === "function"
      ? globalThis.matchMedia(DARK_QUERY)
      : null;
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
}

/** MDM autónomo sigue el tema del sistema operativo; el selector de tema es de la Shell (G-648). */
function useSystemTheme(): HeaderTheme {
  const dark = useSyncExternalStore(
    subscribeSystemTheme,
    () =>
      typeof globalThis.matchMedia === "function"
        ? globalThis.matchMedia(DARK_QUERY).matches
        : false,
    () => false,
  );
  return useMemo(
    () => ({ effectiveTheme: dark ? "dark" : "light", themeSelector: null }),
    [dark],
  );
}

/** Lo que MDM autónomo ofrece en «Tu sesión» de la cabecera: cambiar el perfil de MDM y abrir el selector de sede. */
interface SessionActions {
  readonly chooseProfile: (
    system: SystemCode,
    profileId: string,
  ) => Promise<SwitchOutcome>;
  readonly openSiteChooser: () => void;
}

/**
 * Cabecera común sin notificaciones: las notificaciones son un servicio de la Shell, no de MDM. Lleva «Tu sesión» con la
 * organización, la sede de trabajo y el perfil de MDM, y desde ahí se cambia de sede (D-056).
 */
function headerOf(
  session: SuiteSession,
  signOut: () => void,
  actions: SessionActions,
  systems: readonly SystemDescriptor[],
): SuiteHeader {
  return {
    user: session.user,
    signOut,
    session: { session, systems, ...actions },
    notifications: {
      queryClient: new QueryClient(),
      queryRoot: ["mdm", "notificaciones"],
      profile: null,
      unreadCount: 0,
      recent: [],
      list: () => Promise.resolve({ items: [], nextCursor: null, unread: 0 }),
      markRead: () => Promise.resolve({ type: "ok", unread: 0 }),
      markAllRead: () =>
        Promise.resolve({ type: "ok", markedCount: 0, unread: 0 }),
      announce: () => undefined,
    },
  };
}

interface MdmHostProps {
  readonly session: SuiteSession;
  readonly search: string;
  /**
   * Cómo nombra la cabecera los roles de la sesión; por omisión, el descriptor de MDM. Solo el prototipo de niveles de acceso
   * (modo simulado) pasa el suyo: sus perfiles traen el rol del token (`VIEWER`, `tr-auditor`…), que `mdmModule` no conoce.
   */
  readonly system?: SystemDescriptor;
  /**
   * Rol con el que se monta la entrada de MDM en lugar del rol del perfil. Solo el prototipo de niveles de acceso: su acceso
   * simulado traduce el rol del token a funciones, y la entrada se monta con un rol de MDM que el simulador deja escribir.
   */
  readonly entryRole?: string;
}

/**
 * ANFITRIÓN PROPIO DE MDM (D-051). Hace lo que hacía la Shell, y nada más: con la sesión propia construye el
 * `SystemContext` del contrato —con la configuración del tenant (Studio, D-053)— y monta la entrada de MDM (`mdmModule.Entry`). Es el mismo adaptador que la
 * Shell podrá montar más adelante; aquí MDM funciona sin ella. La sede la elige la persona dentro de MDM (D-056): `selectProfile`
 * cambia el perfil vigente y vuelve a montar la entrada, y la cabecera ofrece el cambio en «Tu sesión».
 */
export function MdmHost({ session, search, system, entryRole }: MdmHostProps) {
  const { signOut, selectProfile, scopes } = useSession();
  const { show } = useSnackbar();
  const [choosingSite, setChoosingSite] = useState(false);
  // Toda la configuración es del tenant de la sesión (SaaS multi-tenant, D-053).
  const configuration = useTenantConfiguration(session.tenant);
  // La marca también es del tenant de la sesión, nunca de uno elegido en pantalla; se edita en el Studio de la suite (D-054, D-063).
  const brandKit = useTenantBranding(session.tenant);
  // La región que el tenant eligió en el Studio de la suite (D-070): MDM solo la aplica.
  const region = useTenantRegion(session.tenant.code);
  // Solo el tenant interno cambia los datos comunes a todos (D-069): MDM no se lo ofrece a un cliente.
  const tenantType = useTenantType(session.tenant.code);
  // Los tenants se administran en la suite (D-082): MDM solo ofrece ir a quien puede.
  const tenantAdminUrl = useTenantAdminUrl(session.sessionId);
  const [initialSearch] = useState(search);
  const network = configuration.resolved.network;
  const settings = useMemo(
    () => networkSettingsOf(initialSearch, network),
    [initialSearch, network],
  );
  const theme = useSystemTheme();
  // El cambio de sede es local: la sesión de MDM autónomo es suya, así que no hay gateway que lo rechace salvo un perfil ajeno.
  const chooseProfile = useCallback(
    (_system: SystemCode, profileId: string): Promise<SwitchOutcome> => {
      const next = withCurrentProfile(session, profileId);
      return Promise.resolve(
        next !== null && selectProfile(profileId)
          ? { type: "ok", session: next }
          : { type: "rejected" },
      );
    },
    [selectProfile, session],
  );
  const openSiteChooser = useCallback(() => setChoosingSite(true), []);
  const systems = useMemo(() => [system ?? mdmModule], [system]);
  // Cerrar sesión cierra solo MDM y vuelve a la suite con su sesión viva; el cierre global es del shell (D-040 de SSM).
  const signOutToLauncher = useCallback(() => {
    void signOut().finally(volverALaSuite);
  }, [signOut]);
  const header = useMemo(
    () =>
      headerOf(
        session,
        signOutToLauncher,
        { chooseProfile, openSiteChooser },
        systems,
      ),
    [session, signOutToLauncher, chooseProfile, openSiteChooser, systems],
  );
  const sites = useMemo(
    () =>
      sessionOverview(session, systems).systems.find(
        (group) => group.code === "MDM",
      ) ?? null,
    [session, systems],
  );
  const context = useMemo<SystemContext | null>(() => {
    const profile = currentProfileOf(session, "MDM");
    // La sede la da `site` o, fuera del catálogo `SITES`, solo la sucursal (`siteRef`, D-952); sin ninguna, MDM entra igual
    // como «Todas las sedes»: segmenta solo por tenant (decisión del propietario 2026-12-18).
    if (profile === null) return null;
    const granted = mdmGrantedProfile(profile);
    return {
      session,
      currentProfile:
        entryRole === undefined ? granted : { ...granted, role: entryRole },
      // Cambia el perfil vigente (la sede) en la sesión propia; con la nueva sesión se vuelve a montar MDM (`key` de `Entry`).
      selectProfile: (profileId: string) => {
        selectProfile(profileId);
      },
      networkSettings: settings,
      bffBase: configuration.resolved.node.baseUrl,
      configuration,
    };
  }, [session, settings, configuration, selectProfile, entryRole]);
  if (context === null) {
    return (
      <p role="alert" className="p-8 text-body-large">
        Tu sesión no tiene un perfil de MDM.
      </p>
    );
  }
  const Entry = mdmModule.Entry;
  return (
    <TenantTheme kit={brandKit}>
      <HeaderThemeContext value={theme}>
        <SuiteHeaderContext value={header}>
          {/* Con la sesión del gateway, los scopes que UMS concede acotan lo que el rol permite (G-163 de SSM). */}
          <MdmGrantedScopesContext value={scopes}>
            <MdmTenantRegionContext value={region}>
              {/* Detrás del gateway está `mdm-api`: los socios de negocio son los reales (D-074). */}
              <MdmPartyApiContext value={GATEWAY_SESSION_ENABLED}>
                <MdmTenantAdminContext value={tenantAdminUrl}>
                  <MdmTenantTypeContext value={tenantType}>
                    <MdmLegacyAddressContext value={reportLegacyAddress}>
                      <Entry key={context.currentProfile.profileId} context={context} />
                    </MdmLegacyAddressContext>
                  </MdmTenantTypeContext>
                </MdmTenantAdminContext>
              </MdmPartyApiContext>
            </MdmTenantRegionContext>
          </MdmGrantedScopesContext>
        </SuiteHeaderContext>
        {sites !== null && (
          <SitePickerDialog
            isOpen={choosingSite}
            onClose={() => setChoosingSite(false)}
            systemCode="MDM"
            options={sites.options}
            currentId={sites.currentProfileId}
            actionLabel={sitePickerTexts("MDM").change}
            onConfirm={(profileId) => {
              setChoosingSite(false);
              if (
                profileId === sites.currentProfileId ||
                !selectProfile(profileId)
              )
                return;
              const label =
                sites.options.find((option) => option.profileId === profileId)
                  ?.label ?? "";
              show({ text: SESSION_TEXTS.switched("MDM", label) });
            }}
          />
        )}
      </HeaderThemeContext>
    </TenantTheme>
  );
}
