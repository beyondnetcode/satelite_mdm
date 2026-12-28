import type { MdmGateway, MdmRole, SimilarLocationQuery, SiteLocation } from '@mdm/contracts';
import { infiniteQueryOptions, queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { siteLocationQueryOf, type LocationSearch } from '../domain/site-location-search.ts';
import { useMdmGateway } from './gateway-context.ts';
import { nextCursorOf } from './port-queries.ts';
import { useMdmSession } from './session-context.ts';

/** Estado de servidor de «Ubicaciones» (API-MDM-007): la lista por cursor, la ficha, sus usos y los tipos. */

const siteLocationsKey = (role: MdmRole) => ['mdm', role, 'site-locations'] as const;
const FIRST_CURSOR: string | null = null;
const PICKER_LIMIT = 8;

export const siteLocationQueries = {
  list: (gateway: MdmGateway, role: MdmRole, search: LocationSearch) =>
    infiniteQueryOptions({
      queryKey: [...siteLocationsKey(role), 'search', search],
      queryFn: ({ pageParam, signal }) => gateway.listSiteLocations(siteLocationQueryOf(search, pageParam), { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  item: (gateway: MdmGateway, role: MdmRole, locationId: string) =>
    queryOptions({ queryKey: [...siteLocationsKey(role), 'item', locationId], queryFn: ({ signal }) => gateway.getSiteLocation(locationId, { signal }), staleTime: 0, retry: false }),
  uses: (gateway: MdmGateway, role: MdmRole, locationId: string) =>
    queryOptions({ queryKey: [...siteLocationsKey(role), 'uses', locationId], queryFn: ({ signal }) => gateway.listSiteLocationUses(locationId, { signal }), staleTime: 0 }),
  types: (gateway: MdmGateway, role: MdmRole) =>
    queryOptions({ queryKey: [...siteLocationsKey(role), 'types'], queryFn: ({ signal }) => gateway.listSiteLocationTypes({ signal }), staleTime: 10 * 60_000 }),
  similar: (gateway: MdmGateway, role: MdmRole, query: SimilarLocationQuery) =>
    queryOptions({ queryKey: [...siteLocationsKey(role), 'similar', query], queryFn: ({ signal }) => gateway.findSimilarSiteLocations(query, { signal }), retry: false }),
  /** Las del selector: activas; las que no sirven hoy se quitan al pintar. */
  options: (gateway: MdmGateway, role: MdmRole, text: string) =>
    queryOptions({
      queryKey: [...siteLocationsKey(role), 'options', text],
      queryFn: async ({ signal }): Promise<readonly SiteLocation[]> => {
        const page = await gateway.listSiteLocations({ search: text, locationTypeCode: null, countryCode: null, geoPlaceId: null, status: 'Active', identifier: null, limit: PICKER_LIMIT, cursor: null }, { signal });
        return page.items;
      },
      staleTime: 30_000,
    }),
};

export interface SiteLocationCache {
  /** Lectura fresca para «Recargar y revisar»; `null` si no se pudo leer. */
  readonly reload: (locationId: string) => Promise<SiteLocation | null>;
  /** Corregir una ubicación cambia la dirección de quien la usa: también se refrescan los socios. */
  readonly afterWrite: () => Promise<void>;
}

export function useSiteLocationCache(): SiteLocationCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reload: (locationId: string) => queryClient.query(siteLocationQueries.item(gateway, role, locationId)).catch(() => null),
      afterWrite: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: siteLocationsKey(role) }),
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'party'] }),
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'parties'] }),
        ]);
      },
    }),
    [queryClient, gateway, role],
  );
}
