import { TENANT_PAGE_LIMIT, TENANT_STATUSES, type TenantQuery, type TenantStatus, type TenantSummary } from '@mdm/contracts';
import {
  Button,
  CardList,
  ChoiceChip,
  CollectionView,
  EmptyState,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  Skeleton,
  useCollectionViewPreference,
  useDocumentTitle,
  useWindowSizeClass,
  viewPreferenceKey,
  type ChoiceOption,
  type CollectionColumn,
  type ListSearchMatches,
  type SearchSuggestion,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { FILTER_OPTIONS_TEXTS, FilterOptionsDialog, optionText, type FilterOptionValues } from '../../common/FilterOptionsDialog.tsx';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import { MDM_TITLE_SUFFIX, tenantPath } from '../../mdm-roots.ts';
import { TenantFormDialog } from './TenantFormDialog.tsx';
import { TenantStatusTag } from './TenantStatusTag.tsx';
import { TENANT_STATUS_TEXT, TENANT_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

type Origin = '' | 'vinculados' | 'manuales';

/** Filtros en la dirección (`?q=&estado=&origen=`): se comparten y se conservan al volver de la ficha. */
interface Filters {
  readonly search: string;
  readonly status: TenantStatus | '';
  readonly origin: Origin;
}

/** Coincidencias que ofrece la barra y desde cuántos caracteres las consulta. */
const SUGGESTIONS = 6;
const MIN_SUGGESTION_TEXT = 2;

/** Primera página de T-01: sin cursor. */
const FIRST_PAGE: string | null = null;

function isStatus(value: string | null): value is TenantStatus {
  return TENANT_STATUSES.some((status) => status === value);
}

/** Lee los filtros de la dirección; un valor desconocido se ignora (la URL es entrada no confiable). */
function filtersOf(params: URLSearchParams): Filters {
  const status = params.get('estado');
  const origin = params.get('origen');
  return {
    search: (params.get('q') ?? '').slice(0, 200),
    status: isStatus(status) ? status : '',
    origin: origin === 'vinculados' || origin === 'manuales' ? origin : '',
  };
}

const statusOptions = (): readonly ChoiceOption[] => TENANT_STATUSES.map((status) => ({ id: status, name: TENANT_STATUS_TEXT[status] }));
const originOptions = (): readonly ChoiceOption[] => [
  { id: 'vinculados', name: T.originLinked },
  { id: 'manuales', name: T.originManual },
];

/** Borrador de «Opciones de búsqueda» → filtros; lo desconocido se descarta. */
function filtersOfOptions(values: FilterOptionValues): Filters {
  const status = optionText(values, 'status');
  const origin = optionText(values, 'origin');
  return { search: optionText(values, 'text'), status: isStatus(status) ? status : '', origin: origin === 'vinculados' || origin === 'manuales' ? origin : '' };
}

function hasFilter(filters: Filters): boolean {
  return filters.search.trim() !== '' || filters.status !== '' || filters.origin !== '';
}

function paramsOf(filters: Filters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.search.trim() !== '') params.q = filters.search.trim();
  if (filters.status !== '') params.estado = filters.status;
  if (filters.origin !== '') params.origen = filters.origin;
  return params;
}

function queryOf(filters: Filters): Omit<TenantQuery, 'cursor'> {
  return {
    search: filters.search.trim() === '' ? null : filters.search.trim(),
    status: filters.status === '' ? null : filters.status,
    linked: filters.origin === '' ? null : filters.origin === 'vinculados',
    limit: TENANT_PAGE_LIMIT,
  };
}

function originText(item: TenantSummary): string {
  return item.organizationCode === null ? T.originOwn : T.originLinkedTo(item.organizationCode);
}

function identifierText(item: TenantSummary): string {
  return item.identifier === null ? '—' : `${item.identifier.schemeCode} ${item.identifier.value}`;
}

function TenantLink({ item, back }: { readonly item: TenantSummary; readonly back: string }) {
  return (
    <Link to={tenantPath(item.id)} state={{ back }} className="target-48 inline-flex items-center text-body-medium-emphasized text-primary underline underline-offset-2">
      {item.code}
    </Link>
  );
}

/** Lista de Inquilinos sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function ResultsTable({ items, back, summary }: { readonly items: readonly TenantSummary[]; readonly back: string; readonly summary: string }) {
  const session = useMdmSession();
  const C = T.columns;
  const columns: ReadonlyArray<CollectionColumn<TenantSummary>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (item) => <TenantLink item={item} back={back} /> },
    { id: 'name', label: C.name, primary: true, render: (item) => item.name },
    {
      id: 'origin',
      label: C.origin,
      primary: true,
      render: (item) => (
        <>
          {originText(item)}
          {item.branchProposalPending && <span className="block text-body-small text-on-surface-variant">{T.proposalPending}</span>}
        </>
      ),
    },
    { id: 'identifier', label: C.identifier, cellClassName: 'tabular-nums whitespace-nowrap', render: identifierText },
    { id: 'status', label: C.status, primary: true, cellClassName: 'py-2', render: (item) => <TenantStatusTag status={item.status} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.inquilinos', session.userId), columns });
  return (
    <CollectionView
      label={T.caption}
      rows={items}
      rowKey={(item) => item.id}
      columns={columns}
      preference={preference}
      rowHeader
      toolbarStart={<ResultCount>{summary}</ResultCount>}
    />
  );
}

function ResultCards({ items, back }: { readonly items: readonly TenantSummary[]; readonly back: string }) {
  return (
    <CardList
      label={T.caption}
      rows={items}
      rowKey={(item) => item.id}
      rowHref={(item) => tenantPath(item.id)}
      rowState={{ back }}
      title={(item) => item.code}
      body={(item) => (
        <>
          <span className="text-body-large break-words">{item.name}</span>
          <span className="text-body-medium text-on-surface-variant">{originText(item)}</span>
          <span className="text-body-medium tabular-nums text-on-surface-variant">{identifierText(item)}</span>
          <span>
            <TenantStatusTag status={item.status} />
          </span>
        </>
      )}
    />
  );
}

/**
 * «Inquilinos» (`/mdm/inquilinos`; API-MDM-001 1.0.0 T-01 y T-02): colección de búsqueda, no exenta de ADR-0283 (D-090 no la
 * incluye): abre **vacía** con la invitación a filtrar y consulta solo al pulsar «Buscar» con algún filtro; sin estado, el
 * servidor devuelve activos y suspendidos. Por cursor, con «Ver más». «Nuevo inquilino» solo con `tenant.maintain`.
 */
export function TenantsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const navigate = useNavigate();
  const location = useLocation();
  const sizeClass = useWindowSizeClass();
  const [params, setParams] = useSearchParams();
  const applied = filtersOf(params);
  const [typed, setTyped] = useState('');
  const [creating, setCreating] = useState(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const searched = hasFilter(applied);
  const panel = useAdvancedSearch();
  const optionsApplied = (applied.status === '' ? 0 : 1) + (applied.origin === '' ? 0 : 1);
  const query = queryOf(applied);
  const results = useInfiniteQuery({
    queryKey: ['mdm', session.role, 'tenants', 'list', query],
    queryFn: ({ pageParam, signal }) => gateway.listTenants({ ...query, cursor: pageParam }, { signal }),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor : null),
    enabled: searched,
    staleTime: 0,
  });
  // Coincidencias de la barra: una consulta ligera de T-01 con lo escrito (como Servicios), no la búsqueda.
  const suggestions = useQuery({
    queryKey: ['mdm', session.role, 'tenants', 'suggestions', typed],
    queryFn: ({ signal }) => gateway.listTenants({ search: typed, status: null, linked: null, limit: SUGGESTIONS, cursor: null }, { signal }),
    enabled: typed.length >= MIN_SUGGESTION_TEXT,
    staleTime: 30_000,
  });
  const items = results.data?.pages.flatMap((page) => page.items) ?? [];
  const back = `${location.pathname}${location.search}`;
  const change = (next: Partial<Filters>): void => setParams(paramsOf({ ...applied, ...next }));

  function matches(text: string): ListSearchMatches {
    if (text.length < MIN_SUGGESTION_TEXT || text !== typed) return { items: undefined };
    const found = (suggestions.data?.items ?? []).map(
      (item): SearchSuggestion => ({ id: item.id, label: item.code, supportText: item.name, icon: 'warehouse', barText: item.code, onSelect: () => void navigate(tenantPath(item.id), { state: { back } }) }),
    );
    return { items: suggestions.data === undefined ? undefined : found, loading: suggestions.isFetching, failed: suggestions.isError };
  }

  function content() {
    if (!searched) {
      return (
        <EmptyState icon="search" title={T.emptyTitle}>
          {T.emptyBody}
        </EmptyState>
      );
    }
    if (results.isError) return <LoadError subject={T.loading} error={results.error} onRetry={() => void results.refetch()} />;
    if (results.data === undefined) {
      return (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <EmptyState icon="search" title={T.none} announce>
          {T.noneHint}
        </EmptyState>
      );
    }
    // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
    const summary = T.count(items.length, results.hasNextPage);
    return (
      <div className="flex flex-col gap-4">
        {sizeClass === 'compact' ? (
          <div className="flex flex-col gap-3">
            <ResultCount>{summary}</ResultCount>
            <ResultCards items={items} back={back} />
          </div>
        ) : (
          <ResultsTable items={items} back={back} summary={summary} />
        )}
        {results.hasNextPage && (
          <Button variant="outlined" className="self-start" onClick={() => void results.fetchNextPage()} aria-busy={results.isFetchingNextPage}>
            {T.more}
          </Button>
        )}
      </div>
    );
  }

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.tenants}
          actions={
            session.can('tenant.maintain') ? (
              <Button ref={newButton} variant="tonal" onClick={() => setCreating(true)}>
                {T.newTenant}
              </Button>
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={T.searchLabel}
          value={applied.search}
          recentKey="mdm.recientes.inquilinos"
          onType={setTyped}
          onSearch={(search) => change({ search })}
          matches={matches}
          options={{ label: FILTER_OPTIONS_TEXTS.applied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
        />
      }
      filters={
        <>
          <ChoiceChip
            label={T.statusLabel}
            options={statusOptions()}
            value={applied.status === '' ? null : applied.status}
            anyText={T.statusAny}
            onChange={(value) => change({ status: isStatus(value) ? value : '' })}
          />
          <ChoiceChip
            label={T.originLabel}
            options={originOptions()}
            value={applied.origin === '' ? null : applied.origin}
            anyText={T.originAny}
            onChange={(value) => change({ origin: value === 'vinculados' || value === 'manuales' ? value : '' })}
          />
          {searched && (
            <Button onClick={() => setParams({})} className="h-8">
              {T.clear}
            </Button>
          )}
        </>
      }
    >
      <div className="h-1">{results.isFetching && <LoadingBar subject={T.loading} />}</div>
      {content()}
      <FilterOptionsDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={sizeClass === 'compact'}
        text={{ label: T.textField, maxLength: 200, validate: () => null }}
        fields={[
          { kind: 'select', id: 'status', label: T.statusLabel, options: statusOptions(), emptyText: T.statusAny },
          { kind: 'select', id: 'origin', label: T.originLabel, options: originOptions(), emptyText: T.originAny },
        ]}
        initial={{ text: applied.search, status: applied.status, origin: applied.origin }}
        empty={{ text: '', status: '', origin: '' }}
        onApply={(values) => {
          setParams(paramsOf(filtersOfOptions(values)));
          panel.hide();
        }}
      />

      {creating && (
        <TenantFormDialog
          mode={{ kind: 'create' }}
          onCreated={(tenantId) => {
            setCreating(false);
            void navigate(tenantPath(tenantId), { state: { back } });
          }}
          onClose={() => {
            setCreating(false);
            newButton.current?.focus();
          }}
        />
      )}
    </ListPage>
  );
}

