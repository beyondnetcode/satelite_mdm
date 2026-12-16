import { createSeed } from './seed.ts';
import { MdmMockStore } from './store.ts';

/**
 * UN ALMACÉN POR TENANT (regla del propietario: MDM filtra siempre por el tenant de la sesión). El simulador ya no comparte
 * un almacén global: cada código de tenant tiene el suyo, creado la primera vez que se pide, así que lo que se crea o se
 * modifica en un tenant no aparece en otro.
 *
 * Criterio de la semilla: TODOS los tenants arrancan con la misma semilla de demostración, pero cada uno con SU PROPIA COPIA
 * (`createSeed()` construye registros nuevos en cada llamada y los catálogos se copian al cargarse). Se eligió así porque es lo
 * que menos pruebas rompe —las pantallas y el E2E esperan los datos de demostración en cualquier tenant con el que se entre— y
 * deja el aislamiento claro: los datos iniciales coinciden, pero son copias independientes y divergen con la primera escritura.
 * Los tenants reales, con datos propios, los servirá la API (el BFF pone el tenant a partir del JWT).
 */
export class MdmMockTenantStores {
  readonly #stores = new Map<string, MdmMockStore>();

  /** El almacén del tenant; el código se normaliza (sin espacios, en mayúsculas) para que `doukast` y `DOUKAST` sean el mismo. */
  for(tenantCode: string): MdmMockStore {
    const code = normalizedTenantCode(tenantCode);
    const existing = this.#stores.get(code);
    if (existing !== undefined) return existing;
    const store = new MdmMockStore(createSeed(), { tenantCode: code });
    this.#stores.set(code, store);
    return store;
  }

  /** Los tenants que ya tienen almacén (para pruebas y diagnóstico). */
  tenants(): readonly string[] {
    return [...this.#stores.keys()];
  }
}

export function normalizedTenantCode(tenantCode: string): string {
  const code = tenantCode.trim().toUpperCase();
  if (code === '') throw new Error('El almacén del simulador necesita el código de un tenant');
  return code;
}
