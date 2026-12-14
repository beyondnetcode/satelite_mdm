import type { AppConfigurationPort } from '@suite/studio';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { browserStudioStore, configurationPort } from './tenant-configuration.ts';

/**
 * La configuración de MDM del tenant, viva: se vuelve a leer al guardar y cuando otra pestaña del mismo origen (Studio en la
 * Shell, u otra pestaña de MDM) cambia el almacén.
 */
export function useTenantConfiguration(tenant: { readonly code: string; readonly name: string }): AppConfigurationPort {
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
  return useMemo(() => configurationPort(store, tenant, bump), [store, tenant.code, tenant.name, revision]);
}
