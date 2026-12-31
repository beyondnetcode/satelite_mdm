import { SUCCESSION_STATUSES, type SuccessionStatus, type SuccessionSummary } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
  Button, ChoiceChip, CollectionView, DateField, EmptyState, LoadError, LoadingBar, Skeleton, TABLE_STYLES, formatCivilDate, useCollectionViewPreference, useDocumentTitle, viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoChangeQueries } from '../../../application/geo-change-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { defaultRange, rangeIssue, type SuccessionFilter } from '../../../domain/succession-form.ts';
import { GEOGRAPHY_PATH, MDM_TITLE_SUFFIX, successionPath } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { GEO_CHANGE_TEXTS as C, SUCCESSION_TEXTS as T } from './change-texts.ts';
import { ProposeSuccessionSheet } from './ProposeSuccessionSheet.tsx';
import { SuccessionStatusTag } from './SuccessionStatusTag.tsx';

const LINK = 'text-body-medium-emphasized text-primary underline-offset-2 hover:underline';

function columnsOf(): ReadonlyArray<CollectionColumn<SuccessionSummary>> {
  return [
    {
      id: 'change',
      label: T.columns.change,
      required: true,
      cellClassName: 'py-2',
      render: (item) => (
        <>
          <Link className={LINK} to={successionPath(item.id)}>{T.types[item.type]}</Link>
          <span className="block text-body-small text-on-surface-variant">{item.legalAct}</span>
        </>
      ),
    },
    { id: 'effectiveOn', label: T.columns.effectiveOn, primary: true, cellClassName: 'py-2', render: (item) => formatCivilDate(item.effectiveOn) },
    { id: 'status', label: T.columns.status, primary: true, cellClassName: 'py-2', render: (item) => <SuccessionStatusTag status={item.status} /> },
    { id: 'places', label: T.columns.places, cellClassName: 'py-2', render: (item) => T.applied(item.appliedParticipantCount, item.participantCount) },
    { id: 'addresses', label: T.columns.addresses, primary: true, cellClassName: 'py-2', render: (item) => item.affectedAddressCount ?? '—' },
  ];
}

function SuccessionsTable({ items }: { readonly items: readonly SuccessionSummary[] }) {
  const session = useMdmSession();
  const columns = columnsOf();
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.sucesiones', session.userId), columns });
  return <CollectionView label={T.caption} rows={items} rowKey={(item) => item.id} columns={columns} preference={preference} rowHeader rowClassName={TABLE_STYLES.rowTwoLines} />;
}

/** Estado y, salvo en las propuestas, las dos fechas que exige SU-01. */
function Filters({ filter, onChange }: { readonly filter: SuccessionFilter; readonly onChange: (filter: SuccessionFilter) => void }) {
  const issue = rangeIssue(filter);
  const choose = (value: string | null): void => {
    const status: SuccessionStatus = SUCCESSION_STATUSES.find((item) => item === value) ?? 'Proposed';
    onChange({ ...filter, status });
  };
  return (
    <div className="flex flex-wrap items-start gap-3">
      <ChoiceChip
        label={T.statusFilter}
        options={SUCCESSION_STATUSES.filter((status) => status !== 'Proposed').map((status) => ({ id: status, name: T.statuses[status] }))}
        value={filter.status === 'Proposed' ? null : filter.status}
        anyText={T.statuses.Proposed}
        onChange={choose}
      />
      {filter.status !== 'Proposed' && (
        <>
          <DateField label={T.from} value={filter.from} onValueChange={(from) => onChange({ ...filter, from })} />
          <DateField label={T.to} value={filter.to} error={issue === null ? undefined : T.rangeIssues[issue]} onValueChange={(to) => onChange({ ...filter, to })} />
        </>
      )}
    </div>
  );
}

function Results({ filter }: { readonly filter: SuccessionFilter }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const result = useInfiniteQuery(geoChangeQueries.successions(gateway, role, filter));
  const items = result.data?.pages.flatMap((page) => page.items);
  return (
    <>
      {result.isFetching && <LoadingBar subject={T.subject} />}
      {result.isError && <LoadError subject={T.subject} error={result.error} onRetry={() => void result.refetch()} />}
      {items === undefined && !result.isError && <Skeleton className="h-28 w-full" />}
      {items?.length === 0 && <EmptyState icon="info" title={filter.status === 'Proposed' ? T.emptyProposed : T.empty} />}
      {items !== undefined && items.length > 0 && <SuccessionsTable items={items} />}
      {result.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>{result.isFetchingNextPage ? C.loading : C.loadMore}</Button>
        </div>
      )}
    </>
  );
}

/** «Sucesiones» (SU-01): abre con las que esperan decisión; las demás se piden por fecha de efecto. */
export function SuccessionsPage() {
  useDocumentTitle(C.successions, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const today = useToday();
  const [filter, setFilter] = useState<SuccessionFilter>(() => ({ status: 'Proposed', ...defaultRange(today) }));
  const [proposing, setProposing] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={C.successions}
        help={MDM_PAGE_HELP.successions}
        backTo={GEOGRAPHY_PATH}
        backLabel={C.backToGeography}
        actions={session.can('geography.maintain') ? <Button variant="tonal" onClick={() => setProposing(true)}>{T.propose}</Button> : undefined}
      />
      <Filters filter={filter} onChange={setFilter} />
      {rangeIssue(filter) === null && <Results filter={filter} />}
      {proposing && <ProposeSuccessionSheet onClose={() => setProposing(false)} />}
    </div>
  );
}
