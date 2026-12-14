/** Origen de datos de MDM que fija el build del remote (`MDM_DATA_SOURCE`, ver `apps/mdm-remote/vite.config.ts`). */
interface ImportMetaEnv {
  readonly VITE_MDM_DATA_SOURCE?: 'http' | 'mock';
}
