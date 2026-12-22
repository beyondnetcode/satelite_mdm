import { publishedKit, readBrandingRecord, type BrandKit } from '@suite/studio';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { browserStudioStore } from './tenant-configuration.ts';

/**
 * La marca PUBLICADA del tenant de la sesión (white labeling, D-054), viva: se vuelve a leer cuando otra pestaña del mismo
 * origen la publica. MDM solo la aplica: se edita una vez para toda la suite, en su Studio (D-063).
 */
export function useTenantBranding(tenant: { readonly code: string; readonly name: string }): BrandKit {
  const [store] = useState(browserStudioStore);
  const [revision, bump] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(`studio.v1.${tenant.code}.`)) bump();
    };
    globalThis.addEventListener('storage', onStorage);
    return () => globalThis.removeEventListener('storage', onStorage);
  }, [tenant.code]);
  // `revision` fuerza la relectura del almacén.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => publishedKit(readBrandingRecord(store, tenant.code), tenant.name), [store, tenant.code, tenant.name, revision]);
}
