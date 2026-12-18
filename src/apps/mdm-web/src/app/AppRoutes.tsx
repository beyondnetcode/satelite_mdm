import { PageLoading } from '@suite/ui';
import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { isPrototypeSession } from '../access-prototype/prototype-session.ts';
import { TENANT_PARAM, requestedTenant, withoutTenantParam } from '../session/mdm-session.ts';
import { GATEWAY_SESSION_ENABLED, loginUrl } from '../session/gateway-session.ts';
import { navegacion } from '../session/salida-al-lanzador.ts';
import { useSession } from '../session/SessionContext.tsx';
import { MOCK_ACCESS_ENABLED } from '../session/mock-access.ts';
import { MdmHost } from './MdmHost.tsx';
import { SignInPage, type SignInState } from './SignInPage.tsx';

/**
 * Prototipo «niveles de acceso con UMS» (PADR-SSM-005, borrador): solo con el acceso de prueba y en un chunk perezoso. La
 * condición repite la de `MOCK_ACCESS_ENABLED` a propósito: el empaquetador solo descarta el `import()` (y con él el chunk y los
 * datos del prototipo que comparte con este módulo) si, sustituido `import.meta.env`, la condición queda como literal aquí
 * mismo; con la constante importada emite el chunk igual. `scripts/build-seguro.mjs` comprueba en `dist/` que no queda rastro.
 */
const AccessPrototypeHost =
  import.meta.env.DEV || import.meta.env.VITE_MDM_MOCK_ACCESS === 'true' ? lazy(() => import('../access-prototype/AccessPrototypeHost.tsx')) : null;

/**
 * Guarda de sesión: sin sesión, al acceso, recordando la dirección pedida para volver a ella. Si la URL trae la organización
 * del lanzador de la suite (`?tenant=DOUKAST`, D-056), el acceso se abre con ese tenant fijo, y una sesión de OTRO tenant pide
 * entrar de nuevo con el que llegó. Un código desconocido se ignora. El parámetro no viaja a MDM: se retira de la dirección.
 */
function MdmRoute() {
  const { session, status } = useSession();
  const location = useLocation();
  const tenant = requestedTenant(location.search);
  const target = `${location.pathname}${withoutTenantParam(location.search)}`;
  if (GATEWAY_SESSION_ENABLED && (session === null || (tenant !== undefined && tenant.code !== session.tenant.code))) {
    // La pista del lanzador (`?tenant_hint=`, G-097) o el `?tenant=` de siempre: solo preselecciona; el tenant lo decide el token.
    const hint = tenant?.code ?? new URLSearchParams(location.search).get('tenant_hint') ?? undefined;
    return <GatewayEntry status={status} target={target} tenantHint={hint} />;
  }
  if (session === null || (tenant !== undefined && tenant.code !== session.tenant.code)) {
    const state: SignInState = { from: target, ...(tenant === undefined ? {} : { tenant: tenant.code }) };
    return <Navigate to="/acceso" replace state={state} />;
  }
  if (new URLSearchParams(location.search).has(TENANT_PARAM)) return <Navigate to={target} replace />;
  if (AccessPrototypeHost !== null && isPrototypeSession(session)) {
    return (
      <Suspense fallback={<PageLoading />}>
        <AccessPrototypeHost session={session} search={location.search} />
      </Suspense>
    );
  }
  return <MdmHost session={session} search={location.search} />;
}

/**
 * Sin sesión de MDM en el gateway (H4, PT 1.9b): se entra por `/auth/mdm/login`, que va a UMS y vuelve SIN pedir la clave
 * porque la sesión de la suite sigue viva. Si el gateway no responde, o tras cerrar sesión en MDM mientras se sale al
 * lanzador, no se navega: así no hay bucles de entrada.
 */
function GatewayEntry({ status, target, tenantHint }: { readonly status: string; readonly target: string; readonly tenantHint: string | undefined }) {
  useEffect(() => {
    if (status === 'ready') navegacion.ir(loginUrl(target, tenantHint));
  }, [status, target, tenantHint]);
  if (status === 'error') return <AccessMessage title="MDM no está disponible" text="No pudimos leer tu sesión de la suite. Vuelve a intentarlo en unos minutos." />;
  if (status === 'closed') return <AccessMessage title="Cerraste sesión en MDM" text="Tu sesión de la suite sigue abierta en el lanzador." />;
  return <PageLoading />;
}

/** Por qué no se pudo entrar (`/mdm/acceso?motivo=`), como lo dice el gateway; el motivo se muestra, nunca se interpreta como HTML. */
const MOTIVOS: Readonly<Record<string, string>> = {
  'sin-acceso': 'Tu usuario no tiene un perfil de MDM en esta organización. Pídelo al administrador de tu organización.',
  'ums-no-disponible': 'UMS no está disponible en este momento. Vuelve a intentarlo en unos minutos.',
  expirada: 'Tu sesión venció. Entra de nuevo desde el lanzador de la suite.',
  error: 'El acceso no se completó. Entra de nuevo desde el lanzador de la suite.',
};

function GatewayAccessDenied() {
  const { search } = useLocation();
  const motivo = new URLSearchParams(search).get('motivo') ?? '';
  return <AccessMessage title="No pudiste entrar a MDM" text={MOTIVOS[motivo] ?? 'El acceso no se completó. Entra de nuevo desde el lanzador de la suite.'} />;
}

function AccessMessage({ title, text }: { readonly title: string; readonly text: string }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-headline-medium">{title}</h1>
      <p className="text-body-medium text-on-surface-variant">{text}</p>
    </main>
  );
}

/** La raíz y cualquier otra dirección llevan al inicio de MDM conservando la consulta (`?tenant=`, `?simulation=`). */
function HomeRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/mdm/organizaciones${search}`} replace />;
}

/**
 * Lo que muestra `/acceso` en un build sin acceso de prueba (producción por omisión, G-669): nadie entra hasta integrar
 * UMS (G-124). Sin personas de prueba ni formulario: el build no los incluye.
 */
function AccessUnavailable() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-headline-medium">Acceso no disponible</h1>
      <p className="text-body-medium text-on-surface-variant">
        Este despliegue de MDM aún no tiene inicio de sesión: llegará con la identidad de la suite (UMS).
      </p>
    </main>
  );
}

/**
 * Rutas de MDM autónomo (D-051): `/acceso` es el inicio de sesión propio y `/mdm/*` es MDM. Las URLs de MDM son
 * las mismas que dentro de la Shell, para que un enlace funcione en los dos sitios.
 */
export function AppRoutes() {
  return (
    <Routes>
      {GATEWAY_SESSION_ENABLED && <Route path="mdm/acceso" element={<GatewayAccessDenied />} />}
      <Route path="acceso" element={!GATEWAY_SESSION_ENABLED && MOCK_ACCESS_ENABLED ? <SignInPage /> : <AccessUnavailable />} />
      <Route path="mdm/*" element={<MdmRoute />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
