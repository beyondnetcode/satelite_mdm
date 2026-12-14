import { PORT_INSTITUTION_ROLE, type MdmGateway, type MdmRole, type PartySummary, type PortInstitutionDetail, type TradeLocationSummary } from '@mdm/contracts';
import { infiniteQueryOptions, queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { EMPTY_PORT_SEARCH } from '../domain/port-search.ts';
import { portInstitutionQueryOf, type PortInstitutionSearch } from '../domain/port-institution-search.ts';
import { useMdmGateway } from './gateway-context.ts';
import { FIRST_PORT_PAGE, nextCursorOf, searchPortsPage } from './port-queries.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Estado de servidor de «Puertos e instituciones» (PROP-MDM-008 §6): la consulta PI-01 por cursor, la ficha PI-03 (para
 * recargar la versión ante un `412`) y los dos combobox, el de puertos sobre TL-01 con función portuaria y el de
 * instituciones sobre P-01 con `roleTypeCode=PORT_INSTITUTION`. Las claves cuelgan de `['mdm', rol, 'logistics']`.
 */

export const portInstitutionKeys = {
  all: (role: MdmRole) => ['mdm', role, 'logistics', 'port-institutions'] as const,
  search: (role: MdmRole, search: PortInstitutionSearch) => [...portInstitutionKeys.all(role), 'search', search] as const,
  detail: (role: MdmRole, code: string) => [...portInstitutionKeys.all(role), 'detail', code] as const,
};

/** Opciones que trae cada combobox: pocas, las más parecidas. */
const PICKER_LIMIT = 8;
const FIRST_CURSOR: string | null = null;

/** Los puertos con función portuaria que coinciden con lo escrito (UN/LOCODE o nombre); sin lugares propios. */
async function searchSeaports(gateway: MdmGateway, text: string, includeInactive: boolean, signal: AbortSignal): Promise<readonly TradeLocationSummary[]> {
  const page = await searchPortsPage(gateway, { ...EMPTY_PORT_SEARCH, text, function: 'SEAPORT', usableOnly: false, includeInactive }, FIRST_PORT_PAGE, signal);
  return page.rows.filter((row) => row.tradeLocation.unLocode !== null && (includeInactive || row.status === 'Active')).slice(0, PICKER_LIMIT);
}

export const portInstitutionQueries = {
  /** PI-01 con la búsqueda aplicada: la pantalla solo la habilita con un filtro (ADR-0283). */
  search: (gateway: MdmGateway, role: MdmRole, search: PortInstitutionSearch) =>
    infiniteQueryOptions({
      queryKey: portInstitutionKeys.search(role, search),
      queryFn: ({ pageParam, signal }) => gateway.listPortInstitutions(portInstitutionQueryOf(search, pageParam), { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  /** PI-03: siempre fresca (sin `304`); la versión que se lee es la del `If-Match` siguiente. */
  detail: (gateway: MdmGateway, role: MdmRole, code: string) =>
    queryOptions({ queryKey: portInstitutionKeys.detail(role, code), queryFn: ({ signal }) => gateway.getPortInstitution(code, { signal }), staleTime: 0, retry: false }),
  /** Puertos del combobox (TL-01, `function=SEAPORT`). En el alta solo los activos; en el filtro, también los inactivos. */
  seaports: (gateway: MdmGateway, role: MdmRole, text: string, includeInactive: boolean) =>
    queryOptions({
      queryKey: ['mdm', role, 'geo', 'ports', 'seaport-options', text, includeInactive],
      queryFn: ({ signal }) => searchSeaports(gateway, text, includeInactive, signal),
      staleTime: 30_000,
    }),
  /** Instituciones del combobox (P-01): organizaciones activas con el rol `PORT_INSTITUTION` vigente hoy. */
  institutions: (gateway: MdmGateway, role: MdmRole, text: string) =>
    queryOptions({
      queryKey: ['mdm', role, 'party-search', 'port-institutions', text],
      queryFn: async ({ signal }): Promise<readonly PartySummary[]> => {
        const page = await gateway.listParties(
          { search: text, roleTypeCode: null, roleTypeCodes: [PORT_INSTITUTION_ROLE], asOf: null, status: 'Active', type: 'ORGANIZATION', identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: PICKER_LIMIT },
          { signal },
        );
        return page.items;
      },
      staleTime: 30_000,
    }),
};

/** Caché de una asociación abierta en un formulario: lectura fresca de la ficha y refresco de las listas tras escribir. */
export interface PortInstitutionCache {
  /** PI-03 sin caché, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<PortInstitutionDetail | null>;
  readonly afterWrite: () => Promise<void>;
}

export function usePortInstitutionCache(): PortInstitutionCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          return await queryClient.query(portInstitutionQueries.detail(gateway, role, code));
        } catch {
          // Sin ficha (borrada o sin red): quien recarga conserva el aviso de conflicto y la persona decide (no se pisa nada).
          return null;
        }
      },
      afterWrite: () => queryClient.invalidateQueries({ queryKey: portInstitutionKeys.all(role) }),
    }),
    [queryClient, gateway, role],
  );
}
