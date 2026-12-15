import type { BrandKit, BrandingRecord } from './brand-kit.ts';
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

/** Resultado de guardar la marca: el almacén puede estar lleno (imágenes o fuente demasiado grandes). */
export type BrandingWrite = { readonly ok: true } | { readonly ok: false; readonly reason: 'quota' | 'invalid' };

/**
 * La marca del tenant (white labeling, D-054): lo que ven sus usuarios y el ciclo de vida para cambiarlo. El anfitrión la
 * resuelve con el tenant de la SESIÓN —nunca con uno elegido en pantalla— y la entrega a los sistemas: Studio la administra y
 * cada sistema solo aplica `inUse`.
 */
export interface BrandingPort {
  readonly tenant: { readonly code: string; readonly name: string };
  readonly record: BrandingRecord;
  /** Lo publicado (o la marca por omisión del tenant). */
  readonly published: BrandKit;
  /** El borrador en curso, o lo publicado si no hay. */
  readonly draft: BrandKit;
  readonly hasDraft: boolean;
  /** Si esta pestaña está mostrando el borrador en toda la aplicación (vista previa); los demás usuarios no lo ven. */
  readonly previewing: boolean;
  /** Lo que se está pintando ahora: el borrador durante la vista previa; si no, lo publicado. */
  readonly inUse: BrandKit;
  readonly saveDraft: (kit: BrandKit) => BrandingWrite;
  readonly publish: (kit: BrandKit) => BrandingWrite;
  readonly discardDraft: () => void;
  readonly setPreviewing: (on: boolean) => void;
}
