import { parseAppConfig, parseStudioConfig, type AppConfig, type StudioConfig } from './studio.ts';

/**
 * Almacén de Studio POR TENANT (D-053). Mientras no exista el servicio de configuración (G-656) se guarda en un `Storage` del
 * navegador, con una clave por tenant y nivel: `studio.v1.<TENANT>.general` y `studio.v1.<TENANT>.app.<MÓDULO>`. Dos tenants
 * nunca comparten clave.
 */
export interface StudioStore {
  readGeneral(tenantCode: string): StudioConfig | null;
  writeGeneral(tenantCode: string, config: StudioConfig): void;
  readApp(tenantCode: string, moduleCode: string): AppConfig | null;
  writeApp(tenantCode: string, config: AppConfig): void;
  clearApp(tenantCode: string, moduleCode: string): void;
}

const PREFIX = 'studio.v1';

export function generalKey(tenantCode: string): string {
  return `${PREFIX}.${tenantCode}.general`;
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
  };
}
