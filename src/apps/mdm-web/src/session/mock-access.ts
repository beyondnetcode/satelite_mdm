declare global {
  /** Inclusión del acceso de prueba en un build de producción (G-669). */
  interface ImportMetaEnv {
    readonly VITE_MDM_MOCK_ACCESS?: 'true' | 'false';
  }
}

/**
 * ¿Este build incluye el acceso de prueba (personas ficticias, sin clave)? Sí en desarrollo y en las pruebas
 * (`import.meta.env.DEV`); en un build de producción solo si se pide de forma explícita con
 * `VITE_MDM_MOCK_ACCESS=true` (una demo). Por omisión, NO: Vite sustituye ambas expresiones por literales al
 * compilar y el empaquetador descarta la pantalla de acceso y las personas de prueba (MDM-SEC-03, G-669).
 * El acceso real llega con UMS (G-124); hasta entonces un build de producción no deja entrar a nadie.
 */
export const MOCK_ACCESS_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_MDM_MOCK_ACCESS === 'true';
