import type { NetworkSettings } from '@suite/contracts';
import { readNetworkSettings } from '@suite/contracts';
import {
  createStudioStore,
  defaultAppConfig,
  defaultNode,
  resolveAppSettings,
  type AppConfig,
  type AppConfigurationPort,
  type NetworkSimulation,
  type StudioStore,
} from '@suite/studio';
import { MOCK_ACCESS_ENABLED } from '../session/mock-access.ts';

/** Módulo y nodo de fábrica de MDM: el simulador por la base del gateway de MDM. */
export const MDM_MODULE = 'MDM';
export const MDM_FACTORY_NODE = defaultNode(MDM_MODULE, '/api/mdm');

/** Almacén de Studio del navegador; sin `localStorage` (bloqueado), uno en memoria que dura lo que la pestaña. */
export function browserStudioStore(): StudioStore {
  try {
    const storage = globalThis.localStorage;
    storage.getItem('studio.v1.sonda');
    return createStudioStore(storage);
  } catch {
    const data = new Map<string, string>();
    return createStudioStore({
      get length() {
        return data.size;
      },
      clear: () => {
        data.clear();
      },
      getItem: (key) => data.get(key) ?? null,
      key: (index) => [...data.keys()][index] ?? null,
      removeItem: (key) => {
        data.delete(key);
      },
      setItem: (key, value) => {
        data.set(key, value);
      },
    });
  }
}

/**
 * El puerto de configuración de MDM en un tenant (D-053): lee del almacén y avisa con `onChange` al guardar. En producción no
 * hay pantalla para cambiar lo propio de MDM (D-062), así que un ajuste guardado antes en el navegador no se aplica.
 */
export function configurationPort(
  store: StudioStore,
  tenant: { readonly code: string; readonly name: string },
  onChange: () => void,
): AppConfigurationPort {
  const general = store.readGeneral(tenant.code);
  const saved = MOCK_ACCESS_ENABLED ? store.readApp(tenant.code, MDM_MODULE) : null;
  const app: AppConfig = saved ?? defaultAppConfig(MDM_MODULE);
  return {
    tenant,
    general,
    app,
    resolved: resolveAppSettings(app, general, MDM_FACTORY_NODE),
    save: (next) => {
      store.writeApp(tenant.code, next);
      onChange();
    },
    reset: () => {
      store.clearApp(tenant.code, MDM_MODULE);
      onChange();
    },
  };
}

/**
 * Ajustes de red del simulador: los de la dirección (`?simulation=`) si la trae, que mandan para poder probar un estado;
 * si no, los de la configuración del tenant.
 */
export function networkSettingsOf(search: string, simulation: NetworkSimulation): NetworkSettings {
  const fromUrl = readNetworkSettings(search);
  // `simulation` es el parámetro de las simulaciones (`SIMULATION_PARAM`, que un sistema montado aún no puede importar).
  if (new URLSearchParams(search).has('simulation')) return fromUrl;
  return { ...fromUrl, latencyMs: simulation.latencyMs, mode: simulation.profile === 'offline' ? 'error' : 'normal' };
}
