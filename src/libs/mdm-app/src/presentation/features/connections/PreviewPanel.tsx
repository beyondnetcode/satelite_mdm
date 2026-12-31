import { Icon, InlineNotice, SecondaryTabs, SelectField, Skeleton, secondaryTabId } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { sampleQuery } from '../../../application/connection-samples.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { CATALOG, entityEvent, type Entity } from '../../../domain/connection-catalog.ts';
import { datasetFields, previewBody, type ConnectionDraft, type EntityDataset } from '../../../domain/data-connection.ts';
import type { Engine } from '../../../domain/database-target.ts';
import { messageSchema } from '../../../domain/message-schema.ts';
import { tableName, tableScript } from '../../../domain/projection-tables.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';
import { engineOf, engineOptions } from './engine-options.ts';
import { TechnicalText } from './TechnicalText.tsx';

const TAB_IDS = ['message', 'schema', 'table'] as const;
type TabId = (typeof TAB_IDS)[number];

interface PreviewPanelProps {
  readonly draft: ConnectionDraft;
  /** La entidad que se mira, esté elegida o no. */
  readonly entity: Entity | null;
}

/** Lo que recibiría el sistema del tenant con lo elegido hasta ahora: el mensaje, su contrato y, si guarda una copia, su tabla. */
export function PreviewPanel({ draft, entity }: PreviewPanelProps) {
  return (
    <aside aria-label={T.preview} className="flex min-w-0 flex-col gap-4 field-container-low rounded-xl border border-outline-variant bg-surface-container-low p-4 large:sticky large:top-20">
      {entity === null ? <NoPreview /> : <EntityPreview key={entity} draft={draft} entity={entity} />}
    </aside>
  );
}

function NoPreview() {
  return (
    <div className="flex flex-col items-start gap-3 py-6">
      <p className="eyebrow text-on-surface-variant">{T.preview}</p>
      <Icon name="visibility" className="text-on-surface-variant" />
      <p className="text-body-medium text-on-surface-variant">{T.previewNone}</p>
    </div>
  );
}

function EntityPreview({ draft, entity }: { readonly draft: ConnectionDraft; readonly entity: Entity }) {
  const baseId = useId();
  const [tab, setTab] = useState<TabId>('message');
  const chosen = draft.datasets.find((dataset) => dataset.entity === entity);
  const dataset: EntityDataset = chosen ?? { entity, allFields: true, fields: [] };
  const keepsCopy = draft.consumption === 'projection';
  const tabs = TAB_IDS.filter((id) => id !== 'table' || keepsCopy);
  const shown = tabs.includes(tab) ? tab : 'message';
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="eyebrow text-on-surface-variant">{T.preview}</p>
        <h3 className="text-title-large">{C.entities[entity]}</h3>
        {chosen === undefined && <p className="text-body-small text-on-surface-variant">{T.notChosen}</p>}
      </div>
      <SecondaryTabs label={T.preview} baseId={baseId} panelId={`${baseId}-panel`} value={shown} onChange={setTab} items={tabs.map((id) => ({ id, label: T.previewTabs[id] }))} />
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={secondaryTabId(baseId, shown)} className="flex min-w-0 flex-col gap-4">
        {shown === 'message' && <MessagePreview draft={draft} dataset={dataset} />}
        {shown === 'schema' && <SchemaPreview dataset={dataset} />}
        {shown === 'table' && <TablePreview dataset={dataset} />}
      </div>
    </>
  );
}

interface Fact {
  readonly label: string;
  readonly value: string;
}

function Facts({ facts }: { readonly facts: readonly Fact[] }) {
  return (
    <dl className="grid grid-label-value gap-x-4 gap-y-1 text-body-small">
      {facts.map(({ label, value }) => (
        <div key={label} className="contents">
          <dt className="text-on-surface-variant">{label}</dt>
          <dd translate="no" className="min-w-0 wrap-anywhere">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** La hora del ejemplo no cambia mientras se compone: solo debe moverse lo que se elige. */
const SAMPLE_TIME = new Date().toISOString();

function MessagePreview({ draft, dataset }: { readonly draft: ConnectionDraft; readonly dataset: EntityDataset }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const countryCode = useTenantCountry();
  const { entity } = dataset;
  const sample = useQuery(sampleQuery(gateway, { role, countryCode }, draft, entity));
  if (sample.isPending) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">{T.previewLoading}</span>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (sample.isError) return <InlineNotice severity="warning">{T.previewError}</InlineNotice>;
  const fields = datasetFields(dataset).length;
  if (fields === 0) return <p className="text-body-medium text-on-surface-variant">{T.previewNoFields}</p>;
  const body = previewBody(draft, dataset, sample.data, SAMPLE_TIME);
  if (body === null) return <p className="text-body-medium text-on-surface-variant">{T.previewEmpty}</p>;
  const address = draft.consumption === 'api' ? { label: T.fact.resource, value: `GET /${CATALOG[entity].resource}` } : { label: T.fact.event, value: entityEvent(entity) };
  const size = new TextEncoder().encode(JSON.stringify(body)).length;
  return (
    <>
      <Facts facts={[address, { label: T.fact.fields, value: T.fieldsWithFixed(fields) }, { label: T.fact.size, value: T.bytes(size) }]} />
      <TechnicalText label={T.previewTabs.message} text={JSON.stringify(body, null, 2)} />
    </>
  );
}

function SchemaPreview({ dataset }: { readonly dataset: EntityDataset }) {
  return (
    <>
      <Facts facts={[{ label: T.fact.model, value: CATALOG[dataset.entity].model }, { label: T.fact.fields, value: T.fieldsWithFixed(datasetFields(dataset).length) }]} />
      <TechnicalText label={T.previewTabs.schema} text={JSON.stringify(messageSchema(dataset), null, 2)} />
    </>
  );
}

function TablePreview({ dataset }: { readonly dataset: EntityDataset }) {
  const [engine, setEngine] = useState<Engine>('postgresql');
  return (
    <>
      <SelectField label={T.engine} options={engineOptions()} value={engine} onChange={(event) => setEngine(engineOf(event.target.value))} />
      <Facts facts={[{ label: T.fact.table, value: tableName(dataset.entity) }]} />
      <TechnicalText label={T.previewTabs.table} text={tableScript(engine, 'mdm', dataset)} />
    </>
  );
}
