import { GEO_SCHEMES, problemFrom, type Place } from '@mdm/contracts';
import { Button, InlineNotice, LoadError, LoadingBar, Skeleton, TextAreaField, formatCivilDate, formatInstant, useDocumentTitle, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedPlace } from '../../../application/place-writes.ts';
import { portQueries, usePortCache, type PortCache } from '../../../application/port-queries.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { PORT_REASON_MAX } from '../../../domain/port-form.ts';
import { unusableReason } from '../../../domain/port-search.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { logProblem, problemText } from '../../common/problem-text.ts';
import { MDM_TITLE_SUFFIX, PORTS_PATH, placePath } from '../../mdm-roots.ts';
import { EditPortSheet } from './PortFormSheets.tsx';
import { FunctionChips, InternalUseTag, PortStatusTag, UneceStatusText, UsableTag } from './PortDisplay.tsx';
import { PORT_DETAIL_TEXTS as D, PORT_TEXTS, PORT_TOGGLE_TEXTS as G, UNUSABLE_REASON } from './texts.ts';

const LABEL = 'text-label-medium text-on-surface-variant';
const VALUE = 'text-body-large';
const SECTION = 'flex flex-col gap-3 rounded-md border border-outline-variant p-4';

/** «Importado de UNECE {versión}» o «Alta manual por {persona} el {fecha}» (US-CEX-021, RN-CEX-15). */
function originText(place: Place, actorName: (actor: string) => string): string {
  const origin = place.tradeLocation?.origin ?? null;
  if (origin === 'Manual') return D.manual(actorName(place.createdBy), formatInstant(place.createdAt));
  if (origin === 'Unece') {
    const code = place.codes.find((item) => item.schemeCode === GEO_SCHEMES.unLocode && item.isCurrent);
    return D.fromUnece(code?.source.version ?? null);
  }
  return D.originUnknown;
}

interface ToggleProps {
  readonly place: Place;
  readonly action: 'deactivate' | 'reactivate';
  readonly cache: PortCache;
  readonly onClose: () => void;
}

/**
 * D-CEX-11 (US-CEX-024; PL-09 y PL-10 con `geo.maintain`): reversible, con el foco en «Cancelar». Dice cuántos lugares
 * propios tiene, porque heredan su validez para documentos. Nada se borra.
 */
function TogglePortDialog({ place, action, cache, onClose }: ToggleProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedPlace(place.version, cache);
  const [reason, setReason] = useState('');
  const saved = useRef(false);
  const deactivating = action === 'deactivate';
  const code = place.tradeLocation?.unLocode ?? '';
  const sites = place.tradeLocation?.siteCount ?? 0;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const request = { reason: reason.trim() === '' ? null : reason.trim().slice(0, PORT_REASON_MAX) };
    const outcome = await attemptWrite(() => (deactivating ? gateway.deactivatePlace(place.id, request, loaded.version) : gateway.reactivatePlace(place.id, request, loaded.version)));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: deactivating ? D.deactivated(code) : D.reactivated(code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(deactivating ? 'PL-09' : 'PL-10', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={deactivating ? G.deactivateTitle(place.officialName, code) : G.reactivateTitle(place.officialName, code)}
      confirmLabel={deactivating ? G.deactivate : G.reactivate}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={G.conflict} context={{ notFoundSubject: 'el lugar' }} />}
    >
      <p>{deactivating ? G.deactivateBody : G.reactivateBody}</p>
      {deactivating && sites > 0 && <p>{G.sitesNote(sites)}</p>}
      <TextAreaField label={G.reason} value={reason} max={PORT_REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

type Editing = { readonly kind: 'none' } | { readonly kind: 'edit' } | { readonly kind: 'toggle'; readonly action: 'deactivate' | 'reactivate' };

function PortActions({ place, onEdit }: { readonly place: Place; readonly onEdit: (next: Editing) => void }) {
  const session = useMdmSession();
  const canApprove = session.can('port.approve');
  const canMaintain = session.can('geography.maintain');
  const inGeography = (
    <Link to={placePath(place.id)} className="state-layer inline-flex min-h-10 items-center rounded-full px-3 text-label-large text-primary">
      {D.viewInGeography}
    </Link>
  );
  // `mdm-api` sirve los puertos en lectura (D-077): no se corrigen a mano, pero su lugar sí se abre en Geografía (D-079).
  if (useInPartyApiArea()) return inGeography;
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        {canApprove && place.status !== 'Historical' && <Button variant="outlined" onClick={() => onEdit({ kind: 'edit' })}>{D.edit}</Button>}
        {canMaintain && place.status === 'Active' && <Button variant="text" onClick={() => onEdit({ kind: 'toggle', action: 'deactivate' })}>{D.deactivate}</Button>}
        {canMaintain && place.status === 'Inactive' && <Button variant="text" onClick={() => onEdit({ kind: 'toggle', action: 'reactivate' })}>{D.reactivate}</Button>}
        {inGeography}
      </div>
      {!canApprove && canMaintain && <p className="max-w-prose text-right text-body-small text-on-surface-variant">{D.readOnlyHint}</p>}
    </div>
  );
}

function PortData({ place }: { readonly place: Place }) {
  const actorName = useActorLabel();
  const countryName = useCountryName();
  const inApi = useInPartyApiArea();
  const trade = place.tradeLocation;
  if (trade === null) return null;
  const reason = unusableReason(place.status, trade);
  return (
    <>
      <section aria-labelledby="port-trade-heading" className={SECTION}>
        <h2 id="port-trade-heading" className="text-title-large">{D.tradeSection}</h2>
        <dl className="grid gap-3 medium:grid-cols-2">
          <div><dt className={LABEL}>{D.functions}</dt><dd className={VALUE}><FunctionChips functions={trade.functions} /></dd></div>
          <div>
            <dt className={LABEL}>{D.uneceStatus}</dt>
            <dd className={VALUE}>
              <UneceStatusText status={trade.uneceStatus} />
              {trade.uneceStatusDate !== null && <span className="block text-body-small text-on-surface-variant">{D.statusDate(formatCivilDate(trade.uneceStatusDate))}</span>}
            </dd>
          </div>
          <div><dt className={LABEL}>{D.iata}</dt><dd className={VALUE} translate="no">{trade.iataCode ?? '—'}</dd></div>
          <div>
            <dt className={LABEL}>{D.usable}</dt>
            <dd className={VALUE}>
              {trade.usableInTradeDocuments ? PORT_TEXTS.yes : PORT_TEXTS.no}
              {reason !== null && <span className="block text-body-small text-on-surface-variant">{UNUSABLE_REASON[reason]}</span>}
            </dd>
          </div>
          <div><dt className={LABEL}>{D.country}</dt><dd className={VALUE}>{countryName(place.countryCode)}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="port-origin-heading" className={SECTION}>
        <h2 id="port-origin-heading" className="text-title-large">{D.originSection}</h2>
        <p className="text-body-large">{originText(place, actorName)}</p>
      </section>
      {!inApi && (
        <section aria-labelledby="port-sites-heading" className={SECTION}>
          <h2 id="port-sites-heading" className="text-title-large">{D.sitesSection}</h2>
          <p className="text-body-large">{D.sites(trade.siteCount)}</p>
          <Link to={placePath(place.id)} className="w-fit text-body-medium text-primary underline underline-offset-4">{D.viewInGeography}</Link>
        </section>
      )}
    </>
  );
}

function LoadFailure({ code, error, onRetry }: { readonly code: string; readonly error: unknown; readonly onRetry: () => void }) {
  const problem = problemFrom(error);
  if (problem?.status === 404) {
    return (
      <div className="flex flex-col gap-4 py-4">
        <BackLink to={PORTS_PATH}>{D.back}</BackLink>
        <h1 className="text-headline-small">{D.notFound(code)}</h1>
        <p className="max-w-prose text-body-large text-on-surface-variant">{D.notFoundHelp}</p>
      </div>
    );
  }
  if (problem?.status === 403) {
    const text = problemText(error);
    return (
      <div className="flex flex-col gap-4 py-4">
        <BackLink to={PORTS_PATH}>{D.back}</BackLink>
        <InlineNotice severity="error" title={text.message}>{text.hint}</InlineNotice>
      </div>
    );
  }
  return <LoadError subject="puerto" error={error} onRetry={onRetry} />;
}

/** P-CEX-06 «Ficha del puerto» (US-CEX-021, 023 y 024): por su UN/LOCODE, con la marca de uso interno y sin exportar. */
export function PortDetailPage() {
  const { unLocode = '' } = useParams();
  const code = unLocode.toUpperCase();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const result = useQuery(portQueries.port(gateway, role, code));
  const cache = usePortCache(code);
  const [editing, setEditing] = useState<Editing>({ kind: 'none' });
  useDocumentTitle(result.data?.officialName ?? code, MDM_TITLE_SUFFIX);

  if (result.isError) return <LoadFailure code={code} error={result.error} onRetry={() => void result.refetch()} />;
  if (result.data === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <LoadingBar subject={D.loading} />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  const place = result.data;
  const close = (): void => setEditing({ kind: 'none' });
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={PORTS_PATH}>{D.back}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="text-headline-small">{place.officialName}</h1>
          <p className="text-body-medium text-on-surface-variant">
            <span translate="no" className="tabular-nums">{code}</span> · {place.displayPath}
          </p>
          <div className="flex flex-wrap gap-2">
            <PortStatusTag status={place.status} size="regular" />
            <UsableTag usable={place.tradeLocation?.usableInTradeDocuments === true} size="regular" />
            <InternalUseTag />
          </div>
        </div>
        <PortActions place={place} onEdit={setEditing} />
      </header>
      <PortData place={place} />
      {editing.kind === 'edit' && <EditPortSheet place={place} cache={cache} onClose={close} />}
      {editing.kind === 'toggle' && <TogglePortDialog place={place} action={editing.action} cache={cache} onClose={close} />}
    </div>
  );
}
