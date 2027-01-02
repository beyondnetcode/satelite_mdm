import { SERVICE_USAGE_ASSIGNMENTS_LIMIT_MAX, type MdmGateway, type MdmRole, type Service, type ServiceQuery, type UsageKind } from '@mdm/contracts';
import { keepPreviousData, queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { attemptWrite, type WriteOutcome } from './party-writes.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Estado de servidor del maestro de servicios (API-MDM-004): lo gestiona TanStack Query, como el resto de MDM
 * (D-024). Las claves cuelgan del rol para no servir la caché de un perfil a otro; la de la ficha agrupa el historial y
 * las referencias, que se refrescan con ella tras cada escritura.
 */

const CATALOG_STALE = 5 * 60_000;

export function servicesKey(role: MdmRole) {
  return ['mdm', role, 'services'] as const;
}

export function serviceKey(role: MdmRole, serviceId: string) {
  return ['mdm', role, 'service', serviceId] as const;
}

/** Tamaño de la página del historial (S-21 admite hasta 200). */
export const HISTORY_PAGE = 20;

/** Corte de S-28. Empresa o unidad bastan; la sede y el uso, si vienen, acotan. */
export interface SliceLookup {
  readonly partyId: string | null;
  readonly businessUnitCode: string | null;
  readonly establishmentId: string | null;
  readonly usageKind: UsageKind | null;
}

export const serviceQueries = {
  list: (gateway: MdmGateway, role: MdmRole, query: ServiceQuery) =>
    queryOptions({
      queryKey: [...servicesKey(role), query],
      queryFn: ({ signal }) => gateway.listServices(query, { signal }),
      placeholderData: keepPreviousData,
    }),
  /** Sugerencias de la barra: pocos, por código o nombre. */
  suggestions: (gateway: MdmGateway, role: MdmRole, text: string) =>
    queryOptions({
      queryKey: [...servicesKey(role), 'suggestions', text],
      queryFn: ({ signal }) =>
        gateway.listServices(
          { search: text, usageKind: null, usableOnly: false, status: null, activationPending: null, categoryCode: null, unitOfMeasureCode: null, isIntegratedLogisticsService: null, includeTaxTreatments: false, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 6 },
          { signal },
        ),
      staleTime: 30_000,
      enabled: text.trim().length >= 2,
    }),
  detail: (gateway: MdmGateway, role: MdmRole, serviceId: string) =>
    queryOptions({
      queryKey: serviceKey(role, serviceId),
      queryFn: ({ signal }) => gateway.getService(serviceId, { signal }),
    }),
  references: (gateway: MdmGateway, role: MdmRole, serviceId: string) =>
    queryOptions({
      queryKey: [...serviceKey(role, serviceId), 'external-references'],
      queryFn: ({ signal }) => gateway.listServiceExternalReferences(serviceId, { signal }),
    }),
  /**
   * S-25 (0.12.0): las asociaciones del uso, también las terminadas. Ficha acotada: se cargan al abrir la pestaña (excepción
   * de fichas, G-167). La clave cuelga de la ficha: una escritura sobre el servicio las refresca.
   */
  assignments: (gateway: MdmGateway, role: MdmRole, serviceId: string, usageKind: UsageKind) =>
    queryOptions({
      queryKey: [...serviceKey(role, serviceId), 'assignments', usageKind],
      queryFn: ({ signal }) => gateway.listServiceUsageAssignments(serviceId, usageKind, { status: null, asOf: null }, { signal }),
    }),
  /** S-28: empresa o unidad bastan. La sede, si viene, deja solo las asociaciones que la listan. */
  assignedSlice: (gateway: MdmGateway, role: MdmRole, slice: SliceLookup) =>
    queryOptions({
      queryKey: ['mdm', role, 'service-usage-assignments', 'slice', slice.partyId, slice.businessUnitCode, slice.establishmentId, slice.usageKind],
      queryFn: ({ signal }) =>
        gateway.searchServiceUsageAssignments(
          { partyId: slice.partyId, businessUnitCode: slice.businessUnitCode, establishmentId: slice.establishmentId, usageKind: slice.usageKind, status: 'current', asOf: null, limit: SERVICE_USAGE_ASSIGNMENTS_LIMIT_MAX, cursor: null },
          { signal },
        ),
    }),
  /**
   * S-28 (0.12.0) de una unidad de una empresa: los dos filtros a la vez (ADR-0283 D2) y la página más grande. Solo se pide al
   * abrir los servicios de esa unidad, nunca al montar la pestaña.
   */
  unitServices: (gateway: MdmGateway, role: MdmRole, partyId: string, businessUnitCode: string) =>
    queryOptions({
      queryKey: ['mdm', role, 'service-usage-assignments', partyId, businessUnitCode],
      queryFn: ({ signal }) =>
        gateway.searchServiceUsageAssignments(
          { partyId, businessUnitCode, establishmentId: null, usageKind: null, status: null, asOf: null, limit: SERVICE_USAGE_ASSIGNMENTS_LIMIT_MAX, cursor: null },
          { signal },
        ),
    }),
  history: (gateway: MdmGateway, role: MdmRole, serviceId: string, cursor: string | null) =>
    queryOptions({
      queryKey: [...serviceKey(role, serviceId), 'history', cursor ?? 'first'],
      queryFn: ({ signal }) => gateway.listServiceHistory(serviceId, { limit: HISTORY_PAGE, cursor }, { signal }),
    }),
  categories: (gateway: MdmGateway, includeInactive: boolean) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'service-categories', includeInactive],
      queryFn: ({ signal }) => gateway.listServiceCategories({ includeInactive }, { signal }),
      staleTime: CATALOG_STALE,
    }),
  units: (gateway: MdmGateway, includeInactive: boolean) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'units-of-measure', includeInactive],
      queryFn: ({ signal }) => gateway.listUnitsOfMeasure({ includeInactive }, { signal }),
      staleTime: CATALOG_STALE,
    }),
  profiles: (gateway: MdmGateway, includeInactive: boolean) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'additional-data-profiles', includeInactive],
      queryFn: ({ signal }) => gateway.listAdditionalDataProfiles({ includeInactive }, { signal }),
      staleTime: CATALOG_STALE,
    }),
  /** De todos los países: cada tratamiento del servicio lleva el suyo. */
  affectations: (gateway: MdmGateway, includeInactive: boolean) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'tax-affectation-types', 'all-countries', includeInactive],
      queryFn: ({ signal }) => gateway.listTaxAffectationTypes({ countryCode: null, includeInactive }, { signal }),
      staleTime: CATALOG_STALE,
    }),
  /** De todos los países: cada tratamiento del servicio lleva el suyo. */
  detractions: (gateway: MdmGateway, includeInactive: boolean) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'detraction-codes', 'all-countries', includeInactive],
      queryFn: ({ signal }) => gateway.listDetractionCodes({ countryCode: null, includeInactive }, { signal }),
      staleTime: CATALOG_STALE,
    }),
};

export interface ServiceCache {
  /** Tras una escritura (o un `412`): vuelve a leer la ficha, su historial y sus referencias, y marca el listado. */
  readonly refresh: () => Promise<void>;
  /**
   * Ejecuta una escritura y clasifica el resultado sin lanzar. Guardada o `412`, refresca la ficha: ante el `412` la
   * interfaz muestra la versión actual y nunca reintenta sola (UI-MDM-003 §3, «Concurrencia»).
   */
  readonly write: <T>(write: () => Promise<T>) => Promise<WriteOutcome<T>>;
  /** Versión de la ficha tal como se leyó por última vez; `null` si no hay ninguna leída. */
  readonly readVersion: () => number | null;
}

export function useServiceCache(serviceId: string): ServiceCache {
  const queryClient = useQueryClient();
  const { role } = useMdmSession();
  return useMemo(() => {
    const refresh = async (): Promise<void> => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: serviceKey(role, serviceId) }), queryClient.invalidateQueries({ queryKey: servicesKey(role) })]);
    };
    return {
      refresh,
      write: async <T,>(write: () => Promise<T>) => {
        const outcome = await attemptWrite(write);
        if (outcome.kind !== 'rejected') await refresh();
        return outcome;
      },
      readVersion: () => queryClient.getQueryData<Service>(serviceKey(role, serviceId))?.version ?? null,
    };
  }, [queryClient, role, serviceId]);
}

/** Atajo para las pantallas: gateway y rol de la sesión. */
export function useServiceGateway(): { readonly gateway: MdmGateway; readonly role: MdmRole } {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return { gateway, role };
}
