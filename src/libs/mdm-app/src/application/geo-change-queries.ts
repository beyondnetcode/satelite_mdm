import { type AddressReviewStatus, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { infiniteQueryOptions, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { SuccessionFilter } from '../domain/succession-form.ts';
import { useMdmGateway } from './gateway-context.ts';
import { geoCatalogQueries } from './geo-catalog-writes.ts';
import { useInPartyApiArea } from './party-api.ts';
import { nextCursorOf } from './port-queries.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Estado de servidor de las sucesiones y las zonas postales (API-MDM-003 0.20.0, D-079). Sus listas paginan solo por cursor y sin total.
 * Las claves cuelgan de `['mdm', rol, 'geo']`, como el resto de Geografía.
 */

const PAGE = 20;
const FIRST_CURSOR: string | null = null;

const geoKeys = {
  successions: (role: MdmRole) => ['mdm', role, 'geo', 'successions'] as const,
  postalZones: (role: MdmRole) => ['mdm', role, 'geo', 'postal-zones'] as const,
};

export interface PostalZoneFilter {
  readonly countryCode: string;
  readonly code: string;
  readonly currentOnly: boolean;
}

export const geoChangeQueries = {
  successions: (gateway: MdmGateway, role: MdmRole, { status, from, to }: SuccessionFilter) => {
    const range = status === 'Proposed' ? { effectiveFrom: null, effectiveTo: null } : { effectiveFrom: from, effectiveTo: to };
    return infiniteQueryOptions({
      queryKey: [...geoKeys.successions(role), 'list', status, range],
      queryFn: ({ pageParam, signal }) => gateway.listSuccessions({ status, type: null, placeId: null, ...range, limit: PAGE, cursor: pageParam }, { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    });
  },
  succession: (gateway: MdmGateway, role: MdmRole, successionId: string) =>
    queryOptions({ queryKey: [...geoKeys.successions(role), 'one', successionId], queryFn: ({ signal }) => gateway.getSuccession(successionId, { signal }), retry: false }),
  affectedAddresses: (gateway: MdmGateway, role: MdmRole, successionId: string, reviewStatus: AddressReviewStatus | null) =>
    infiniteQueryOptions({
      queryKey: [...geoKeys.successions(role), 'addresses', successionId, reviewStatus],
      queryFn: ({ pageParam, signal }) => gateway.listAffectedAddresses(successionId, { reviewStatus, limit: PAGE, cursor: pageParam }, { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  postalZones: (gateway: MdmGateway, role: MdmRole, { countryCode, code, currentOnly }: PostalZoneFilter) =>
    infiniteQueryOptions({
      queryKey: [...geoKeys.postalZones(role), countryCode, code, currentOnly],
      queryFn: ({ pageParam, signal }) =>
        gateway.listPostalZones({ countryCode, code: code === '' ? null : code, placeId: null, currentOnly, limit: PAGE, cursor: pageParam }, { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
};

export interface GeoChangeCache {
  /** Tras proponer, decidir o reintentar: también los lugares, que muestran sus sucesiones y cambian al aplicarse. */
  readonly afterSuccession: () => Promise<void>;
  readonly afterPostalZone: () => Promise<void>;
}

export function useGeoChangeCache(): GeoChangeCache {
  const queryClient = useQueryClient();
  const { role } = useMdmSession();
  return useMemo(() => {
    const refresh = async (keys: ReadonlyArray<readonly unknown[]>): Promise<void> => {
      await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    };
    return {
      afterSuccession: () => refresh([geoKeys.successions(role), ['mdm', role, 'geo', 'place'], ['mdm', role, 'geo', 'places']]),
      afterPostalZone: () => refresh([geoKeys.postalZones(role)]),
    };
  }, [queryClient, role]);
}

/** Fuente de lo que registra la propia organización. */
export const OWN_SOURCE = 'ORG';

/**
 * Códigos de fuente que se ofrecen en un alta. `mdm-api` aún no sirve el catálogo de fuentes (SL-01): ahí salen de los esquemas de código,
 * que dicen la suya, más la propia.
 */
export function useSourceCodes(): readonly string[] {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const inApi = useInPartyApiArea();
  const sources = useQuery({ ...geoCatalogQueries.sources(gateway, role), enabled: !inApi });
  const schemes = useQuery({
    queryKey: ['mdm', role, 'geo', 'code-schemes', 'all'],
    queryFn: ({ signal }) => gateway.listCodeSchemes({ countryCode: null, appliesTo: null, includeInactive: true }, { signal }),
    staleTime: 10 * 60_000,
    enabled: inApi,
  });
  const codes = inApi ? schemes.data?.items.map((scheme) => scheme.defaultSourceCode) : sources.data?.items.map((source) => source.code);
  return [...new Set([OWN_SOURCE, ...(codes ?? [])])].toSorted();
}
