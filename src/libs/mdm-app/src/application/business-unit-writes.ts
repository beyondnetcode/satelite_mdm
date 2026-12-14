import type { BusinessUnit } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { BUSINESS_UNITS_KEY, mdmQueries } from './queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Caché de servidor del catálogo de unidades de negocio (C-27, PROP-MDM-006). Cada unidad es su propio agregado con su
 * versión: tras escribir se invalidan todas las lecturas del catálogo (la pantalla P-MDM-10 y el selector de la pestaña) y las
 * asignaciones de las fichas, que traen el nombre y la actividad de la unidad.
 */
export interface BusinessUnitCache {
  /** Vuelve a leer el catálogo sin caché y devuelve la unidad, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<BusinessUnit | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useBusinessUnitCache(): BusinessUnitCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          const catalog = await queryClient.query({ ...mdmQueries.businessUnitCatalog(gateway), staleTime: 0 });
          return catalog.items.find((unit) => unit.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: BUSINESS_UNITS_KEY });
      },
    }),
    [queryClient, gateway],
  );
}

export type LoadedBusinessUnit = LoadedItem<BusinessUnit>;

/** Versión cargada de una unidad abierta en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedBusinessUnit(unit: BusinessUnit, cache: BusinessUnitCache): LoadedBusinessUnit {
  return useLoadedItem(unit.version, () => cache.reload(unit.code));
}
