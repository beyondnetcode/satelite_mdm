import { PageLoading } from '@suite/ui';
import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { isPrototypeSession } from '../access-prototype/prototype-session.ts';
import { TENANT_PARAM, requestedTenant, withoutTenantParam } from '../session/mdm-session.ts';
import { GATEWAY_SESSION_ENABLED, loginUrl, reportLegacyAddress } from '../session/gateway-session.ts';
import { navegacion } from '../session/salida-al-lanzador.ts';
import { useSession } from '../session/SessionContext.tsx';
import { MOCK_ACCESS_ENABLED } from '../session/mock-access.ts';
import { MdmHost } from './MdmHost.tsx';
import { SignInPage, type SignInState } from './SignInPage.tsx';
import { ACCESS_REASON_PARAM, ACCESS_ROUTE_TEXTS, SIGN_IN_PATH } from './app-texts.ts';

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
    return <Navigate to={SIGN_IN_PATH} replace state={state} />;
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
  if (status === 'error') return <AccessMessage title={ACCESS_ROUTE_TEXTS.unavailableTitle} text={ACCESS_ROUTE_TEXTS.unavailableText} />;
  if (status === 'closed') return <AccessMessage title={ACCESS_ROUTE_TEXTS.closedTitle} text={ACCESS_ROUTE_TEXTS.closedText} />;
  return <PageLoading />;
}

/* Por qué no se pudo entrar (`/mdm/access?reason=`), como lo dice el gateway; el motivo se muestra, nunca se interpreta como
   HTML. Los textos, en `ACCESS_ROUTE_TEXTS.reasons`. */

function GatewayAccessDenied({ legacyArea }: { readonly legacyArea?: string }) {
  const { search, key } = useLocation();
  useEffect(() => {
    if (legacyArea !== undefined) reportLegacyAddress(legacyArea);
  }, [legacyArea, key]);
  const reason = new URLSearchParams(search).get(ACCESS_REASON_PARAM) ?? '';
  return <AccessMessage title={ACCESS_ROUTE_TEXTS.deniedTitle} text={ACCESS_ROUTE_TEXTS.reasons[reason] ?? ACCESS_ROUTE_TEXTS.defaultReason} />;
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
  return <Navigate to={`/mdm/business-partners${search}`} replace />;
}

/** `/acceso`, la dirección anterior del inicio de sesión (D-103). */
function FormerSignInRedirect() {
  const location = useLocation();
  return <Navigate to={{ pathname: SIGN_IN_PATH, search: location.search }} replace state={location.state as unknown} />;
}

/**
 * Lo que muestra `/sign-in` en un build sin acceso de prueba (producción por omisión, G-669): nadie entra hasta integrar
 * UMS (G-124). Sin personas de prueba ni formulario: el build no los incluye.
 */
function AccessUnavailable() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-headline-medium">{ACCESS_ROUTE_TEXTS.noSignInTitle}</h1>
      <p className="text-body-medium text-on-surface-variant">{ACCESS_ROUTE_TEXTS.noSignInText}</p>
    </main>
  );
}

/**
 * Rutas de MDM autónomo (D-051): `/sign-in` es el inicio de sesión propio y `/mdm/*` es MDM. Las URLs de MDM son
 * las mismas que dentro de la Shell, para que un enlace funcione en los dos sitios. Las dos de acceso en español (D-103) se conservan
 * mientras se usen: un gateway anterior a D-103 de `satelite_ssm` envía a `/mdm/acceso`.
 */
export function AppRoutes() {
  return (
    <Routes>
      {GATEWAY_SESSION_ENABLED && <Route path="mdm/access" element={<GatewayAccessDenied />} />}
      {GATEWAY_SESSION_ENABLED && <Route path="mdm/acceso" element={<GatewayAccessDenied legacyArea="acceso" />} />}
      <Route path="acceso" element={<FormerSignInRedirect />} />
      <Route path={SIGN_IN_PATH} element={!GATEWAY_SESSION_ENABLED && MOCK_ACCESS_ENABLED ? <SignInPage /> : <AccessUnavailable />} />
      <Route path="mdm/*" element={<MdmRoute />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
