import { type MdmGateway, type MdmRole, type PartyQuery, type ServicePage, type ServiceQuery, type ServiceStatus, type ServiceSummary, type ServiceUsageAssignmentSearchItem } from '@mdm/contracts';
import type { ListSearchMatches, SearchSuggestion } from '@suite/ui';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { serviceQueries, useServiceGateway } from '../../../application/service-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import {
  EMPTY_SERVICE_SEARCH,
  buildServiceSheet,
  hasServiceFilters,
  hasSliceFilters,
  isSliceReady,
  parseServiceSearch,
  toServiceQuery,
  toServiceSearchParams,
  type ServiceSearch,
} from '../../../domain/service-search.ts';
import { SERVICES_TEXTS as T } from './texts.ts';
import { useServiceCatalogs } from './use-service-catalogs.ts';

/*
 * Estado y datos de P-SRV-01 «Servicios»: la búsqueda vive en la dirección y de ella salen las consultas de la lista, del corte
 * por empresa, de la sábana, de la unidad de medida y de las sugerencias. Sin presentación (G-1340, G-1867).
 */

/** Resultados como unión discriminada: la pantalla pinta exactamente uno. */
export type ResultsView =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly error: unknown }
  | { readonly kind: 'empty'; readonly page: ServicePage }
  | { readonly kind: 'results'; readonly page: ServicePage };

function resultsView(data: ServicePage | undefined, error: unknown, isError: boolean): ResultsView {
  // Ante un fallo nunca se muestra la página anterior como si fuera la actual.
  if (isError) return { kind: 'error', error };
  if (data === undefined) return { kind: 'loading' };
  return data.totalCount === 0 ? { kind: 'empty', page: data } : { kind: 'results', page: data };
}

/** Sin empresa, unidad, sede ni sábana: quien no ve organizaciones en `mdm-api` no puede elegir la empresa (G-845). */
const NO_SLICE: Partial<ServiceSearch> = { partyId: null, businessUnitCode: null, establishmentId: null, sheet: false };
/** Sin sede: S-28 no acota por ella en `mdm-api`, que no la guarda en la asociación (D-120). */
const NO_SITE: Partial<ServiceSearch> = { establishmentId: null };

interface SliceScope {
  readonly slices: boolean;
  readonly withSites: boolean;
}

function withoutUnserved({ slices, withSites }: SliceScope): Partial<ServiceSearch> {
  if (!slices) return NO_SLICE;
  return withSites ? {} : NO_SITE;
}

/** La búsqueda vive en la dirección: «Atrás» y el enlace compartido llevan a la misma lista. */
function useServiceSearch({ slices, withSites }: SliceScope) {
  const [params, setParams] = useSearchParams();
  const search = useMemo(() => ({ ...parseServiceSearch(params), ...withoutUnserved({ slices, withSites }) }), [params, slices, withSites]);
  const update = useCallback((change: Partial<ServiceSearch>) => setParams(toServiceSearchParams({ ...search, page: 1, ...change })), [search, setParams]);
  const clear = useCallback(() => setParams(toServiceSearchParams({ ...EMPTY_SERVICE_SEARCH, pageSize: search.pageSize })), [search.pageSize, setParams]);
  return { search, update, clear };
}

/** Estados que S-01 acepta como filtro mínimo, sin los descartados. Descartado entra solo si el chip lo pide. */
const SHEET_STATUSES = ['Draft', 'Active', 'Blocked', 'Discontinued'] as const satisfies readonly ServiceStatus[];

/** Una página de 100 por estado: S-01 no lista el catálogo sin un filtro, y 100 es su máximo. */
function sheetListQuery(search: ServiceSearch, status: ServiceStatus, canApprove: boolean) {
  return { ...toServiceQuery({ ...search, status, page: 1 }, canApprove), pageSize: 100 };
}

/** Coincidencias de la barra: los servicios que coinciden con lo escrito (abrir su ficha). */
function serviceMatches(matches: readonly ServiceSummary[] | undefined, open: (id: string) => void): readonly SearchSuggestion[] | undefined {
  return matches?.map((service): SearchSuggestion => ({ id: service.id, label: service.code, supportText: service.name, icon: 'description', barText: service.code, onSelect: () => open(service.id) }));
}

function catalogEnabled(idle: boolean, search: ServiceSearch, sheetOn: boolean): boolean {
  return !idle && !hasSliceFilters(search) && !sheetOn;
}

function catalogView(idle: boolean, search: ServiceSearch, sheetOn: boolean, result: { readonly data: ServicePage | undefined; readonly error: unknown; readonly isError: boolean }): ResultsView {
  if (idle || hasSliceFilters(search) || sheetOn) return { kind: 'idle' };
  return resultsView(result.data, result.error, result.isError);
}

function measureQuery(unitOfMeasureCode: string | null): ServiceQuery {
  return {
    search: null,
    usageKind: null,
    usableOnly: false,
    status: null,
    activationPending: null,
    categoryCode: null,
    unitOfMeasureCode,
    isIntegratedLogisticsService: null,
    includeTaxTreatments: false,
    sortBy: 'code',
    sortOrder: 'asc',
    page: 1,
    pageSize: 100,
  };
}

export function suggestionMatches(text: string, typed: string, suggestions: { readonly items: readonly ServiceSummary[] | undefined; readonly fetching: boolean; readonly failed: boolean }, open: (id: string) => void): ListSearchMatches {
  return { items: text === typed ? serviceMatches(suggestions.items, open) : undefined, loading: suggestions.fetching, failed: suggestions.failed };
}

interface CompanyPage {
  readonly items: ReadonlyArray<{ readonly id: string; readonly legalName: string }>;
  readonly totalCount: number;
}

function listOverflow(query: { readonly data?: { readonly totalCount: number; readonly items: readonly unknown[] } | undefined }): boolean {
  return query.data !== undefined && query.data.totalCount > query.data.items.length;
}

function assignmentHasMore(query: { readonly data?: { readonly hasMore?: boolean } | undefined }): boolean {
  return query.data?.hasMore === true;
}

function sheetIsPending(sheetOn: boolean, pending: { readonly lists: boolean; readonly companies: boolean; readonly assignments: boolean; readonly units: boolean }): boolean {
  if (!sheetOn) return false;
  return pending.lists || pending.companies || pending.assignments || pending.units;
}

function sheetIsTruncated(lists: ReadonlyArray<{ readonly data?: { readonly totalCount: number; readonly items: readonly unknown[] } | undefined }>, assignments: ReadonlyArray<{ readonly data?: { readonly hasMore?: boolean } | undefined }>, companies: CompanyPage | undefined): boolean {
  if (lists.some(listOverflow)) return true;
  if (assignments.some(assignmentHasMore)) return true;
  return companies !== undefined && companies.totalCount > companies.items.length;
}

/** Los estados que pide la sábana: el elegido, o todos menos los descartados. */
function sheetStatusesOf(search: ServiceSearch): readonly ServiceStatus[] {
  return search.status === null ? SHEET_STATUSES : [search.status];
}

function anyFetching(queries: ReadonlyArray<{ readonly isFetching: boolean }>): boolean {
  return queries.some((query) => query.isFetching);
}

function useSheetQueries(request: { readonly gateway: MdmGateway; readonly role: MdmRole; readonly search: ServiceSearch; readonly canApprove: boolean; readonly sheetOn: boolean; readonly companies: CompanyPage | undefined; readonly companiesPending: boolean }) {
  const { gateway, role, search, canApprove, sheetOn, companies, companiesPending } = request;
  const sheetLists = useQueries({ queries: sheetOn ? sheetStatusesOf(search).map((status) => serviceQueries.list(gateway, role, sheetListQuery(search, status, canApprove))) : [] });
  const companyItems = companies?.items ?? [];
  const sheetAssignments = useQueries({
    queries: sheetOn ? companyItems.map((party) => serviceQueries.assignedSlice(gateway, role, { partyId: party.id, businessUnitCode: null, establishmentId: null, usageKind: null })) : [],
  });
  const unitCatalog = useQuery({ ...mdmQueries.businessUnits(gateway), enabled: sheetOn });
  const listsPending = sheetLists.some((query) => query.isPending || query.isPlaceholderData);
  const assignmentsPending = companyItems.length > 0 && sheetAssignments.some((query) => query.isPending);
  const failure = [...sheetLists, ...sheetAssignments].find((query) => query.isError);
  const fetching = anyFetching([...sheetLists, ...sheetAssignments]) || (sheetOn && unitCatalog.isFetching);
  return {
    pending: sheetIsPending(sheetOn, { lists: listsPending, companies: companiesPending, assignments: assignmentsPending, units: unitCatalog.isPending }),
    failure,
    rows: buildServiceSheet(sheetLists.flatMap((query) => query.data?.items ?? []), sheetAssignments.flatMap((query) => query.data?.items ?? []), search),
    truncated: sheetIsTruncated(sheetLists, sheetAssignments, companies),
    partyNames: new Map(companyItems.map((party) => [party.id, party.legalName])),
    unitNames: new Map((unitCatalog.data?.items ?? []).map((unit) => [unit.code, unit.name])),
    fetching,
  };
}

const INTERNAL_COMPANIES: PartyQuery = {
  search: null,
  roleTypeCode: 'INTERNAL_COMPANY',
  roleTypeCodes: [],
  asOf: null,
  status: null,
  type: 'ORGANIZATION',
  identifier: null,
  sortBy: 'legalName',
  sortOrder: 'asc',
  page: 1,
  pageSize: 20,
};

export function sliceEmptyTitle(search: ServiceSearch): string {
  if (search.unitOfMeasureCode !== null && search.establishmentId === null && search.businessUnitCode === null) return T.sliceEmptyMeasure;
  if (search.establishmentId !== null) return T.sliceEmptySite;
  if (search.businessUnitCode !== null) return T.sliceEmptyUnit;
  return T.sliceEmptyCompany;
}

function sliceItemVisible(item: ServiceUsageAssignmentSearchItem, measuredIds: ReadonlySet<string> | null, term: string): boolean {
  if (measuredIds !== null && !measuredIds.has(item.serviceId)) return false;
  return term === '' || item.serviceCode.toLocaleLowerCase('es').includes(term);
}

function screenFlags(search: ServiceSearch): { readonly sheetOn: boolean; readonly sliceReady: boolean; readonly idle: boolean } {
  const sheetOn = search.sheet;
  return { sheetOn, sliceReady: isSliceReady(search) && !sheetOn, idle: !hasServiceFilters(search) };
}

function measureEnabled(sliceReady: boolean, unitOfMeasureCode: string | null): boolean {
  return sliceReady && unitOfMeasureCode !== null;
}

function measuredServiceIds(unitOfMeasureCode: string | null, items: ReadonlyArray<{ readonly id: string }> | undefined): ReadonlySet<string> | null {
  if (unitOfMeasureCode === null) return null;
  return new Set((items ?? []).map((service) => service.id));
}

function visibleSliceItems(items: readonly ServiceUsageAssignmentSearchItem[] | undefined, measuredItems: ReadonlyArray<{ readonly id: string }> | undefined, search: ServiceSearch): readonly ServiceUsageAssignmentSearchItem[] {
  const term = search.text.trim().toLocaleLowerCase('es');
  const measuredIds = measuredServiceIds(search.unitOfMeasureCode, measuredItems);
  return (items ?? []).filter((item) => sliceItemVisible(item, measuredIds, term));
}

function screenFetching(flags: { readonly results: boolean; readonly slice: boolean; readonly measured: boolean; readonly sheet: boolean }): boolean {
  return flags.results || flags.slice || flags.measured || flags.sheet;
}

function usePartyPlaces({ gateway, role, partyId, withSites }: { readonly gateway: MdmGateway; readonly role: MdmRole; readonly partyId: string | null; readonly withSites: boolean }) {
  const units = useQuery({ ...mdmQueries.partyBusinessUnits(gateway, role, partyId ?? '', 'all'), enabled: partyId !== null });
  const sites = useQuery({ ...mdmQueries.establishments(gateway, role, partyId ?? '', null), enabled: withSites && partyId !== null });
  return { units: units.data, sites: sites.data };
}

export function useServiceScreen() {
  const { gateway, role } = useServiceGateway();
  const session = useMdmSession();
  const navigate = useNavigate();
  const inApi = useInPartyApiArea();
  const slices = !inApi || session.can('party.read');
  const withSites = !inApi;
  const { search, update, clear } = useServiceSearch({ slices, withSites });
  const catalogs = useServiceCatalogs();
  const [typed, setTyped] = useState('');
  const canApprove = session.can('service.approve');
  const flags = screenFlags(search);
  const companies = useQuery({ ...mdmQueries.parties(gateway, role, INTERNAL_COMPANIES), enabled: slices });
  const places = usePartyPlaces({ gateway, role, partyId: search.partyId, withSites });
  const results = useQuery({ ...serviceQueries.list(gateway, role, toServiceQuery(search, canApprove)), enabled: catalogEnabled(flags.idle, search, flags.sheetOn) });
  const slice = useQuery({
    ...serviceQueries.assignedSlice(gateway, role, { partyId: search.partyId, businessUnitCode: search.businessUnitCode, establishmentId: search.establishmentId, usageKind: search.usageKind }),
    enabled: flags.sliceReady,
  });
  const sheet = useSheetQueries({ gateway, role, search, canApprove, sheetOn: flags.sheetOn, companies: companies.data, companiesPending: companies.isPending });
  const measured = useQuery({ ...serviceQueries.list(gateway, role, measureQuery(search.unitOfMeasureCode)), enabled: measureEnabled(flags.sliceReady, search.unitOfMeasureCode) });
  const suggestions = useQuery(serviceQueries.suggestions(gateway, role, typed));
  const sliceItems = visibleSliceItems(slice.data?.items, measured.data?.items, search);
  return {
    session,
    navigate,
    search,
    update,
    clear,
    catalogs,
    typed,
    setTyped,
    canApprove,
    slices,
    withSites,
    flags,
    companies: companies.data?.items,
    places,
    results,
    slice,
    sheet,
    measured,
    suggestions,
    sliceItems,
    view: catalogView(flags.idle, search, flags.sheetOn, results),
    fetching: screenFetching({ results: results.isFetching, slice: slice.isFetching, measured: measured.isFetching, sheet: sheet.fetching }),
    measurePending: measureEnabled(flags.sliceReady, search.unitOfMeasureCode) && measured.isPending,
  };
}
