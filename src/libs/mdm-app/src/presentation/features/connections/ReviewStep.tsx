import { Button } from '@suite/ui';
import type { ReactNode } from 'react';
import { datasetFields, hasOrganizationData, type ConnectionDraft } from '../../../domain/data-connection.ts';
import { entityFields } from '../../../domain/connection-catalog.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import { DataRoute } from './DataRoute.tsx';
import type { StepId } from './StepNavigation.tsx';
import { deliveryText, wayText } from './summary-text.ts';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

/** Todo lo elegido en una sola vista, con el camino para cambiar cada parte. */
export function ReviewStep({ draft, onStep }: { readonly draft: ConnectionDraft; readonly onStep: (step: StepId) => void }) {
  const delivery = deliveryText(draft);
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <DataRoute draft={draft} />
      <dl className="flex flex-col">
        <ReviewRow label={M.review.name} step="connection" onStep={onStep}>
          {draft.name.trim() === '' ? T.noValue : draft.name.trim()}
        </ReviewRow>
        <ReviewRow label={M.review.way} step="connection" onStep={onStep}>
          {wayText(draft)}
        </ReviewRow>
        <ReviewRow label={M.review.data} step="dataset" onStep={onStep}>
          <ul className="flex flex-col gap-1">
            {draft.datasets.map((dataset) => (
              <li key={dataset.entity} className="flex flex-wrap gap-x-2">
                {C.entities[dataset.entity]}
                <span className="text-on-surface-variant">{M.fieldCount(datasetFields(dataset).length, entityFields(dataset.entity).length)}</span>
              </li>
            ))}
          </ul>
          {draft.datasets.length === 0 && M.chosenNone}
        </ReviewRow>
        {hasOrganizationData(draft) && (
          <ReviewRow label={M.review.organizations} step="dataset" onStep={onStep}>
            {draft.onlySome ? draft.organizations.map(({ name }) => name).join(', ') : T.filterAll}
          </ReviewRow>
        )}
        {delivery !== null && (
          <ReviewRow label={M.review.delivery} step="delivery" onStep={onStep}>
            {delivery}
          </ReviewRow>
        )}
      </dl>
      <p className="text-body-medium text-on-surface-variant">{M.reviewNext}</p>
    </div>
  );
}

interface ReviewRowProps {
  readonly label: string;
  readonly step: StepId;
  readonly onStep: (step: StepId) => void;
  readonly children: ReactNode;
}

function ReviewRow({ label, step, onStep, children }: ReviewRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-outline-variant py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <dt className="text-body-small text-on-surface-variant">{label}</dt>
        <dd className="text-body-large wrap-anywhere">{children}</dd>
      </div>
      <Button size="xs" aria-label={M.change(label)} onClick={() => onStep(step)}>
        {M.changeShort}
      </Button>
    </div>
  );
}
