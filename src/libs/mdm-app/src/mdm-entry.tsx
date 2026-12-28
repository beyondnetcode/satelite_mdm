import { isMdmRole, scopeKey, type MdmScope } from '@mdm/contracts';
import { type NetworkSettings, type SystemEntryProps } from '@suite/contracts';
import type { CommunicationNode } from '@suite/studio';
import { LocaleBoundary, PageLoading } from '@suite/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { Suspense, use, useMemo, useState, type ReactNode } from 'react';
import { MdmAccessOverrideContext } from './application/access-override.ts';
import { MdmConfigurationContext } from './application/configuration-context.ts';
import { MdmGrantedScopesContext } from './application/granted-scopes.ts';
import { MdmSessionContext, createMdmSession, scopeOf, withAccessOverride, withGrantedScopes } from './application/session-context.ts';
import { MdmGatewayProvider } from './infrastructure/MdmGatewayProvider.tsx';
import { PartyApiProvider } from './infrastructure/PartyApiProvider.tsx';
import { createMdmQueryClient } from './infrastructure/query-client.ts';
import { MdmRoutes } from './presentation/MdmRoutes.tsx';
import { MdmShell } from './presentation/shell/MdmShell.tsx';
// Tokens de componente locales (anchos de panel, SU-UI-MDM-01): viajan con la entrada perezosa de MDM.
import './mdm-tokens.css';

/**
 * Entrada de MDM y raíz de composición (D-026, D-044): recibe el `SystemContext` del anfitrión, cablea la
 * infraestructura (gateway validado en la frontera —HTTP en producción, mock bajo demanda en pruebas y desarrollo— y caché de servidor propia) y monta el marco y las rutas.
 * Se carga con `React.lazy(import())`: es el punto que se convertirá en el remote de Module Federation.
 */
export default function MdmEntry({ context }: SystemEntryProps) {
  const role = context.currentProfile.role;
  const displayName = context.session.user.fullName;
  const userId = context.session.user.id;
  const node = context.configuration?.resolved.node ?? null;
  // Alcance de los datos: solo el tenant de la sesión (decisión del propietario 2026-12-18: no hay filtro por sede).
  const { tenantCode } = scopeOf(context);
  const scope = useMemo<MdmScope>(() => ({ tenantCode }), [tenantCode]);
  // Solo en modo simulado el anfitrión entrega el acceso deducido del token del prototipo (rol → funciones); si no, `null`.
  const access = use(MdmAccessOverrideContext);
  // Con la sesión del gateway, los scopes que UMS concede acotan lo que el rol permite (G-163 de SSM).
  const scopes = use(MdmGrantedScopesContext);
  const session = useMemo(
    () =>
      isMdmRole(role)
        ? withAccessOverride(withGrantedScopes(createMdmSession(role, displayName, userId, scope), scopes), access)
        : null,
    [role, displayName, userId, scope, access, scopes],
  );
  // La guarda del anfitrión ya descartó los perfiles con un rol que MDM no conoce: aquí no hay nada que montar.
  if (session === null) return null;
  return (
    <LocaleBoundary>
    <MdmSessionContext value={session}>
      <MdmConfigurationContext value={context.configuration ?? null}>
      {/*
        El `key` por perfil, por alcance (tenant) y por nodo reinicia la caché de servidor al cambiar de perfil (ADR-0156 §2.6),
        de tenant —React Query nunca mezcla datos de dos tenants— o de origen de datos (D-053).
      */}
      <MdmProviders
        key={`${context.currentProfile.profileId}|${scopeKey(scope)}|${nodeKey(node)}`}
        settings={context.networkSettings}
        actor={context.session.user.id}
        node={node}
        scope={scope}
      >
        <MdmShell tenantName={context.session.tenant.name} tenantCode={context.session.tenant.code}>
          <Suspense fallback={<PageLoading />}>
            <MdmRoutes />
          </Suspense>
        </MdmShell>
      </MdmProviders>
      </MdmConfigurationContext>
    </MdmSessionContext>
    </LocaleBoundary>
  );
}

/** Identidad del nodo para reiniciar la caché si cambia por dónde se habla con el backend. */
function nodeKey(node: CommunicationNode | null): string {
  return node === null ? 'fabrica' : `${node.dataSource}|${node.baseUrl}|${String(node.timeoutMs)}|${String(node.retryReads)}`;
}

function MdmProviders({
  settings,
  actor,
  node,
  scope,
  children,
}: {
  readonly settings: NetworkSettings;
  readonly actor: string;
  readonly node: CommunicationNode | null;
  readonly scope: MdmScope;
  readonly children: ReactNode;
}) {
  // Con la API (`MDM_DATA_SOURCE=http`) las lecturas se reintentan con la política común (`@suite/http`); con el simulador, no.
  const [queryClient] = useState(() =>
    createMdmQueryClient({ retryReads: (import.meta.env.VITE_MDM_DATA_SOURCE === 'http' || node?.dataSource === 'http') && node?.retryReads !== false }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <MdmGatewayProvider settings={settings} actor={actor} node={node} scope={scope}>
        <PartyApiProvider node={node}>{children}</PartyApiProvider>
      </MdmGatewayProvider>
    </QueryClientProvider>
  );
}
