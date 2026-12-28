import type { SuiteSession } from '@suite/contracts';
import { createMdmSession } from './mdm-session.ts';
import { findTestUser } from './mdm-test-users.ts';

declare global {
  /** Persona de prueba con la que MDM entra solo, sin pantalla de acceso (`npm run dev:mdm-web:directo`). */
  interface ImportMetaEnv {
    readonly VITE_MDM_DEV_USER?: string;
  }
}

/**
 * Entrada directa para desarrollar: con `VITE_MDM_DEV_USER=<usuario>`, una pestaña sin sesión abre ya con la de esa persona de
 * prueba. Solo en el servidor de desarrollo: en cualquier build la condición es el literal `false`, también en uno de demo con
 * `VITE_MDM_MOCK_ACCESS=true`. Un usuario que no existe se ignora y queda el acceso de siempre.
 */
export function devSession(): SuiteSession | null {
  if (!import.meta.env.DEV) return null;
  const user = findTestUser(import.meta.env.VITE_MDM_DEV_USER ?? '');
  return user === undefined ? null : createMdmSession(user);
}
