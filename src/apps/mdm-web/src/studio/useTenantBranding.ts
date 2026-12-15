import { createBrandingPort, type BrandingPort } from '@suite/studio';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { browserStudioStore } from './tenant-configuration.ts';

/**
 * La marca del tenant de la SESIÓN (white labeling, D-054), viva: se vuelve a leer al guardar o publicar y cuando otra
 * pestaña del mismo origen lo hace. La vista previa del borrador es solo de esta pestaña (estado de React, no se guarda).
 */
export function useTenantBranding(tenant: { readonly code: string; readonly name: string }): BrandingPort {
  const [store] = useState(browserStudioStore);
  const [revision, bump] = useReducer((value: number) => value + 1, 0);
  const [previewing, setPreviewing] = useState(false);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(`studio.v1.${tenant.code}.`)) bump();
    };
    globalThis.addEventListener('storage', onStorage);
    return () => globalThis.removeEventListener('storage', onStorage);
  }, [tenant.code]);
  // `revision` fuerza la relectura del almacén.
  return useMemo(
    () => createBrandingPort({ store, tenant: { code: tenant.code, name: tenant.name }, previewing, setPreviewing, onChange: bump }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, tenant.code, tenant.name, previewing, revision],
  );
}
