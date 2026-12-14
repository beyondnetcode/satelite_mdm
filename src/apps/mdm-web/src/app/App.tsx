import { SnackbarProvider } from '@suite/ui';
import { BrowserRouter } from 'react-router';
import { SessionProvider } from '../session/SessionContext.tsx';
import { AppRoutes } from './AppRoutes.tsx';

/**
 * MDM como sistema autónomo (D-051): sesión propia, avisos y enrutador. No necesita la Shell de la suite; los
 * proveedores de datos de MDM los monta su propia entrada.
 */
export function App() {
  return (
    <SessionProvider>
      <SnackbarProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </SnackbarProvider>
    </SessionProvider>
  );
}
