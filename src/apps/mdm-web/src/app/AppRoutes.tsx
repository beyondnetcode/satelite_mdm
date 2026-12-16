import { Navigate, Route, Routes, useLocation } from 'react-router';
import { TENANT_PARAM, requestedTenant, withoutTenantParam } from '../session/mdm-session.ts';
import { useSession } from '../session/SessionContext.tsx';
import { MdmHost } from './MdmHost.tsx';
import { SignInPage, type SignInState } from './SignInPage.tsx';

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
  return <MdmHost session={session} search={location.search} />;
}

/** La raíz y cualquier otra dirección llevan al inicio de MDM conservando la consulta (`?tenant=`, `?simulation=`). */
function HomeRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/mdm/organizaciones${search}`} replace />;
}

/**
 * Rutas de MDM autónomo (D-051): `/acceso` es el inicio de sesión propio y `/mdm/*` es MDM. Las URLs de MDM son
 * las mismas que dentro de la Shell, para que un enlace funcione en los dos sitios.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="acceso" element={<SignInPage />} />
      <Route path="mdm/*" element={<MdmRoute />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
