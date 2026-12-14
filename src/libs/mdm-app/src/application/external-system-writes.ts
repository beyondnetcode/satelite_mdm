import type { ExternalSystem } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { EXTERNAL_SYSTEMS_KEY, mdmQueries } from './queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Caché de servidor del catálogo de sistemas externos (C-09, G-564). Cada sistema es su propio agregado, con una
 * versión que cubre sus instancias y tipos: tras escribir se invalidan las lecturas del catálogo y las referencias
 * externas en caché, porque `reconciled` se calcula al leer contra el catálogo.
 */
export interface ExternalSystemCache {
  /** Vuelve a leer el catálogo sin caché y devuelve el sistema, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<ExternalSystem | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useExternalSystemCache(): ExternalSystemCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          const catalog = await queryClient.query({ ...mdmQueries.externalSystemCatalog(gateway), staleTime: 0 });
          return catalog.items.find((system) => system.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: EXTERNAL_SYSTEMS_KEY }),
          queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes('external-references') }),
        ]);
      },
    }),
    [queryClient, gateway],
  );
}

export type LoadedExternalSystem = LoadedItem<ExternalSystem>;

/** Versión cargada de un sistema abierto en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedExternalSystem(system: ExternalSystem, cache: ExternalSystemCache): LoadedExternalSystem {
  return useLoadedItem(system.version, () => cache.reload(system.code));
}
