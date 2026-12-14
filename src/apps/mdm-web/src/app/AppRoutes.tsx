import { readNetworkSettings } from '@suite/contracts';
import { useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useSession } from '../session/SessionContext.tsx';
import { MdmHost } from './MdmHost.tsx';
import { SignInPage } from './SignInPage.tsx';

/** Guarda de sesión: sin sesión, al acceso, recordando la dirección pedida para volver a ella. */
function MdmRoute() {
  const { session } = useSession();
  const location = useLocation();
  const [settings] = useState(() => readNetworkSettings(location.search));
  if (session === null) return <Navigate to="/acceso" replace state={{ from: `${location.pathname}${location.search}` }} />;
  return <MdmHost session={session} settings={settings} />;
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
      <Route path="*" element={<Navigate to="/mdm/organizaciones" replace />} />
    </Routes>
  );
}
