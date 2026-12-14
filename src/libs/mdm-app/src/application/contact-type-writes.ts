import type { ContactType } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { CONTACT_TYPES_KEY, mdmQueries } from './queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Caché de servidor del catálogo de tipos de contacto (C-19, API-MDM-002 0.20.0 §3.11). Cada tipo es su propio agregado
 * con su versión: tras escribir se invalidan todas las lecturas del catálogo (la pantalla y los selectores de la pestaña
 * Contactos), no las organizaciones.
 */
export interface ContactTypeCache {
  /** Vuelve a leer el catálogo sin caché y devuelve el tipo, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<ContactType | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useContactTypeCache(): ContactTypeCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          const catalog = await queryClient.query({ ...mdmQueries.contactTypeCatalog(gateway), staleTime: 0 });
          return catalog.items.find((type) => type.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: () => queryClient.invalidateQueries({ queryKey: CONTACT_TYPES_KEY }),
    }),
    [queryClient, gateway],
  );
}

export type LoadedContactType = LoadedItem<ContactType>;

/** Versión cargada de un tipo abierto en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedContactType(type: ContactType, cache: ContactTypeCache): LoadedContactType {
  return useLoadedItem(type.version, () => cache.reload(type.code));
}
