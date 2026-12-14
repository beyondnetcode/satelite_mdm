import type { IdentifierScheme } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { IDENTIFIER_SCHEMES_KEY, mdmQueries } from './queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Caché de servidor del catálogo de esquemas de identificador, «tipos de documento» (C-01, C-14 a C-17, 0.7.0). Cada
 * esquema es su propio agregado, con su versión: tras escribir se invalidan todas las lecturas del catálogo, también
 * las que ofrecen países y documentos en las altas.
 */
export interface IdentifierSchemeCache {
  /** Vuelve a leer el catálogo sin caché y devuelve el esquema, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<IdentifierScheme | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useIdentifierSchemeCache(): IdentifierSchemeCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          const catalog = await queryClient.query({ ...mdmQueries.identifierSchemeCatalog(gateway), staleTime: 0 });
          return catalog.items.find((scheme) => scheme.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: IDENTIFIER_SCHEMES_KEY });
      },
    }),
    [queryClient, gateway],
  );
}

export type LoadedIdentifierScheme = LoadedItem<IdentifierScheme>;

/** Versión cargada de un esquema abierto en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedIdentifierScheme(scheme: IdentifierScheme, cache: IdentifierSchemeCache): LoadedIdentifierScheme {
  return useLoadedItem(scheme.version, () => cache.reload(scheme.code));
}
