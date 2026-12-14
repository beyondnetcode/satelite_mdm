import type { ImportBatch, ImportStatus } from '@mdm/contracts';
import {
  Button,
  DateTime,
  CollectionView,
  EmptyState,
  LoadError,
  LoadingBar,
  Skeleton,
  TABLE_STYLES,
  formatCivilDate,
  useCollectionViewPreference,
  useDocumentTitle,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { portQueries } from '../../../application/port-queries.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { isProcessing } from '../../../domain/import-review.ts';
import { StatusTag, type TagTone } from '../../common/StatusTag.tsx';
import type { MdmIconName } from '../../common/MdmIcon.tsx';
import { MDM_TITLE_SUFFIX, PORTS_PATH, portImportPath } from '../../mdm-roots.ts';
import { ImportUploadSheet } from './ImportUploadSheet.tsx';
import { IMPORT_STATUS_NAME, IMPORT_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Mientras un lote se procesa, la lista se vuelve a leer cada tanto (el trabajo sigue en segundo plano, IM-02). */
const POLL_MS = 2000;

const STATUS_TAG: Readonly<Record<ImportStatus, { readonly tone: TagTone; readonly icon: MdmIconName }>> = {
  Received: { tone: 'progress', icon: 'hourglass_top' },
  Parsing: { tone: 'progress', icon: 'hourglass_top' },
  ReadyForReview: { tone: 'attention', icon: 'edit_note' },
  Failed: { tone: 'block', icon: 'error' },
  Approved: { tone: 'progress', icon: 'sync' },
  Applying: { tone: 'progress', icon: 'sync' },
  Applied: { tone: 'ready', icon: 'check_circle' },
  AppliedWithErrors: { tone: 'attention', icon: 'warning' },
  Rejected: { tone: 'outline', icon: 'cancel' },
};

export function ImportStatusTag({ status, size = 'compact' }: { readonly status: ImportStatus; readonly size?: 'compact' | 'regular' }) {
  return <StatusTag {...STATUS_TAG[status]} text={IMPORT_STATUS_NAME[status]} size={size} />;
}

/** Los pendientes de revisar arriba (UX-MDM-005 §5.5); el resto, como llega (más recientes primero). */
function ordered(items: readonly ImportBatch[]): readonly ImportBatch[] {
  return items.toSorted((a, b) => Number(b.status === 'ReadyForReview') - Number(a.status === 'ReadyForReview'));
}

function totals(batch: ImportBatch): string {
  if (batch.status === 'Received' || batch.status === 'Parsing' || batch.status === 'Failed') return T.noTotals;
  return T.totals(batch.counts.added, batch.counts.changed, batch.counts.removed);
}

/** Lotes de importación sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function BatchesTable({ items, canUpload, onUpload }: { readonly items: readonly ImportBatch[]; readonly canUpload: boolean; readonly onUpload: () => void }) {
  const session = useMdmSession();
  const actorName = useActorLabel();
  const columns: ReadonlyArray<CollectionColumn<ImportBatch>> = [
    {
      id: 'version',
      label: T.columns.version,
      required: true,
      cellClassName: 'py-2',
      render: (batch) => (
        <>
          <Link className="text-body-medium-emphasized text-primary underline-offset-2 hover:underline" to={portImportPath(batch.id)}>
            {batch.sourceVersion}
          </Link>
          <span className="block text-body-small text-on-surface-variant">{batch.fileName}</span>
        </>
      ),
    },
    { id: 'cutoff', label: T.columns.cutoff, primary: true, cellClassName: 'py-2', render: (batch) => formatCivilDate(batch.dataCutoffDate) },
    {
      id: 'uploadedBy',
      label: T.columns.uploadedBy,
      cellClassName: 'py-2',
      render: (batch) => (
        <>
          {actorName(batch.uploadedBy)}
          <DateTime instant={batch.uploadedAt} precision="minutes" className="block text-body-small text-on-surface-variant" />
        </>
      ),
    },
    {
      id: 'status',
      label: T.columns.status,
      primary: true,
      cellClassName: 'py-2',
      render: (batch) => (
        <>
          <ImportStatusTag status={batch.status} />
          {batch.status === 'Failed' && <span className="block max-w-prose text-body-small text-on-surface-variant">{batch.failureReason ?? T.failedHelp}</span>}
          {batch.status === 'Failed' && canUpload && (
            <Button variant="text" onClick={onUpload}>
              {T.uploadAnother}
            </Button>
          )}
        </>
      ),
    },
    { id: 'totals', label: T.columns.totals, primary: true, cellClassName: 'py-2', render: totals },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.importaciones-puertos', session.userId), columns });
  return <CollectionView label={T.caption} rows={ordered(items)} rowKey={(batch) => batch.id} columns={columns} preference={preference} rowHeader rowClassName={TABLE_STYLES.rowTwoLines} />;
}

/** P-CEX-07 «Importaciones de UN/LOCODE» (US-CEX-025): lotes con versión, fecha de corte, quién lo subió, estado y totales. */
export function PortImportsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const [uploading, setUploading] = useState(false);
  const canUpload = session.can('geography.maintain');
  const result = useInfiniteQuery({
    ...portQueries.imports(gateway, session.role),
    refetchInterval: (query) => (query.state.data?.pages.some((page) => page.items.some((batch) => isProcessing(batch.status))) === true ? POLL_MS : false),
  });
  const items = result.data?.pages.flatMap((page) => page.items);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={T.title}
        help={MDM_PAGE_HELP.portImports}
        backTo={PORTS_PATH}
        backLabel={T.back}
        actions={canUpload ? <Button variant="tonal" onClick={() => setUploading(true)}>{T.upload}</Button> : undefined}
      />
      {result.isFetching && <LoadingBar subject="Cargando importaciones" />}
      {result.isError && <LoadError subject="importaciones" error={result.error} onRetry={() => void result.refetch()} />}
      {result.data === undefined && !result.isError && <Skeleton className="h-28 w-full" />}
      {items?.length === 0 && <EmptyState icon="upload" title={T.empty} />}
      {items !== undefined && items.length > 0 && (
        <BatchesTable items={items} canUpload={canUpload} onUpload={() => setUploading(true)} />
      )}
      {result.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>
            {result.isFetchingNextPage ? T.loading : T.loadMore}
          </Button>
        </div>
      )}
      {uploading && <ImportUploadSheet onClose={() => setUploading(false)} />}
    </div>
  );
}
