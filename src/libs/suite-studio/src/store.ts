import { parseBrandingRecord, type BrandingRecord } from './brand-kit.ts';
import { parseAppConfig, parseStudioConfig, type AppConfig, type StudioConfig } from './studio.ts';

/**
 * Almacén de Studio POR TENANT (D-053). Mientras no exista el servicio de configuración (G-656) se guarda en un `Storage` del
 * navegador, con una clave por tenant y nivel: `studio.v1.<TENANT>.general`, `studio.v1.<TENANT>.app.<MÓDULO>` y la marca
 * (borrador y publicado, D-054) en `studio.v1.<TENANT>.branding`. Dos tenants nunca comparten clave.
 */
export interface StudioStore {
  readGeneral(tenantCode: string): StudioConfig | null;
  writeGeneral(tenantCode: string, config: StudioConfig): void;
  readApp(tenantCode: string, moduleCode: string): AppConfig | null;
  writeApp(tenantCode: string, config: AppConfig): void;
  clearApp(tenantCode: string, moduleCode: string): void;
  readBranding(tenantCode: string): BrandingRecord | null;
  /** Puede lanzar si el almacén está lleno (`QuotaExceededError`): quien llama decide qué decir. */
  writeBranding(tenantCode: string, record: BrandingRecord): void;
}

const PREFIX = 'studio.v1';

export function generalKey(tenantCode: string): string {
  return `${PREFIX}.${tenantCode}.general`;
}

export function brandingKey(tenantCode: string): string {
  return `${PREFIX}.${tenantCode}.branding`;
}

export function appKey(tenantCode: string, moduleCode: string): string {
  return `${PREFIX}.${tenantCode}.app.${moduleCode}`;
}

function readJson(storage: Storage, key: string): unknown {
  const raw = storage.getItem(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function createStudioStore(storage: Storage): StudioStore {
  return {
    readGeneral: (tenant) => parseStudioConfig(readJson(storage, generalKey(tenant))),
    writeGeneral: (tenant, config) => {
      storage.setItem(generalKey(tenant), JSON.stringify(config));
    },
    readApp: (tenant, module) => parseAppConfig(readJson(storage, appKey(tenant, module)), module),
    writeApp: (tenant, config) => {
      storage.setItem(appKey(tenant, config.moduleCode), JSON.stringify(config));
    },
    clearApp: (tenant, module) => {
      storage.removeItem(appKey(tenant, module));
    },
    readBranding: (tenant) => parseBrandingRecord(readJson(storage, brandingKey(tenant))),
    writeBranding: (tenant, record) => {
      storage.setItem(brandingKey(tenant), JSON.stringify(record));
    },
  };
}
