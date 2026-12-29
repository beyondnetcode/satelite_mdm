import { SUITE_TENANT_STATUSES, type SuiteTenant, type SuiteTenantStatus } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
  Button,
  CardList,
  ChoiceChip,
  CollectionView,
  EmptyState,
  InlineNotice,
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
  type CollectionColumn,
} from '@suite/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useMdmSession } from '../../../application/session-context.ts';
import { suiteTenantQueries, useSuiteTenantGateway } from '../../../application/suite-tenants.ts';
import { MDM_TITLE_SUFFIX, tenantPath } from '../../mdm-roots.ts';
import { ManageInSuiteLink } from './ManageInSuiteLink.tsx';
import { SuiteTenantStatusTag } from './SuiteTenantStatusTag.tsx';
import { SUITE_TENANT_STATUS_TEXT, SUITE_TENANT_TEXTS as T, SUITE_TENANT_TYPE_TEXT } from './texts.ts';

const SEARCH_MAX = 200;

function isStatus(value: string | null): value is SuiteTenantStatus {
  return SUITE_TENANT_STATUSES.some((status) => status === value);
}

function ResultsTable({ items, back, summary }: { readonly items: readonly SuiteTenant[]; readonly back: string; readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<SuiteTenant>> = [
    {
      id: 'code',
      label: T.code,
      required: true,
      cellClassName: 'whitespace-nowrap',
      render: (item) => (
        <Link to={tenantPath(item.id)} state={{ back }} className="target-48 inline-flex items-center text-body-medium-emphasized text-primary underline underline-offset-2">
          {item.code}
        </Link>
      ),
    },
    {
      id: 'name',
      label: T.name,
      primary: true,
      render: (item) => (
        <>
          {item.name}
          {item.isOwn && <span className="block text-body-small text-on-surface-variant">{T.own}</span>}
        </>
      ),
    },
    { id: 'type', label: T.type, primary: true, render: (item) => SUITE_TENANT_TYPE_TEXT[item.type] },
    { id: 'mdm', label: T.mdm, render: (item) => (item.hasMdm ? T.yes : T.no) },
    { id: 'status', label: T.status, primary: true, cellClassName: 'py-2', render: (item) => <SuiteTenantStatusTag status={item.status} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.inquilinos-suite', session.userId), columns });
  return <CollectionView label={T.caption} rows={items} rowKey={(item) => item.id} columns={columns} preference={preference} rowHeader toolbarStart={<ResultCount>{summary}</ResultCount>} />;
}

function ResultCards({ items, back }: { readonly items: readonly SuiteTenant[]; readonly back: string }) {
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
          <span className="text-body-medium text-on-surface-variant">{item.isOwn ? T.own : SUITE_TENANT_TYPE_TEXT[item.type]}</span>
          <span>
            <SuiteTenantStatusTag status={item.status} />
          </span>
        </>
      )}
    />
  );
}

/**
 * «Inquilinos» con `mdm-api` detrás (`/mdm/inquilinos`; P-35, D-082): los tenants de la suite que la persona puede ver, en solo lectura.
 * Los decide el servidor: todos para el tenant interno y solo el propio para un cliente. Carga al entrar, sin exigir un filtro: son pocos.
 */
export function SuiteTenantsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useSuiteTenantGateway();
  const session = useMdmSession();
  const location = useLocation();
  const compact = useWindowSizeClass() === 'compact';
  const [params, setParams] = useSearchParams();
  const search = (params.get('q') ?? '').trim().slice(0, SEARCH_MAX);
  const requested = params.get('estado');
  const status = isStatus(requested) ? requested : null;
  const results = useInfiniteQuery(suiteTenantQueries.list(gateway, session.role, { search: search === '' ? null : search, status }));
  const items = results.data?.pages.flatMap((page) => page.items) ?? [];
  const back = `${location.pathname}${location.search}`;

  function apply(next: { readonly search?: string; readonly status?: string | null }): void {
    const text = (next.search ?? search).trim();
    const chosen = next.status === undefined ? status : next.status;
    setParams({ ...(text === '' ? {} : { q: text }), ...(chosen === null ? {} : { estado: chosen }) });
  }

  function content() {
    if (results.isError) return <LoadError subject={T.loading} error={results.error} onRetry={() => void results.refetch()} />;
    if (results.data === undefined) return <Skeleton className="h-12 w-full" />;
    if (items.length === 0) {
      return (
        <EmptyState icon="search" title={T.none} announce>
          {T.noneHint}
        </EmptyState>
      );
    }
    const summary = T.count(items.length, results.hasNextPage);
    return (
      <div className="flex flex-col gap-4">
        {compact ? (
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
    <ListPage
      header={<PageHeader title={T.title} help={{ summary: T.help }} actions={<ManageInSuiteLink />} />}
      search={<ListSearchBar label={T.searchLabel} value={search} recentKey="mdm.recientes.inquilinos" maxLength={SEARCH_MAX} onSearch={(text) => apply({ search: text })} />}
      filters={
        <>
          <ChoiceChip
            label={T.status}
            options={SUITE_TENANT_STATUSES.map((id) => ({ id, name: SUITE_TENANT_STATUS_TEXT[id] }))}
            value={status}
            anyText={T.statusAny}
            onChange={(value) => apply({ status: value })}
          />
          {(search !== '' || status !== null) && (
            <Button onClick={() => setParams({})} className="h-8">
              {T.clear}
            </Button>
          )}
        </>
      }
      notices={<InlineNotice severity="info">{T.readOnly}</InlineNotice>}
    >
      <div className="h-1">{results.isFetching && <LoadingBar subject={T.loading} />}</div>
      {content()}
    </ListPage>
  );
}
