import { GEO_SCHEMES, type MdmGateway, type MdmRole, type Place, type TradeLocationPage, type TradeLocationQuery, type TradeLocationSummary } from '@mdm/contracts';
import { infiniteQueryOptions, queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { diffQueryOf, type DiffFilter } from '../domain/import-review.ts';
import { codeQueryOf, mergePortRows, nameQueryOf, type PortSearch } from '../domain/port-search.ts';
import { useMdmGateway } from './gateway-context.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Estado de servidor de Puertos (P-CEX-05 a P-CEX-08): TL-01, la ficha (PL-02 por UN/LOCODE y PL-04 `full`) y las
 * importaciones IM-01 a IM-04. TL-01, IM-01 e IM-04 paginan solo por cursor y sin total (API-MDM-003 0.6.2): las listas
 * crecen con «Cargar más». Las claves cuelgan de `['mdm', rol, 'geo']`, como Geografía.
 */

export const portKeys = {
  search: (role: MdmRole) => ['mdm', role, 'geo', 'ports'] as const,
  port: (role: MdmRole, unLocode: string) => ['mdm', role, 'geo', 'port', unLocode] as const,
  imports: (role: MdmRole) => ['mdm', role, 'geo', 'imports'] as const,
  importBatch: (role: MdmRole, importId: string) => ['mdm', role, 'geo', 'imports', importId] as const,
};

/** Paso de una consulta por cursor: el cursor siguiente, o `null` si ya no tiene más páginas. */
export type CursorStep = { readonly cursor: string | null } | null;

/** Página de la búsqueda: las dos consultas de TL-01 avanzan cada una con su cursor. */
export interface PortPageParam {
  readonly code: CursorStep;
  readonly name: CursorStep;
}

export interface PortSearchPage {
  readonly rows: readonly TradeLocationSummary[];
  readonly next: PortPageParam | null;
}

export const FIRST_PORT_PAGE: PortPageParam = { code: { cursor: null }, name: { cursor: null } };

/** Cursor de la página siguiente de una lista, o `undefined` si no hay más (lo que espera `getNextPageParam`). */
export function nextCursorOf(page: { readonly hasMore: boolean; readonly nextCursor: string | null }): string | undefined {
  return page.hasMore && page.nextCursor !== null ? page.nextCursor : undefined;
}

function stepAfter(page: { readonly hasMore: boolean; readonly nextCursor: string | null } | null): CursorStep {
  const cursor = page === null ? undefined : nextCursorOf(page);
  return cursor === undefined ? null : { cursor };
}

/**
 * Una página de la búsqueda: por nombre (o solo por país, sin texto) y, si el texto puede ser un UN/LOCODE, también por
 * código. Si una de las dos ya no tiene más páginas, solo avanza la otra.
 */
export async function searchPortsPage(gateway: MdmGateway, search: PortSearch, param: PortPageParam, signal?: AbortSignal): Promise<PortSearchPage> {
  const options = signal === undefined ? {} : { signal };
  const run = (query: TradeLocationQuery | null): Promise<TradeLocationPage | null> => (query === null ? Promise.resolve(null) : gateway.searchTradeLocations(query, options));
  const [byCode, byName] = await Promise.all([run(param.code === null ? null : codeQueryOf(search, param.code.cursor)), run(param.name === null ? null : nameQueryOf(search, param.name.cursor))]);
  return { rows: mergePortRows(byCode?.items ?? [], byName?.items ?? [], search), next: nextParam(stepAfter(byCode), stepAfter(byName)) };
}

function nextParam(code: CursorStep, name: CursorStep): PortPageParam | null {
  return code === null && name === null ? null : { code, name };
}

/** Une las páginas cargadas sin repetir un puerto que llegó por las dos consultas. */
export function portRowsOf(pages: readonly PortSearchPage[], search: PortSearch): readonly TradeLocationSummary[] {
  return mergePortRows([], pages.flatMap((page) => page.rows), search);
}

/** La ficha de un puerto por su UN/LOCODE: PL-02 lo resuelve aunque esté inactivo y PL-04 trae la vista `full`. */
export async function getPortByCode(gateway: MdmGateway, unLocode: string, signal?: AbortSignal): Promise<Place> {
  const options = signal === undefined ? {} : { signal };
  const resolution = await gateway.resolvePlace({ scheme: GEO_SCHEMES.unLocode, value: unLocode, asOf: null }, options);
  return gateway.getPlace(resolution.place.id, options);
}

/** Lotes «Listo para revisar» que cuenta la insignia; si hay más, se dice «50 o más». */
export const PENDING_LIMIT = 50;
const IMPORTS_PER_PAGE = 20;
const COUNT_LIMIT = 200;
/** Tope de páginas al contar: IM-05 decide hasta 500 por envío y un lote real no excluye miles. */
const COUNT_MAX_PAGES = 25;

/** Recorre IM-04 con `decision=Exclude` por cursor y cuenta: el contrato no publica el total. */
export async function countExcluded(gateway: MdmGateway, importId: string, signal?: AbortSignal): Promise<number> {
  const options = signal === undefined ? {} : { signal };
  let total = 0;
  let cursor: string | null = null;
  for (let page = 0; page < COUNT_MAX_PAGES; page += 1) {
    const result = await gateway.listImportDiffs(importId, { kind: null, requiresDecision: null, decision: 'Exclude', applyStatus: null, limit: COUNT_LIMIT, cursor }, options);
    total += result.items.length;
    const next = nextCursorOf(result);
    if (next === undefined) break;
    cursor = next;
  }
  return total;
}

const FIRST_CURSOR: string | null = null;

export const portQueries = {
  port: (gateway: MdmGateway, role: MdmRole, unLocode: string) =>
    queryOptions({ queryKey: portKeys.port(role, unLocode), queryFn: ({ signal }) => getPortByCode(gateway, unLocode, signal), retry: false }),
  /** Lotes «Listo para revisar» de UNECE: la insignia de «Importaciones» del responsable. */
  pendingImports: (gateway: MdmGateway, role: MdmRole) =>
    queryOptions({
      queryKey: [...portKeys.imports(role), 'pending'],
      queryFn: ({ signal }) => gateway.listImports({ status: 'ReadyForReview', sourceCode: 'UNECE', limit: PENDING_LIMIT, cursor: null }, { signal }),
      staleTime: 30_000,
    }),
  /** IM-01 exige `sourceCode` o `status` (0.6.2): la pantalla pide los de UNECE, del más reciente al más antiguo. */
  imports: (gateway: MdmGateway, role: MdmRole) =>
    infiniteQueryOptions({
      queryKey: [...portKeys.imports(role), 'list'],
      queryFn: ({ pageParam, signal }) => gateway.listImports({ status: null, sourceCode: 'UNECE', limit: IMPORTS_PER_PAGE, cursor: pageParam }, { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  importBatch: (gateway: MdmGateway, role: MdmRole, importId: string) =>
    queryOptions({ queryKey: portKeys.importBatch(role, importId), queryFn: ({ signal }) => gateway.getImport(importId, { signal }), retry: false }),
  importDiffs: (gateway: MdmGateway, role: MdmRole, importId: string, filter: DiffFilter) =>
    infiniteQueryOptions({
      queryKey: [...portKeys.importBatch(role, importId), 'diffs', filter],
      queryFn: ({ pageParam, signal }) => gateway.listImportDiffs(importId, diffQueryOf(filter, pageParam), { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  /** Cuántas diferencias se decidieron «Excluir»: lo que dice la confirmación de aprobar (D-CEX-13). */
  excludedDiffs: (gateway: MdmGateway, role: MdmRole, importId: string) =>
    queryOptions({
      queryKey: [...portKeys.importBatch(role, importId), 'excluded'],
      queryFn: ({ signal }) => countExcluded(gateway, importId, signal),
      staleTime: 0,
    }),
};

/** Caché de un puerto: lectura fresca de la ficha y refresco de lo que depende de él tras escribir. */
export interface PortCache {
  readonly reload: () => Promise<Place>;
  readonly afterWrite: () => Promise<void>;
}

export function usePortCache(unLocode: string): PortCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reload: () => queryClient.query({ ...portQueries.port(gateway, role, unLocode), staleTime: 0 }),
      afterWrite: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: portKeys.port(role, unLocode) }),
          queryClient.invalidateQueries({ queryKey: portKeys.search(role) }),
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'places'] }),
          queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'place'] }),
        ]);
      },
    }),
    [queryClient, gateway, role, unLocode],
  );
}

/** Tras escribir en un lote: el lote, sus diferencias y la lista; tras aprobar, también los puertos. */
export function useImportCache(): { readonly afterWrite: (portsChanged?: boolean) => Promise<void> } {
  const queryClient = useQueryClient();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      afterWrite: async (portsChanged = false) => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: portKeys.imports(role) }),
          ...(portsChanged
            ? [queryClient.invalidateQueries({ queryKey: portKeys.search(role) }), queryClient.invalidateQueries({ queryKey: ['mdm', role, 'geo', 'port'] })]
            : []),
        ]);
      },
    }),
    [queryClient, role],
  );
}
