import { publishedKit, readBrandingRecord, type BrandKit } from '@suite/studio';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { GATEWAY_SESSION_ENABLED } from '../session/gateway-session.ts';
import { fetchSuiteBrand, readCachedBrand, type SuiteBrand } from './suite-brand.ts';
import { browserStudioStore } from './tenant-configuration.ts';

/**
 * La marca PUBLICADA del tenant de la sesión (white labeling, D-054), viva. MDM solo la aplica: se edita una vez para toda la
 * suite, en su Studio (D-063). Detrás del gateway sale del servidor de la suite (D-065) y se vuelve a leer al volver a la
 * pestaña o cuando otra la cambia; con la sesión de prueba, del navegador, como la Shell simulada.
 */
export function useTenantBranding(tenant: { readonly code: string; readonly name: string }): BrandKit {
  const [store] = useState(browserStudioStore);
  const [revision, bump] = useReducer((value: number) => value + 1, 0);
  const [served, setServed] = useState<{ readonly tenant: string; readonly brand: SuiteBrand } | null>(null);
  useEffect(() => {
    let alive = true;
    // El `ETag` se recuerda mientras dure el tenant: las revisiones se cuentan por tenant.
    let last: SuiteBrand | null = null;
    const refresh = async () => {
      if (!GATEWAY_SESSION_ENABLED) {
        bump();
        return;
      }
      const brand = await fetchSuiteBrand(tenant.code, last);
      if (!alive || brand === null) return;
      last = brand;
      setServed({ tenant: tenant.code, brand });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(`studio.v1.${tenant.code}.`)) void refresh();
    };
    const onVisible = () => {
      if (GATEWAY_SESSION_ENABLED && globalThis.document.visibilityState === 'visible') void refresh();
    };
    if (GATEWAY_SESSION_ENABLED) void refresh();
    globalThis.addEventListener('storage', onStorage);
    globalThis.document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      globalThis.removeEventListener('storage', onStorage);
      globalThis.document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tenant.code]);
  const fresh = served?.tenant === tenant.code ? served.brand.record : null;
  return useMemo(
    () => publishedKit(fresh ?? (GATEWAY_SESSION_ENABLED ? readCachedBrand(tenant.code) : readBrandingRecord(store, tenant.code)), tenant.name),
    // `revision` fuerza la relectura del almacén.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, tenant.code, tenant.name, fresh, revision],
  );
}
