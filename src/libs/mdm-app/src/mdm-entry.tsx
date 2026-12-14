import { isMdmRole } from '@mdm/contracts';
import { profileSiteName, type NetworkSettings, type SystemEntryProps } from '@suite/contracts';
import { PageLoading } from '@suite/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { Suspense, useMemo, useState, type ReactNode } from 'react';
import { MdmSessionContext, createMdmSession } from './application/session-context.ts';
import { MdmGatewayProvider } from './infrastructure/MdmGatewayProvider.tsx';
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
  const session = useMemo(() => (isMdmRole(role) ? createMdmSession(role, displayName, userId) : null), [role, displayName, userId]);
  // La guarda del anfitrión ya descartó los perfiles con un rol que MDM no conoce: aquí no hay nada que montar.
  if (session === null) return null;
  return (
    <MdmSessionContext value={session}>
      {/* El `key` por perfil reinicia la caché de servidor al cambiar de perfil (ADR-0156 §2.6). */}
      <MdmProviders key={context.currentProfile.profileId} settings={context.networkSettings} actor={context.session.user.id}>
        <MdmShell site={profileSiteName(context.currentProfile)} businessUnit={context.currentProfile.businessUnit ?? null}>
          <Suspense fallback={<PageLoading />}>
            <MdmRoutes />
          </Suspense>
        </MdmShell>
      </MdmProviders>
    </MdmSessionContext>
  );
}

function MdmProviders({ settings, actor, children }: { readonly settings: NetworkSettings; readonly actor: string; readonly children: ReactNode }) {
  // Con la API (`MDM_DATA_SOURCE=http`) las lecturas se reintentan con la política común (`@suite/http`); con el simulador, no.
  const [queryClient] = useState(() => createMdmQueryClient({ retryReads: import.meta.env.VITE_MDM_DATA_SOURCE === 'http' }));
  return (
    <QueryClientProvider client={queryClient}>
      <MdmGatewayProvider settings={settings} actor={actor}>
        {children}
      </MdmGatewayProvider>
    </QueryClientProvider>
  );
}
