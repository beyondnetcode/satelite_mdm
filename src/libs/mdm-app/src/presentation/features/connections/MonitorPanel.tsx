import { Button, InlineNotice, SectionCard, SelectField, Tag, formatDateTime, useSnackbar } from '@suite/ui';
import { useState } from 'react';
import type { DataConnections } from '../../../application/data-connections.ts';
import { RESULT_OK } from '../../../domain/api-result.ts';
import { entityEvent } from '../../../domain/connection-catalog.ts';
import { asksMdm, isUndelivered, summarize, usesWebhook, type ConnectionCall, type DataConnection } from '../../../domain/data-connection.ts';
import { OUTCOMES, simulatedDeliveries, wasRejected, type Outcome, type WebhookDelivery } from '../../../domain/webhook-delivery.ts';
import { CONNECTIONS_TEXTS as T } from './texts.ts';
import { WEBHOOK_TEXTS as W } from './webhook-texts.ts';

interface MonitorPanelProps {
  readonly connection: DataConnection;
  readonly store: DataConnections;
  readonly canMaintain: boolean;
}

/** Cómo le va a la conexión: sus cifras, lo que no llegó por webhook y cada respuesta con sus intentos. */
export function MonitorPanel(props: MonitorPanelProps) {
  const { connection, store, canMaintain } = props;
  const snackbar = useSnackbar();
  const calls = store.book.calls.filter((call) => call.connectionId === connection.id);
  const summary = summarize(calls);
  const ready = connection.test === 'passed' && !connection.paused;
  const metrics = [
    { label: T.metrics.total, value: String(summary.total) },
    { label: T.metrics.failed, value: String(summary.failed) },
    { label: T.metrics.average, value: summary.averageMilliseconds === null ? T.noValue : T.milliseconds(summary.averageMilliseconds) },
    { label: T.metrics.lastOk, value: summary.lastOkAt === null ? T.noValue : formatDateTime(summary.lastOkAt) },
  ];
  const pending = calls.filter(isUndelivered);
  // Solo se reenvía si la conexión puede entregar y la dirección actual es de un webhook.
  const canResend = canMaintain && ready && usesWebhook(connection);
  const resend = (ids: readonly string[]) => {
    store.resend(connection, ids);
    snackbar.show({ text: W.resent(ids.length) });
  };
  return (
    <SectionCard title={T.monitorTitle}>
      <dl className="grid grid-cols-2 gap-4">
        {metrics.map(({ label, value }) => (
          <div key={label} className="flex min-w-0 flex-col">
            <dt className="text-body-small text-on-surface-variant">{label}</dt>
            <dd className="text-title-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {pending.length > 0 && (
        <InlineNotice severity="warning" title={W.pendingTitle(pending.length)} {...(canResend ? { actions: <Button variant="text-inherit" onClick={() => resend(pending.map(({ id }) => id))}>{W.resendAll}</Button> } : {})}>
          {connection.paused ? W.pendingPaused : W.pending}
        </InlineNotice>
      )}
      {canMaintain && <Simulation {...props} ready={ready} />}
      {canMaintain && !ready && <p className="text-body-small text-on-surface-variant">{T.simulateUseHelp}</p>}
      {calls.length === 0 ? <p className="text-body-medium">{T.monitorNone}</p> : <Calls calls={calls} onResend={canResend ? (id) => resend([id]) : null} />}
    </SectionCard>
  );
}

/** Con el borde de demostración, el sistema que guarda una proyección puede pedirla completa otra vez. */
function ResendEverything({ connection, store }: Pick<MonitorPanelProps, 'connection' | 'store'>) {
  const snackbar = useSnackbar();
  if (store.edge === null || asksMdm(connection)) return null;
  const resend = () => {
    store.resendAll(connection.id);
    snackbar.show({ text: T.resendingEverything });
  };
  return (
    <Button variant="outlined" onClick={resend}>
      {T.resendEverything}
    </Button>
  );
}

/** Las cifras del consumo simulado son inventadas: la lista lo dice en cada una. Con webhook se elige además qué pasa con el envío. */
function Simulation({ connection, store, ready }: MonitorPanelProps & { readonly ready: boolean }) {
  const [outcome, setOutcome] = useState<Outcome>('delivered');
  const webhook = usesWebhook(connection);
  const simulate = () => {
    if (!webhook) {
      store.record(connection, { kind: 'use', ok: true, ...(asksMdm(connection) ? { code: RESULT_OK } : {}), records: 1, milliseconds: 80 });
      return;
    }
    const [dataset] = connection.datasets;
    if (dataset !== undefined) store.deliver(connection, simulatedDeliveries(outcome, entityEvent(dataset.entity), Date.now()));
  };
  return (
    <div className="flex flex-wrap items-center gap-3 pt-3">
      {webhook && (
        <div className="min-w-64 flex-1">
          <SelectField label={W.simulate} disabled={!ready} options={OUTCOMES.map((id) => ({ id, name: W.outcomes[id] }))} value={outcome} onChange={(event) => setOutcome(OUTCOMES.find((id) => id === event.target.value) ?? outcome)} />
        </div>
      )}
      <Button variant="outlined" disabled={!ready} onClick={simulate}>
        {T.simulateUse[connection.consumption]}
      </Button>
      {ready && <ResendEverything connection={connection} store={store} />}
    </div>
  );
}

interface CallsProps {
  readonly calls: readonly ConnectionCall[];
  /** `null` si no se puede reenviar. */
  readonly onResend: ((id: string) => void) | null;
}

function Calls({ calls, onResend }: CallsProps) {
  return (
    <ul aria-label={T.monitorTitle} className="flex max-h-96 flex-col overflow-y-auto">
      {calls.map((call) => (
        <li key={call.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant py-2">
          <div className="flex min-w-0 flex-col">
            <span className="text-body-large">{call.real === true ? T.realUse[call.code === undefined ? 'receives' : 'asks'] : T.callKind[call.kind]}</span>
            <span className="text-body-small wrap-anywhere text-on-surface-variant tabular-nums">
              {[formatDateTime(call.at), ...(call.code === undefined ? [] : [call.code]), ...(call.delivery === undefined ? [] : [call.delivery.event]), T.records(call.records), T.milliseconds(call.milliseconds)].join(' · ')}
            </span>
            {call.delivery !== undefined && <Attempts delivery={call.delivery} />}
          </div>
          <div className="flex items-center gap-2">
            {call.delivery !== undefined && isUndelivered(call) && onResend !== null && (
              <Button size="xs" aria-label={W.resendOf(call.delivery.event)} onClick={() => onResend(call.id)}>
                {W.resend}
              </Button>
            )}
            <Tag size="compact" tone={call.ok ? 'success' : 'block'}>
              {callText(call)}
            </Tag>
          </div>
        </li>
      ))}
    </ul>
  );
}

function callText({ ok, delivery }: ConnectionCall): string {
  if (delivery === undefined) return ok ? T.callOk : T.callFailed;
  return ok ? W.delivered : W.undelivered;
}

/** Los intentos de un cambio, plegados: casi siempre basta con saber cuántos fueron. */
function Attempts({ delivery }: { readonly delivery: WebhookDelivery }) {
  return (
    <>
      <details className="text-body-small text-on-surface-variant">
        <summary className="w-fit cursor-pointer py-1 text-primary">{W.attempts(delivery.attempts.length)}</summary>
        <ol className="flex flex-col gap-1 pb-1 tabular-nums">
          {delivery.attempts.map(({ at, status }, index) => (
            <li key={at}>{[W.attempt(index + 1), formatDateTime(at), status === null ? W.noResponse : W.status(status)].join(' · ')}</li>
          ))}
        </ol>
      </details>
      {wasRejected(delivery) && <span className="text-body-small text-on-surface-variant">{W.rejected}</span>}
    </>
  );
}
