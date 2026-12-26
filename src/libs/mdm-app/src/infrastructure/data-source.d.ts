/** Origen de datos de MDM que fija el build del remote (`MDM_DATA_SOURCE`, ver `apps/mdm-remote/vite.config.ts`). */
interface ImportMetaEnv {
  readonly VITE_MDM_DATA_SOURCE?: 'http' | 'mock';
  /** Build de demo con el acceso de prueba (G-669): también incluye los prototipos de MDM. */
  readonly VITE_MDM_MOCK_ACCESS?: 'true' | 'false';
}
