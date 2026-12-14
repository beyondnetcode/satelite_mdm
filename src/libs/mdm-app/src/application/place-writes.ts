import type { Place } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { useMdmSession } from './session-context.ts';
import { nullOnFailure, useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Caché de servidor de la ficha de un lugar (PL-04, vista `full`). El lugar es un agregado con su propia versión
 * (API-MDM-003 §2.1): el nombre, los códigos y el estado se escriben con la versión del lugar en `If-Match`, y cada
 * escritura la sube. Tras escribir se vuelve a leer la ficha y se marca como desactualizada la lista de Geografía.
 */
export interface PlaceCache {
  /** Vuelve a leer la ficha sin caché; la versión nueva es la del `ETag` de lo siguiente. */
  readonly reload: () => Promise<Place>;
  readonly afterWrite: () => Promise<void>;
}

export function usePlaceCache(placeId: string): PlaceCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(() => {
    const placeKey = ['mdm', role, 'geo', 'place', placeId] as const;
    return {
      reload: () => queryClient.query({ queryKey: placeKey, queryFn: ({ signal }) => gateway.getPlace(placeId, { signal }), staleTime: 0 }),
      afterWrite: async () => {
        await Promise.all([queryClient.invalidateQueries({ queryKey: placeKey, exact: true }), queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'places'] })]);
      },
    };
  }, [queryClient, gateway, role, placeId]);
}

export type LoadedPlace = LoadedItem<Place>;

/**
 * Versión cargada de un formulario abierto. No sigue a la caché: si la ficha se refresca de fondo mientras se edita,
 * el formulario conserva la versión con la que se abrió y el servidor responde `412`, que se explica y se resuelve a
 * mano (la interfaz no fusiona cambios).
 */
export function useLoadedPlace(initial: number, cache: PlaceCache): LoadedPlace {
  return useLoadedItem(initial, nullOnFailure(() => cache.reload()));
}
