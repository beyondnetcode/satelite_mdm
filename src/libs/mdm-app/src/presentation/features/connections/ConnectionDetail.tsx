import { Button, Icon, InlineNotice, SectionCard, SelectField, Tabs, Tag, formatDateTime, panelId, tabId } from '@suite/ui';
import { useId, useState } from 'react';
import { readDataset } from '../../../application/connection-samples.ts';
import type { DataConnections } from '../../../application/data-connections.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { RESULT_ERRORS, RESULT_OK, errorStatus, failureResult, type ResultError } from '../../../domain/api-result.ts';
import { asksMdm, brokerDestinations, brokerOf, requestText, sampleResponses, statusOf, summarize, type ConnectionCall, type DataConnection, type SampleResponse } from '../../../domain/data-connection.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { CodeBlock } from './CodeBlock.tsx';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import { ConnectionStatusTag } from './ConnectionStatusTag.tsx';
import { ConnectionUsage } from './ConnectionUsage.tsx';
import { DataPanel } from './DataPanel.tsx';
import { DataRoute } from './DataRoute.tsx';
import { TablesPanel } from './TablesPanel.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

const CHECKS = ['credential', 'data', 'delivery'] as const;
type CheckId = (typeof CHECKS)[number];

interface TestResult {
  /** El paso que falló; `null` si todos salieron bien. */
  readonly failedAt: CheckId | null;
  readonly message: string;
  readonly responses: readonly SampleResponse[];
}

interface ConnectionDetailProps {
  readonly connection: DataConnection;
  readonly store: DataConnections;
  readonly tenantCode: string;
  /** Puede probarla y cambiarla; si no, solo la consulta. */
  readonly canMaintain: boolean;
  readonly onBack: () => void;
  readonly onEdit: () => void;
}

const TAB_IDS = ['test', 'data', 'tables', 'usage', 'monitor'] as const;
type TabId = (typeof TAB_IDS)[number];

/** Una conexión por dentro: por dónde van sus datos, qué le falta para estar lista y, en pestañas, cada cosa que se puede hacer con ella. */
export function ConnectionDetail({ onBack, onEdit, ...panel }: ConnectionDetailProps) {
  const { connection, tenantCode, canMaintain } = panel;
  const baseId = useId();
  const [tab, setTab] = useState<TabId>('test');
  const tabs = TAB_IDS.filter((id) => id !== 'tables' || connection.consumption === 'projection');
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button icon="arrow_back" onClick={onBack}>
          {T.back}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-headline-small break-words">{connection.name}</h2>
        <ConnectionStatusTag connection={connection} />
        {canMaintain && (
          <Button variant="outlined" className="ms-auto" onClick={onEdit}>
            {T.edit}
          </Button>
        )}
      </div>
      <DataRoute draft={connection} />
      {statusOf(connection) !== 'passed' && <Progress connection={connection} />}
      <Tabs label={M.detail.sections} baseId={baseId} value={tab} onChange={(id) => setTab(tabs.find((candidate) => candidate === id) ?? 'test')} items={tabs.map((id) => ({ id, label: M.detail[id] }))} />
      <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, tab)} className="flex min-w-0 flex-col gap-4">
        {/* La prueba se conserva al mirar otra pestaña: no hay que repetirla para volver a ver su respuesta. */}
        <div hidden={tab !== 'test'}>
          <TestPanel {...panel} />
        </div>
        {tab === 'data' && <DataPanel connection={connection} />}
        {tab === 'tables' && <TablesPanel connection={connection} store={panel.store} canMaintain={canMaintain} />}
        {tab === 'usage' && <ConnectionUsage connection={{ ...connection, tenantCode }} />}
        {tab === 'monitor' && <MonitorPanel {...panel} />}
      </div>
    </div>
  );
}

function Progress({ connection }: { readonly connection: DataConnection }) {
  const tested = connection.test === 'passed';
  const steps = [
    { id: 'connection', done: true },
    { id: 'dataset', done: true },
    { id: 'test', done: tested },
    { id: 'ready', done: tested && !connection.paused },
  ] as const;
  return (
    <ol aria-label={T.progress} className="flex flex-wrap gap-x-6 gap-y-2">
      {steps.map(({ id, done }) => (
        <li key={id} className="flex items-center gap-2 text-body-medium">
          <Icon name={done ? 'check_circle' : 'radio_button_unchecked'} className={done ? 'text-primary' : 'text-on-surface-variant'} />
          {T.milestones[id]}
          <span className="sr-only">{`: ${done ? T.done : T.pending}`}</span>
        </li>
      ))}
    </ol>
  );
}

type PanelProps = Omit<ConnectionDetailProps, 'onBack' | 'onEdit'>;

function TestPanel({ connection, store, tenantCode, canMaintain }: PanelProps) {
  const gateway = useMdmGateway();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [failure, setFailure] = useState<ResultError>('auth.unauthenticated');
  const broker = brokerOf(connection);
  const asks = asksMdm(connection);
  const deliveryFailed = broker === null ? T.deliveryFailed : T.brokerFailed(brokerDestinations(connection).join(', '));

  /** Si es su sistema quien pregunta, el fallo es la respuesta de MDM: un Result con su código. */
  const failRequest = () => {
    const response = failureResult(failure);
    store.record(connection, { kind: 'test', ok: false, code: failure, records: 0, milliseconds: 0 });
    setResult({
      failedAt: response.status === 401 || response.status === 403 ? 'credential' : 'data',
      message: T.failureOf(response.status, failure, T.resultActions[failure]),
      responses: [{ entity: null, body: response }],
    });
  };
  const run = async (failDelivery: boolean) => {
    setRunning(true);
    const start = performance.now();
    const finish = (records: number, outcome: TestResult) => {
      store.record(connection, { kind: 'test', ok: outcome.failedAt === null, ...(asks && outcome.failedAt === null ? { code: RESULT_OK } : {}), records, milliseconds: Math.round(performance.now() - start) });
      setResult(outcome);
    };
    try {
      const samples = await readDataset(gateway, connection);
      const responses = sampleResponses(connection, samples, new Date().toISOString());
      // Una entidad vacía no es un fallo: aún no tiene registros. Sin ninguno, no hay nada que comprobar.
      const empty = samples.filter(({ records }) => records.length === 0).map(({ entity }) => C.entities[entity]);
      const total = samples.reduce((sum, { records }) => sum + records.length, 0);
      if (total === 0) finish(0, { failedAt: 'data', message: T.noData(empty.join(', ')), responses: [] });
      else if (failDelivery) finish(0, { failedAt: 'delivery', message: deliveryFailed, responses });
      else finish(total, { failedAt: null, message: [T.passed(total), ...(empty.length > 0 ? [T.someEmpty(empty.join(', '))] : [])].join(' '), responses });
    } catch (error) {
      finish(0, { failedAt: 'data', message: problemSentence(error), responses: [] });
    } finally {
      setRunning(false);
    }
  };

  return (
    <SectionCard title={T.testTitle}>
      <p className="text-body-medium text-on-surface-variant">{T.testHelp}</p>
      <CodeBlock title={broker === null ? T.request : T.brokerRequest} text={requestText({ ...connection, tenantCode })} />
      {connection.paused && <InlineNotice severity="info">{T.pausedTest}</InlineNotice>}
      {canMaintain && !connection.paused && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="filled" disabled={running} onClick={() => void run(false)}>
            {runLabel(running, connection)}
          </Button>
          <Button disabled={running} onClick={() => (asks ? failRequest() : void run(true))}>
            {T.runFailure}
          </Button>
        </div>
      )}
      {canMaintain && !connection.paused && asks && (
        <div className="pt-2">
          <SelectField
            label={T.failureToSimulate}
            options={RESULT_ERRORS.map((code) => ({ id: code, name: `${String(errorStatus(code))} · ${code}` }))}
            value={failure}
            onChange={(event) => setFailure(RESULT_ERRORS.find((code) => code === event.target.value) ?? failure)}
          />
        </div>
      )}
      {result !== null && <TestOutcome result={result} checks={broker === null ? T.checks : T.brokerChecks} titleOf={connection.consumption === 'api' ? T.response : T.firstChange} />}
    </SectionCard>
  );
}

function runLabel(running: boolean, connection: DataConnection): string {
  if (running) return T.running;
  return connection.test === 'untested' ? T.run : T.runAgain;
}

function TestOutcome({ result, checks, titleOf }: { readonly result: TestResult; readonly checks: Readonly<Record<CheckId, string>>; readonly titleOf: (entity: string) => string }) {
  const failedIndex = result.failedAt === null ? CHECKS.length : CHECKS.indexOf(result.failedAt);
  return (
    <div className="flex flex-col gap-4">
      <InlineNotice announce severity={result.failedAt === null ? 'info' : 'error'}>{result.message}</InlineNotice>
      <ul className="flex flex-col gap-2">
        {CHECKS.map((id, index) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-2 text-body-medium">
            <span>{id === 'data' ? checks[id] : `${checks[id]} (${T.simulated})`}</span>
            <CheckTag position={index - failedIndex} />
          </li>
        ))}
      </ul>
      <Responses responses={result.responses} titleOf={titleOf} />
    </div>
  );
}

/** Con varias entidades se mira una respuesta a la vez: todas seguidas harían la página interminable. */
function Responses({ responses, titleOf }: Pick<TestResult, 'responses'> & { readonly titleOf: (entity: string) => string }) {
  const [chosen, setChosen] = useState(0);
  const shown = responses[chosen] ?? responses[0];
  if (shown === undefined) return null;
  const failed = 'isSuccess' in shown.body && shown.body.isSuccess === false;
  const allTitle = failed ? T.failureResponse : T.responseAll;
  const nameOf = ({ entity }: SampleResponse): string => (entity === null ? T.responseAll : C.entities[entity]);
  return (
    <>
      {responses.length > 1 && (
        <SelectField
          label={T.responseOf}
          options={responses.map((response, index) => ({ id: String(index), name: nameOf(response) }))}
          value={String(responses.indexOf(shown))}
          onChange={(event) => setChosen(Number(event.target.value))}
        />
      )}
      <CodeBlock title={shown.entity === null ? allTitle : titleOf(C.entities[shown.entity])} text={JSON.stringify(shown.body, null, 2)} />
    </>
  );
}

/** Antes del fallo, correcto; el del fallo; y los siguientes no se llegaron a comprobar. */
function CheckTag({ position }: { readonly position: number }) {
  if (position < 0) return <Tag size="compact" tone="success">{T.checkOk}</Tag>;
  if (position === 0) return <Tag size="compact" tone="block">{T.checkFailed}</Tag>;
  return <Tag size="compact" tone="outline">{T.checkSkipped}</Tag>;
}

function MonitorPanel({ connection, store, canMaintain }: PanelProps) {
  const calls = store.book.calls.filter((call) => call.connectionId === connection.id);
  const summary = summarize(calls);
  const ready = connection.test === 'passed' && !connection.paused;
  const metrics = [
    { label: T.metrics.total, value: String(summary.total) },
    { label: T.metrics.failed, value: String(summary.failed) },
    { label: T.metrics.average, value: summary.averageMilliseconds === null ? T.noValue : T.milliseconds(summary.averageMilliseconds) },
    { label: T.metrics.lastOk, value: summary.lastOkAt === null ? T.noValue : formatDateTime(summary.lastOkAt) },
  ];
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
      {canMaintain && (
        <div>
          <Button
            variant="outlined"
            disabled={!ready}
            // Las cifras del consumo simulado son inventadas: la lista lo dice en cada una.
            onClick={() => store.record(connection, { kind: 'use', ok: true, ...(asksMdm(connection) ? { code: RESULT_OK } : {}), records: 1, milliseconds: 80 })}
          >
            {T.simulateUse[connection.consumption]}
          </Button>
        </div>
      )}
      {canMaintain && !ready && <p className="text-body-small text-on-surface-variant">{T.simulateUseHelp}</p>}
      {calls.length === 0 ? <p className="text-body-medium">{T.monitorNone}</p> : <Calls calls={calls} />}
    </SectionCard>
  );
}

function Calls({ calls }: { readonly calls: readonly ConnectionCall[] }) {
  return (
    <ul aria-label={T.monitorTitle} className="flex max-h-96 flex-col overflow-y-auto">
      {calls.map((call) => (
        <li key={call.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant py-2">
          <div className="flex flex-col">
            <span className="text-body-large">{T.callKind[call.kind]}</span>
            <span className="text-body-small text-on-surface-variant tabular-nums">{[formatDateTime(call.at), ...(call.code === undefined ? [] : [call.code]), T.records(call.records), T.milliseconds(call.milliseconds)].join(' · ')}</span>
          </div>
          <Tag size="compact" tone={call.ok ? 'success' : 'block'}>
            {call.ok ? T.callOk : T.callFailed}
          </Tag>
        </li>
      ))}
    </ul>
  );
}
