import type { PartyRoleType } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { ROLE_TYPES_KEY, mdmQueries } from './queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Caché de servidor del catálogo de tipos de rol (C-02, D-046). Cada tipo es su propio agregado con su versión: tras
 * escribir se invalidan todas las lecturas del catálogo (P-MDM-04, los selectores de «Asignar rol» y el alta, y los
 * nombres de la ficha), no las organizaciones.
 */
export interface RoleTypeCache {
  /** Vuelve a leer el catálogo sin caché y devuelve el tipo, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<PartyRoleType | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useRoleTypeCache(): RoleTypeCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          const catalog = await queryClient.query({ ...mdmQueries.roleTypeCatalog(gateway), staleTime: 0 });
          return catalog.items.find((type) => type.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: () => queryClient.invalidateQueries({ queryKey: ROLE_TYPES_KEY }),
    }),
    [queryClient, gateway],
  );
}

export type LoadedRoleType = LoadedItem<PartyRoleType>;

/** Versión cargada de un tipo de rol abierto en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedRoleType(type: PartyRoleType, cache: RoleTypeCache): LoadedRoleType {
  return useLoadedItem(type.version, () => cache.reload(type.code));
}
