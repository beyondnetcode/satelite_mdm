import type { CodeScheme, Country, MdmGateway, MdmRole, Source } from '@mdm/contracts';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { useMdmSession } from './session-context.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/*
 * Estado de servidor de los catálogos de la geografía (API-MDM-003 §3.9) y del país (CO-03, CO-04). Las claves cuelgan
 * de las que ya usan las hojas de Geografía (`['mdm', rol, 'geo', 'code-schemes', …]` y `['mdm', rol, 'geo', 'sources']`):
 * tras escribir se invalida la raíz y se refrescan también los selectores de esquema y de fuente de los formularios.
 */

export const geoCatalogKeys = {
  codeSchemes: (role: MdmRole) => ['mdm', role, 'geo', 'code-schemes'] as const,
  sources: (role: MdmRole) => ['mdm', role, 'geo', 'sources'] as const,
  country: (role: MdmRole, countryCode: string) => ['mdm', role, 'geo', 'country', countryCode] as const,
};

export const geoCatalogQueries = {
  /** SC-01 completo (activos e inactivos, globales y de país): el catálogo es pequeño y se filtra en la pantalla. */
  codeSchemeCatalog: (gateway: MdmGateway, role: MdmRole) =>
    queryOptions({
      queryKey: [...geoCatalogKeys.codeSchemes(role), 'catalog'],
      queryFn: ({ signal }) => gateway.listCodeSchemes({ countryCode: null, appliesTo: null, includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  codeScheme: (gateway: MdmGateway, role: MdmRole, schemeCode: string) =>
    queryOptions({
      queryKey: [...geoCatalogKeys.codeSchemes(role), 'item', schemeCode],
      queryFn: ({ signal }) => gateway.getCodeScheme(schemeCode, { signal }),
    }),
  /** SL-01: la misma clave que los selectores de fuente de Geografía, así que comparten caché. */
  sources: (gateway: MdmGateway, role: MdmRole) =>
    queryOptions({
      queryKey: geoCatalogKeys.sources(role),
      queryFn: ({ signal }) => gateway.listSources({ signal }),
    }),
  source: (gateway: MdmGateway, role: MdmRole, sourceCode: string) =>
    queryOptions({
      queryKey: [...geoCatalogKeys.sources(role), 'item', sourceCode],
      queryFn: ({ signal }) => gateway.getSource(sourceCode, { signal }),
    }),
};

/** Caché de un catálogo de la geografía: cada elemento es su agregado con su versión (`ETag`). */
export interface GeoCatalogCache<T> {
  /** Lee el elemento sin caché (SC-03, SL-03); `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<T | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useCodeSchemeCache(): GeoCatalogCache<CodeScheme> {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          return await queryClient.query({ ...geoCatalogQueries.codeScheme(gateway, role, code), staleTime: 0 });
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: geoCatalogKeys.codeSchemes(role) });
      },
    }),
    [queryClient, gateway, role],
  );
}

export function useSourceCache(): GeoCatalogCache<Source> {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          return await queryClient.query({ ...geoCatalogQueries.source(gateway, role, code), staleTime: 0 });
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: geoCatalogKeys.sources(role) });
      },
    }),
    [queryClient, gateway, role],
  );
}

/**
 * Caché de la ficha del país (CO-03). El país es un lugar: su versión es la del lugar país, la que viaja en CO-04 y en
 * PL-09/PL-10. Tras escribir se refrescan la ficha, la lista de países (y con ella los nombres de país de MDM) y el lugar.
 */
export function useCountryCache(countryCode: string): GeoCatalogCache<Country> {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reload: async () => {
        try {
          return await queryClient.query({ queryKey: geoCatalogKeys.country(role, countryCode), queryFn: ({ signal }) => gateway.getCountry(countryCode, { signal }), staleTime: 0 });
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: geoCatalogKeys.country(role, countryCode), exact: true }),
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'countries'] }),
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'places'] }),
          // La ficha del lugar país (PL-04) cuelga de su id, que la ficha del país solo conoce tras leerla.
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'place'] }),
        ]);
      },
    }),
    [queryClient, gateway, role, countryCode],
  );
}

export type LoadedVersion<T> = LoadedItem<T>;

/** Versión cargada de un elemento abierto en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedVersion<T extends { readonly version: number }>(item: T, code: string, cache: GeoCatalogCache<T>): LoadedVersion<T> {
  return useLoadedItem(item.version, () => cache.reload(code));
}
