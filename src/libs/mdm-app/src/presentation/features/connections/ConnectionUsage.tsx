import { Button, InlineNotice, SectionCard, SecondaryTabs, secondaryTabId, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { environmentText, languagesFor, snippet, type Language } from '../../../domain/connection-snippets.ts';
import { RESULT_ERRORS, RESULT_OK, errorStatus } from '../../../domain/api-result.ts';
import type { DemoEdgeStatus } from '../../../application/demo-edge-client.ts';
import { asksMdm, brokerOf, type ConnectionTarget, type Delivery } from '../../../domain/data-connection.ts';
import { CodeBlock } from './CodeBlock.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

function wayOf(connection: ConnectionTarget): 'api' | Delivery {
  return connection.consumption === 'api' ? 'api' : connection.delivery;
}

/** Cómo configurar y usar la conexión desde el sistema del tenant, en su lenguaje y con sus entidades y campos visibles. */
export function ConnectionUsage({ connection, edge }: { readonly connection: ConnectionTarget; readonly edge: DemoEdgeStatus | null }) {
  const snackbar = useSnackbar();
  const baseId = useId();
  const [language, setLanguage] = useState<Language>('csharp');
  const languages = languagesFor(connection);
  const way = wayOf(connection);
  const broker = brokerOf(connection);
  const code = snippet(connection, language);
  // El borde entrega en Kafka, no en RabbitMQ.
  const usable = brokerOf(connection) === 'rabbitmq' ? null : edge;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      snackbar.show({ text: T.codeCopied });
    } catch {
      snackbar.show({ text: T.copyFailed });
    }
  };
  return (
    <SectionCard title={T.usageTitle}>
      <p className="text-body-medium text-on-surface-variant">{broker === null ? T.usageAddresses : usable === null ? T.usageBroker[broker] : T.usageBrokerDemo}</p>
      {usable !== null && (
        <InlineNotice severity={usable.withoutKey.includes(connection.id) ? 'warning' : 'info'} title={T.edgeTitle}>
          {usable.withoutKey.includes(connection.id) ? T.edgeWithoutKey : T.edgeHelp[asksMdm(connection) ? 'asks' : 'receives']}
        </InlineNotice>
      )}
      <CodeBlock title={T.configure} text={environmentText(connection, T.placeholders, usable?.address)} />
      <SecondaryTabs
        label={T.language}
        baseId={baseId}
        value={language}
        panelId={`${baseId}-panel`}
        onChange={setLanguage}
        items={languages.map((id) => ({ id, label: T.languages[id] }))}
      />
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={secondaryTabId(baseId, language)} className="flex flex-col gap-2">
        <CodeBlock full title={T.use[way]} text={code} action={<Button onClick={() => void copy()}>{T.copyCode}</Button>} />
        <p className="text-body-medium text-on-surface-variant">{T.useHelp[way]}</p>
      </div>
      {asksMdm(connection) && <ResultCodes />}
    </SectionCard>
  );
}

/** Qué significa cada código del Result y qué debe hacer con él el sistema del tenant. */
function ResultCodes() {
  const codes = [{ code: RESULT_OK, status: 200, action: T.resultOk }, ...RESULT_ERRORS.map((code) => ({ code, status: errorStatus(code), action: T.resultActions[code] }))];
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-title-small">{T.resultTitle}</h3>
      <p className="text-body-medium text-on-surface-variant">{T.resultHelp}</p>
      <dl className="flex flex-col">
        {codes.map(({ code, status, action }) => (
          <div key={code} className="flex flex-col border-t border-outline-variant py-2">
            <dt className="text-body-medium wrap-anywhere">
              <code translate="no">{`${String(status)} · ${code}`}</code>
            </dt>
            <dd className="text-body-medium text-on-surface-variant">{action}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
