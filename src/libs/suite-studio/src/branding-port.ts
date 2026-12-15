import {
  DEFAULT_BRAND_KIT,
  EMPTY_BRANDING_RECORD,
  draftKit,
  fromLegacyBranding,
  publishedKit,
  validateBrandKit,
  withDraft,
  withPublished,
  withoutDraft,
  type BrandKit,
  type BrandingRecord,
} from './brand-kit.ts';
import type { BrandingPort, BrandingWrite } from './port.ts';
import type { StudioStore } from './store.ts';
import { DEFAULT_BRANDING } from './studio.ts';

export interface BrandingPortOptions {
  readonly store: StudioStore;
  readonly tenant: { readonly code: string; readonly name: string };
  readonly previewing: boolean;
  readonly setPreviewing: (on: boolean) => void;
  /** Avisa al anfitrión de que lo guardado cambió (para volver a leer y repintar). */
  readonly onChange: () => void;
  readonly now?: () => Date;
}

/**
 * La marca guardada del tenant. Si nunca usó el kit de marca pero tenía la marca de la versión anterior en su configuración
 * general (D-053), esa pasa a ser lo publicado: el tenant no pierde su identidad al actualizar.
 */
export function readBrandingRecord(store: StudioStore, tenantCode: string): BrandingRecord {
  const saved = store.readBranding(tenantCode);
  if (saved !== null) return saved;
  const legacy = store.readGeneral(tenantCode)?.branding ?? null;
  if (legacy === null || JSON.stringify(legacy) === JSON.stringify(DEFAULT_BRANDING)) return EMPTY_BRANDING_RECORD;
  return { ...EMPTY_BRANDING_RECORD, published: fromLegacyBranding(legacy) };
}

const isQuota = (error: unknown) => error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');

/** El puerto de marca de un tenant sobre un almacén (D-054). Lo usa cada anfitrión: el de MDM hoy, la Shell después. */
export function createBrandingPort({ store, tenant, previewing, setPreviewing, onChange, now = () => new Date() }: BrandingPortOptions): BrandingPort {
  const record = readBrandingRecord(store, tenant.code);
  const published = publishedKit(record, tenant.name);
  const draft = draftKit(record, tenant.name);
  const write = (kit: BrandKit, next: (current: BrandingRecord) => BrandingRecord): BrandingWrite => {
    if (validateBrandKit(kit).length > 0) return { ok: false, reason: 'invalid' };
    try {
      store.writeBranding(tenant.code, next(readBrandingRecord(store, tenant.code)));
    } catch (error) {
      if (isQuota(error)) return { ok: false, reason: 'quota' };
      throw error;
    }
    onChange();
    return { ok: true };
  };
  return {
    tenant,
    record,
    published,
    draft,
    hasDraft: record.draft !== null,
    previewing,
    inUse: previewing ? draft : published,
    saveDraft: (kit) => write(kit, (current) => withDraft(current, kit, now())),
    publish: (kit) => {
      const result = write(kit, (current) => withPublished(current, kit, now()));
      if (result.ok) setPreviewing(false);
      return result;
    },
    discardDraft: () => {
      store.writeBranding(tenant.code, withoutDraft(readBrandingRecord(store, tenant.code)));
      setPreviewing(false);
      onChange();
    },
    setPreviewing,
  };
}

/** Marca de la plataforma para quien no tiene sesión (o un anfitrión sin almacén). */
export const PLATFORM_BRAND_KIT: BrandKit = DEFAULT_BRAND_KIT;
