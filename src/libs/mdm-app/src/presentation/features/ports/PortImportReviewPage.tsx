import { problemFrom, type ImportBatch } from '@mdm/contracts';
import {
  Button,
  InlineNotice,
  LoadError,
  LoadingBar,
  Skeleton,
  DateTime,
  formatCivilDate,
  formatInstant,
  joinClasses,
  useDocumentTitle,
} from '@suite/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { portKeys, portQueries, useImportCache } from '../../../application/port-queries.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import {
  approveBlock,
  diffFilterParam,
  isProcessing,
  isReviewable,
  parseDiffFilter,
  DIFF_FILTERS,
  type DiffFilter,
} from '../../../domain/import-review.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { MDM_TITLE_SUFFIX, PORT_IMPORTS_PATH } from '../../mdm-roots.ts';
import { ImportStatusTag } from './PortImportsPage.tsx';
import { IMPORT_TEXTS, REVIEW_TEXTS as R, UPLOAD_TEXTS } from './texts.ts';
import { ApproveDialog, NoticeOf, RejectDialog, type Notice } from './PortImportDecisionDialogs.tsx';
import { DiffSection } from './PortImportDiffs.tsx';

const POLL_MS = 1500;

function BatchHeader({ batch }: { readonly batch: ImportBatch }) {
  const actorName = useActorLabel();
  return (
    <dl className="grid gap-3 medium:grid-cols-4">
      <div><dt className="text-label-medium text-on-surface-variant">{R.source}</dt><dd className="text-body-large">{UPLOAD_TEXTS.sourceValue}</dd></div>
      <div><dt className="text-label-medium text-on-surface-variant">{R.cutoff}</dt><dd className="text-body-large">{formatCivilDate(batch.dataCutoffDate)}</dd></div>
      <div><dt className="text-label-medium text-on-surface-variant">{R.uploadedBy}</dt><dd className="text-body-large">{actorName(batch.uploadedBy)} · <DateTime instant={batch.uploadedAt} /></dd></div>
      <div><dt className="text-label-medium text-on-surface-variant">{R.license}</dt><dd className="text-body-large">{UPLOAD_TEXTS.licenseValue}</dd></div>
    </dl>
  );
}

function cardCount(batch: ImportBatch, filter: DiffFilter): number | null {
  if (filter === 'Added') return batch.counts.added;
  if (filter === 'Changed') return batch.counts.changed;
  if (filter === 'Removed') return batch.counts.removed;
  if (filter === 'decision') return batch.counts.pendingDecisions;
  return null;
}

/** Tarjetas del resumen: cada una filtra la lista (botón con `aria-pressed`). */
function SummaryCards({ batch, filter, onFilter }: { readonly batch: ImportBatch; readonly filter: DiffFilter; readonly onFilter: (filter: DiffFilter) => void }) {
  return (
    <div role="group" aria-label={R.filterGroup} className="flex flex-wrap gap-2">
      {DIFF_FILTERS.map((item) => {
        const count = cardCount(batch, item);
        return (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => onFilter(item)}
            className={joinClasses(
              'state-layer target-48 flex min-h-14 min-w-28 flex-col items-start justify-center rounded-md border px-4 text-left',
              filter === item ? 'border-secondary-container bg-secondary-container text-on-secondary-container' : 'border-outline-variant text-on-surface',
            )}
          >
            <span className="text-label-large">{R.cards[item]}</span>
            {count !== null && <span className="text-title-medium tabular-nums">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}


/** Lo que quedó de un lote aplicado; si algo falló, cuántas diferencias y cómo reintentarlas (D-131). */
function AppliedNotice({ batch, excluded, decided }: { readonly batch: ImportBatch; readonly excluded: number; readonly decided: string | undefined }) {
  const { applied, failed } = batch.counts;
  if (failed === 0) return <InlineNotice severity="info" announce title={R.applied(applied, excluded)}>{decided}</InlineNotice>;
  return (
    <InlineNotice severity="warning" announce title={R.appliedWithErrors(applied, failed, excluded)}>
      <p>{R.retryFailed}</p>
      {decided !== undefined && <p>{decided}</p>}
    </InlineNotice>
  );
}

/** Lo que el estado del lote dice por sí solo: procesando, rechazado o aplicado (con lo aplicado, lo excluido y, si algo falló, cómo reintentarlo). */
function BatchStatusNotice({ batch }: { readonly batch: ImportBatch }) {
  const actorName = useActorLabel();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const applied = batch.status === 'Applied' || batch.status === 'AppliedWithErrors';
  const excluded = useQuery({ ...portQueries.excludedDiffs(gateway, role, batch.id), enabled: applied });
  if (isProcessing(batch.status)) {
    return <p role="status" className="text-body-medium">{batch.status === 'Applying' || batch.status === 'Approved' ? R.applying : UPLOAD_TEXTS.received}</p>;
  }
  if (batch.status === 'Failed') return <InlineNotice severity="error" title={IMPORT_TEXTS.failedHelp}>{batch.failureReason ?? undefined}</InlineNotice>;
  if (batch.status === 'Rejected') return <InlineNotice severity="neutral" title={R.rejected}>{batch.decisionReason ?? undefined}</InlineNotice>;
  if (!applied) return null;
  const decided = batch.decidedBy === null || batch.decidedAt === null ? undefined : R.decidedBy(actorName(batch.decidedBy), formatInstant(batch.decidedAt));
  return <AppliedNotice batch={batch} excluded={excluded.data ?? 0} decided={decided} />;
}

interface ActionsProps {
  readonly batch: ImportBatch;
  readonly onApprove: () => void;
  readonly onReject: () => void;
  readonly onShowPending: () => void;
}

/** «Aprobar importación» (deshabilitado con su motivo mientras haya pendientes) y «Rechazar». */
function ReviewActions({ batch, onApprove, onReject, onShowPending }: ActionsProps) {
  const block = approveBlock(batch);
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="text" onClick={onReject}>{R.reject}</Button>
        <Button
          variant="filled"
          aria-disabled={block !== null ? true : undefined}
          aria-describedby={block === 'pending' ? 'approve-block' : undefined}
          onClick={() => (block === null ? onApprove() : onShowPending())}
        >
          {R.approve}
        </Button>
      </div>
      {block === 'pending' && (
        <p id="approve-block" className="max-w-prose text-right text-body-small text-on-surface-variant">
          {R.pendingBlock(batch.counts.pendingDecisions)}
        </p>
      )}
    </div>
  );
}

function LoadFailure({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }) {
  if (problemFrom(error)?.status !== 404) return <LoadError subject={R.loadSubject} error={error} onRetry={onRetry} />;
  return (
    <div className="flex flex-col gap-4 py-4">
      <BackLink to={PORT_IMPORTS_PATH}>{R.back}</BackLink>
      <h1 className="text-headline-small">{R.notFound}</h1>
    </div>
  );
}

/** Filtro de la lista en la dirección (`?view=`): cambiar de tarjeta vuelve a la primera página. */
function useDiffFilter() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = parseDiffFilter(searchParams.get('view'));
  const choose = (next: DiffFilter): void => {
    const value = diffFilterParam(next);
    setSearchParams(value === null ? new URLSearchParams() : new URLSearchParams({ view: value }));
  };
  return { filter, choose };
}

type Dialog = 'none' | 'approve' | 'reject';

/**
 * P-CEX-08 «Resumen y aprobación» (US-CEX-026; IM-03 a IM-07): el responsable decide las bajas y los cambios de nombre o
 * de origen, y aprueba o rechaza el lote. Quien no aprueba ve el resumen en solo lectura.
 */
export function PortImportReviewPage() {
  const { importId = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const queryClient = useQueryClient();
  const cache = useImportCache();
  const batch = useQuery({ ...portQueries.importBatch(gateway, session.role, importId), refetchInterval: (query) => (query.state.data !== undefined && isProcessing(query.state.data.status) ? POLL_MS : false) });
  const { filter, choose } = useDiffFilter();
  const [notice, setNotice] = useState<Notice>({ kind: 'none' });
  const [dialog, setDialog] = useState<Dialog>('none');
  useDocumentTitle(batch.data === undefined ? R.titleFallback : R.title(batch.data.sourceVersion), MDM_TITLE_SUFFIX);

  async function refresh(portsChanged = false): Promise<void> {
    await Promise.all([cache.afterWrite(portsChanged), queryClient.invalidateQueries({ queryKey: portKeys.importBatch(session.role, importId) })]);
  }

  if (batch.isError) return <LoadFailure error={batch.error} onRetry={() => void batch.refetch()} />;
  if (batch.data === undefined) return <div className="flex flex-col gap-3"><LoadingBar subject={R.loadingImport} /><Skeleton className="h-40 w-full" /></div>;

  const current = batch.data;
  const reviewable = isReviewable(current);
  const canDecide = session.can('port.approve') && reviewable;
  const listed = current.status !== 'Failed' && !isProcessing(current.status);
  const onRejected = (next: Notice, toFilter?: DiffFilter): void => {
    setNotice(next);
    if (toFilter !== undefined) choose(toFilter);
    void refresh();
  };
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={PORT_IMPORTS_PATH}>{R.back}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="text-headline-small">{R.title(current.sourceVersion)}</h1>
          <ImportStatusTag status={current.status} size="regular" />
        </div>
        {canDecide && <ReviewActions batch={current} onApprove={() => setDialog('approve')} onReject={() => setDialog('reject')} onShowPending={() => choose('decision')} />}
      </header>
      <BatchHeader batch={current} />
      {!session.can('port.approve') && reviewable && <InlineNotice severity="neutral" title={R.readOnly} />}
      <BatchStatusNotice batch={current} />
      <NoticeOf notice={notice} />
      {listed && (
        <section aria-labelledby="review-summary" className="flex flex-col gap-3">
          <h2 id="review-summary" className="text-title-large">{R.summary(current.counts.added, current.counts.changed, current.counts.removed)}</h2>
          {current.counts.pendingDecisions > 0 && <p className="text-body-large">{R.pending(current.counts.pendingDecisions)}</p>}
          <SummaryCards batch={current} filter={filter} onFilter={choose} />
        </section>
      )}
      {listed && <DiffSection key={filter} batch={current} filter={filter} canDecide={canDecide} onNotice={setNotice} refresh={() => refresh()} />}
      {dialog === 'approve' && <ApproveDialog batch={current} onClose={() => setDialog('none')} onDone={() => refresh(true)} onRejected={onRejected} />}
      {dialog === 'reject' && <RejectDialog batch={current} onClose={() => setDialog('none')} onDone={() => refresh()} onRejected={onRejected} />}
    </div>
  );
}
