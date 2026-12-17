import { PageLoading } from '@suite/ui';
import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { isPrototypeSession } from '../access-prototype/prototype-session.ts';
import { TENANT_PARAM, requestedTenant, withoutTenantParam } from '../session/mdm-session.ts';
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
  const { session } = useSession();
  const location = useLocation();
  const tenant = requestedTenant(location.search);
  const target = `${location.pathname}${withoutTenantParam(location.search)}`;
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
      <Route path="acceso" element={MOCK_ACCESS_ENABLED ? <SignInPage /> : <AccessUnavailable />} />
      <Route path="mdm/*" element={<MdmRoute />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
