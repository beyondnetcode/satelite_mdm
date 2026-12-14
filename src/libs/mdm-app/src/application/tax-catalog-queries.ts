import type { MdmGateway, TaxCatalogKey } from '@mdm/contracts';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { TaxCatalogKind, TaxCatalogRow } from '../domain/tax-catalog-form.ts';
import { useMdmGateway } from './gateway-context.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Estado de servidor de los catálogos tributarios (API-MDM-004 0.10.0 §3.10). La pantalla lee la lista del país con los
 * desactivados (SC-03 o SC-04) solo al aplicar el filtro, y siempre fresca; comparte raíz de clave con la lectura que
 * hace «Servicios» para nombrar y elegir códigos, así que escribir invalida las dos.
 */

const ROOTS: Readonly<Record<TaxCatalogKind, readonly string[]>> = {
  affectation: ['mdm', 'catalogs', 'tax-affectation-types'],
  detraction: ['mdm', 'catalogs', 'detraction-codes'],
};

export const taxCatalogQueries = {
  /** La lista del país, con los desactivados (el filtro «Incluir inactivos» es de la vista). */
  screen: (gateway: MdmGateway, kind: TaxCatalogKind, countryCode: string) =>
    queryOptions<{ readonly items: readonly TaxCatalogRow[] }>({
      queryKey: [...ROOTS[kind], countryCode, 'screen'],
      queryFn: ({ signal }) =>
        kind === 'affectation'
          ? gateway.listTaxAffectationTypes({ countryCode, includeInactive: true }, { signal })
          : gateway.listDetractionCodes({ countryCode, includeInactive: true }, { signal }),
      staleTime: 0,
    }),
};

export interface TaxCatalogCache {
  /** Lee de nuevo la ficha (SC-17 o SC-22), o `null` si ya no existe o no se pudo leer. */
  readonly reload: (key: TaxCatalogKey) => Promise<TaxCatalogRow | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useTaxCatalogCache(kind: TaxCatalogKind): TaxCatalogCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (key: TaxCatalogKey) => {
        try {
          return kind === 'affectation' ? await gateway.getTaxAffectationType(key) : await gateway.getDetractionCode(key);
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: ROOTS[kind] });
      },
    }),
    [queryClient, gateway, kind],
  );
}

export type LoadedTaxCatalogRow = LoadedItem<TaxCatalogRow>;

/** Versión cargada de una fila abierta en un diálogo: no sigue a la caché (el servidor responde `412`). */
export function useLoadedTaxCatalogRow(row: TaxCatalogRow, cache: TaxCatalogCache): LoadedTaxCatalogRow {
  return useLoadedItem(row.version, () => cache.reload({ countryCode: row.countryCode, code: row.code }));
}
