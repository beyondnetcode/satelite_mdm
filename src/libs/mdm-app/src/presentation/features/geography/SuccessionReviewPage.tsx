import { problemFrom, type Succession, type SuccessionParticipant } from '@mdm/contracts';
import { Button, DateTime, InlineNotice, LoadError, LoadingBar, Skeleton, formatCivilDate, useDocumentTitle, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoChangeQueries, useGeoChangeCache } from '../../../application/geo-change-queries.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { MDM_TITLE_SUFFIX, SUCCESSIONS_PATH, placePath } from '../../mdm-roots.ts';
import { AffectedAddresses } from './AffectedAddresses.tsx';
import { SUCCESSION_TEXTS as T } from './change-texts.ts';
import { ApproveSuccessionDialog, RejectSuccessionDialog } from './SuccessionDecisionDialogs.tsx';
import { SuccessionStatusTag } from './SuccessionStatusTag.tsx';

/** Mientras se aplica, la ficha se vuelve a leer cada tanto: el trabajo sigue en segundo plano. */
const POLL_MS = 2000;

const failed = (item: SuccessionParticipant): boolean => item.failedAt !== null;

/** Aprobada, con la fecha ya cumplida y sin fallos: está por aplicarse. */
function isApplying(item: Succession | undefined): boolean {
  return item?.status === 'Approved' && item.effectiveOn <= new Date().toISOString().slice(0, 10) && !item.participants.some(failed);
}

const LABEL = 'text-label-medium text-on-surface-variant';

function SuccessionData({ item }: { readonly item: Succession }) {
  const actorName = useActorLabel();
  return (
    <dl className="grid gap-3 medium:grid-cols-3">
      <div><dt className={LABEL}>{T.effective}</dt><dd className="text-body-large">{formatCivilDate(item.effectiveOn)}</dd></div>
      <div><dt className={LABEL}>{T.proposedBy}</dt><dd className="text-body-large">{actorName(item.proposedBy)} · <DateTime instant={item.proposedAt} /></dd></div>
      {item.decidedBy !== null && item.decidedAt !== null && (
        <div>
          <dt className={LABEL}>{T.decidedBy}</dt>
          <dd className="text-body-large">{actorName(item.decidedBy)} · <DateTime instant={item.decidedAt} /></dd>
          {item.decisionReason !== null && <dd className="text-body-small text-on-surface-variant">{item.decisionReason}</dd>}
        </div>
      )}
      {item.note !== null && <div><dt className={LABEL}>{T.note}</dt><dd className="text-body-large">{item.note}</dd></div>}
    </dl>
  );
}

function ProgressTag({ item }: { readonly item: SuccessionParticipant }) {
  if (item.appliedAt !== null) return <StatusTag tone="ready" icon="check_circle" text={T.placeApplied} />;
  if (failed(item)) return <StatusTag tone="block" icon="error" text={T.placeFailed} />;
  return <StatusTag tone="quiet" icon="hourglass_top" text={T.placePending} />;
}

function roleOf({ role, continues }: SuccessionParticipant): string {
  if (role !== 'Predecessor') return T.roles[role];
  return continues === true ? T.continuesTag : T.ends;
}

/** Lugar superior nuevo por su nombre: la sucesión solo trae su identificador. */
function NewParent({ placeId }: { readonly placeId: string }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const parent = useQuery({ queryKey: ['mdm', role, 'geo', 'place', placeId], queryFn: ({ signal }) => gateway.getPlace(placeId, { signal }) });
  return <span className="text-body-small">{T.newParentIs(parent.data?.officialName ?? T.parentFallback)}</span>;
}

function Participants({ succession, canRetry }: { readonly succession: Succession; readonly canRetry: boolean }) {
  const gateway = useMdmGateway();
  const cache = useGeoChangeCache();
  const snackbar = useSnackbar();
  const [error, setError] = useState<unknown>(null);
  const retry = async (participantId: string): Promise<void> => {
    const outcome = await attemptWrite(() => gateway.retrySuccessionParticipant(succession.id, participantId, { reason: null }, succession.version));
    if (outcome.kind === 'rejected') {
      logProblem('SU-08', outcome.error);
      setError(outcome.error);
    } else {
      setError(null);
      if (outcome.kind === 'saved') snackbar.show({ text: T.retried });
    }
    await cache.afterSuccession();
  };
  return (
    <section aria-labelledby="succession-places" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <h2 id="succession-places" className="text-title-large">{T.participants}</h2>
      {error !== null && <InlineNotice severity="error" announce title={problemSentence(error)} />}
      <ul className="divide-y divide-outline-variant">
        {succession.participants.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="flex flex-col">
              <Link className="text-body-medium-emphasized text-primary underline-offset-4 hover:underline" to={placePath(item.place.id)}>{item.place.officialName}</Link>
              <span className="text-body-small text-on-surface-variant">{roleOf(item)}{item.place.canonicalCode === null ? '' : ` · ${item.place.canonicalCode.value}`}</span>
              {item.newOfficialName !== null && <span className="text-body-small">{T.newNameIs(item.newOfficialName)}</span>}
              {item.newCode !== null && <span className="text-body-small">{T.newCodeIs(item.newCode.value)}</span>}
              {item.newParentId !== null && <NewParent placeId={item.newParentId} />}
            </span>
            {succession.status !== 'Rejected' && (
              <span className="flex items-center gap-2">
                <ProgressTag item={item} />
                {canRetry && failed(item) && <Button variant="text" aria-label={T.retryOf(item.place.officialName)} onClick={() => void retry(item.id)}>{T.retry}</Button>}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LoadFailure({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }) {
  if (problemFrom(error)?.status !== 404) return <LoadError subject={T.one} error={error} onRetry={onRetry} />;
  return (
    <div className="flex flex-col gap-4 py-4">
      <BackLink to={SUCCESSIONS_PATH}>{T.back}</BackLink>
      <h1 className="text-headline-small">{T.notFound}</h1>
    </div>
  );
}

/** «Aprobar» y «Rechazar», o por qué no: quien la propuso no la decide (`geo.succession.same_actor`). */
function DecisionActions({ item, onOpen }: { readonly item: Succession; readonly onOpen: (dialog: 'approve' | 'reject') => void }) {
  const session = useMdmSession();
  if (item.status !== 'Proposed' || !session.can('geography.approve')) return null;
  if (item.proposedBy === session.userId) return <p className="max-w-prose text-right text-body-small text-on-surface-variant">{T.ownProposal}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="text" onClick={() => onOpen('reject')}>{T.reject}</Button>
      <Button variant="filled" onClick={() => onOpen('approve')}>{T.approve}</Button>
    </div>
  );
}

/** Ficha de una sucesión (SU-03 a SU-08): qué lugares cambian, quién decide y qué direcciones propias hay que revisar. */
export function SuccessionReviewPage() {
  const { successionId = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const [dialog, setDialog] = useState<'none' | 'approve' | 'reject'>('none');
  const result = useQuery({ ...geoChangeQueries.succession(gateway, session.role, successionId), refetchInterval: (query) => (isApplying(query.state.data) ? POLL_MS : false) });
  const item = result.data;
  const title = item === undefined ? '' : T.title(T.types[item.type], item.legalAct);
  useDocumentTitle(item === undefined ? T.caption : title, MDM_TITLE_SUFFIX);
  if (result.isError) return <LoadFailure error={result.error} onRetry={() => void result.refetch()} />;
  if (item === undefined) return <div className="flex flex-col gap-3"><LoadingBar subject={T.loadingOne} /><Skeleton className="h-40 w-full" /></div>;
  const close = (): void => setDialog('none');
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={SUCCESSIONS_PATH}>{T.back}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-2">
          <h1 className="text-headline-small">{title}</h1>
          <SuccessionStatusTag status={item.status} size="regular" />
        </div>
        <DecisionActions item={item} onOpen={setDialog} />
      </header>
      <SuccessionData item={item} />
      <Participants succession={item} canRetry={session.can('geography.approve')} />
      {item.status !== 'Rejected' && <AffectedAddresses succession={item} />}
      {dialog === 'approve' && <ApproveSuccessionDialog succession={item} onClose={close} />}
      {dialog === 'reject' && <RejectSuccessionDialog succession={item} onClose={close} />}
    </div>
  );
}
