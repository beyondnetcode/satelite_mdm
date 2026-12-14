import { hasProblemCode, problemFrom, type TradeLocationSummary } from '@mdm/contracts';
import {
  Button,
  CardList,
  CollectionView,
  EmptyState,
  InlineNotice,
  LoadError,
  LoadingBar,
  ResultCount,
  Skeleton,
  TABLE_STYLES,
  useCollectionViewPreference,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { FIRST_PORT_PAGE, portKeys, portRowsOf, searchPortsPage } from '../../../application/port-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { hasPortFilters, portSearchIssue, type PortSearch } from '../../../domain/port-search.ts';
import { problemText } from '../../common/problem-text.ts';
import { portPath } from '../../mdm-roots.ts';
import { FunctionChips, PortStatusTag, UneceStatusText, UsableCell } from './PortDisplay.tsx';
import { ORIGIN_NAME, PORT_TEXTS as T } from './texts.ts';

/* Resultados de P-CEX-01 «Puertos»: tabla, tarjetas y su espera, error o vacío (G-1867). */

const SECONDARY = 'block text-body-small text-on-surface-variant';
const PATH_SEPARATOR = ' › ';

/** La división que lo contiene, sin repetir su propio nombre: «Paita › Piura › Perú». */
function divisionOf(row: TradeLocationSummary): string {
  const parts = row.displayPath.split(PATH_SEPARATOR);
  return (parts[0] === row.officialName ? parts.slice(1) : parts).join(PATH_SEPARATOR);
}


function PortCards({ rows }: { readonly rows: readonly TradeLocationSummary[] }) {
  return (
    <CardList
      label={T.caption}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => portPath(row.tradeLocation.unLocode ?? '')}
      title={(row) => (
        <>
          <span translate="no">{row.tradeLocation.unLocode}</span> · {row.officialName}
        </>
      )}
      body={(row) => (
        <>
          <span className={SECONDARY}>{divisionOf(row)}</span>
          <FunctionChips functions={row.tradeLocation.functions} />
          <span className="flex flex-wrap gap-2">
            <UsableCell usable={row.tradeLocation.usableInTradeDocuments} />
            {row.status !== 'Active' && <PortStatusTag status={row.status} />}
          </span>
        </>
      )}
    />
  );
}

/** Columnas que `medium` oculta por omisión: allí la división va bajo el nombre. */
const PORT_MEDIUM_HIDDEN: readonly string[] = ['division', 'functions', 'unece', 'origin', 'status'];

/** Lista de puertos sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function PortTable({ rows, size, summary }: { readonly rows: readonly TradeLocationSummary[]; readonly size: WindowSizeClass; readonly summary: string }) {
  const session = useMdmSession();
  const full = size !== 'medium';
  const columns: ReadonlyArray<CollectionColumn<TradeLocationSummary>> = [
    {
      id: 'unLocode',
      label: T.columns.unLocode,
      required: true,
      cellClassName: 'py-2',
      render: (row) => (
        <Link className={TABLE_STYLES.rowLink} to={portPath(row.tradeLocation.unLocode ?? '')}>
          <span translate="no" className="tabular-nums">
            {row.tradeLocation.unLocode}
          </span>
        </Link>
      ),
    },
    {
      id: 'name',
      label: T.columns.name,
      primary: true,
      cellClassName: 'py-2',
      render: (row) => (
        <>
          {row.officialName}
          {!full && <span className={SECONDARY}>{divisionOf(row)}</span>}
        </>
      ),
    },
    { id: 'division', label: T.columns.division, primary: true, cellClassName: 'py-2', render: divisionOf },
    { id: 'functions', label: T.columns.functions, cellClassName: 'py-2', render: (row) => <FunctionChips functions={row.tradeLocation.functions} /> },
    { id: 'unece', label: T.columns.unece, cellClassName: 'py-2', render: (row) => <UneceStatusText status={row.tradeLocation.uneceStatus} /> },
    { id: 'usable', label: T.columns.usable, primary: true, cellClassName: 'py-2', render: (row) => <UsableCell usable={row.tradeLocation.usableInTradeDocuments} /> },
    { id: 'origin', label: T.columns.origin, cellClassName: 'py-2', render: (row) => (row.tradeLocation.origin === null ? '—' : ORIGIN_NAME[row.tradeLocation.origin]) },
    { id: 'status', label: T.columns.status, primary: true, cellClassName: 'py-2', render: (row) => <PortStatusTag status={row.status} /> },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.puertos', session.userId),
    columns,
    defaultHidden: full ? [] : PORT_MEDIUM_HIDDEN,
  });
  return (
    <CollectionView
      label={T.caption}
      rows={rows}
      rowKey={(row) => row.id}
      columns={columns}
      preference={preference}
      rowHeader
      rowClassName={TABLE_STYLES.rowTwoLines}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
    />
  );
}

/** Los puertos de la búsqueda aplicada, por páginas; sin un filtro que acote no se consulta. */
function usePortResults(search: PortSearch, enabled: boolean) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useInfiniteQuery({
    enabled,
    queryKey: [...portKeys.search(role), search],
    queryFn: ({ pageParam, signal }) => searchPortsPage(gateway, search, pageParam, signal),
    initialPageParam: FIRST_PORT_PAGE,
    getNextPageParam: (last) => last.next ?? undefined,
  });
}

interface ResultsProps {
  readonly search: PortSearch;
  readonly size: WindowSizeClass;
  readonly onClear: () => void;
}

export function PortResults({ search, size, onClear }: ResultsProps) {
  const issue = portSearchIssue(search);
  const result = usePortResults(search, issue === null);
  if (issue !== null) {
    // Sin nada aplicado: el estado vacío inicial. Con filtros que no acotan (una dirección antigua): qué falta.
    if (!hasPortFilters(search)) return <EmptyState icon="search" title={T.idle} />;
    return <InlineNotice severity="warning" announce title={T.serverFilterRequired} />;
  }
  if (result.isError) {
    if (hasProblemCode(result.error, 'validation.filter_required')) return <InlineNotice severity="warning" announce title={T.serverFilterRequired} />;
    if (problemFrom(result.error)?.status === 403) {
      const text = problemText(result.error);
      return <InlineNotice severity="error" announce title={text.message}>{text.hint}</InlineNotice>;
    }
    return <LoadError subject="puertos" error={result.error} onRetry={() => void result.refetch()} />;
  }
  if (result.data === undefined) {
    return (
      <div className="flex flex-col gap-2" aria-hidden="true">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }
  const rows = portRowsOf(result.data.pages, search);
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.shown(rows.length, result.hasNextPage);
  return (
    <div className="flex flex-col gap-3">
      {result.isFetching && <LoadingBar subject="Cargando puertos" />}
      {rows.length === 0 ? (
        <EmptyState icon="search" title={T.none} action={<Button variant="outlined" onClick={onClear}>{T.clearFilters}</Button>} />
      ) : size === 'compact' ? (
        <>
          <ResultCount>{summary}</ResultCount>
          <PortCards rows={rows} />
        </>
      ) : (
        <PortTable rows={rows} size={size} summary={summary} />
      )}
      {result.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>
            {result.isFetchingNextPage ? T.loading : T.loadMore}
          </Button>
        </div>
      )}
    </div>
  );
}
