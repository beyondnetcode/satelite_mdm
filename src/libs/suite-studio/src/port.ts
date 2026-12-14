import type { AppConfig, ResolvedAppSettings, StudioConfig } from './studio.ts';

/**
 * Lo que el anfitrión entrega a un sistema para que edite SU configuración en el tenant vigente (D-053). El sistema no sabe
 * dónde se guarda (hoy el navegador, después el servicio de configuración, G-656): solo lee y pide guardar.
 */
export interface AppConfigurationPort {
  /** El tenant vigente: toda la configuración es suya. */
  readonly tenant: { readonly code: string; readonly name: string };
  /** La configuración general del tenant (Studio), de solo lectura aquí; `null` si el tenant aún no la configuró. */
  readonly general: StudioConfig | null;
  /** Lo propio de esta aplicación. */
  readonly app: AppConfig;
  /** Lo que se está usando, ya resuelto (aplicación → general → omisión). */
  readonly resolved: ResolvedAppSettings;
  readonly save: (next: AppConfig) => void;
  /** Vuelve a heredar todo de la general. */
  readonly reset: () => void;
}
