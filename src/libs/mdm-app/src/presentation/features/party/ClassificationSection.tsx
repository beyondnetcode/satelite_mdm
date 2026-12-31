import type { PartyClassification } from '@mdm/contracts';
import { Button, Switch } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { classificationNames, isPastClassification } from '../../../domain/classification-form.ts';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { CLASSIFICATION_TEXTS as T } from './classification-texts.ts';

interface Props {
  readonly classifications: readonly PartyClassification[];
  readonly classify: SectionAction | null;
  readonly onEnd: ((classification: PartyClassification, trigger: HTMLElement) => void) | null;
}

/** «Clasificación» (D-074): lo que es la organización, con vigencia. No se pinta si el servidor aún no la ofrece (C-37). */
export function ClassificationSection({ classifications, classify, onEnd }: Props) {
  const headingId = useId();
  const gateway = useMdmGateway();
  const schemes = useQuery(mdmQueries.classificationSchemes(gateway)).data;
  const [showPast, setShowPast] = useState(false);
  const today = useToday();
  if (schemes === undefined || schemes === null) return null;
  const hasPast = classifications.some((item) => isPastClassification(item, today));
  const shown = classifications.filter((item) => showPast || !isPastClassification(item, today)).toSorted((a, b) => a.schemeCode.localeCompare(b.schemeCode) || b.validFrom.localeCompare(a.validFrom));
  return (
    <section aria-labelledby={headingId} className="flex max-w-210 flex-col gap-2 border-t border-outline-variant pt-4">
      <h3 id={headingId} className="text-title-medium">
        {T.heading}
      </h3>
      <p className="text-body-small text-on-surface-variant">{T.help}</p>
      {shown.length === 0 && <p className="text-body-large">{T.none}</p>}
      {shown.length > 0 && (
        <ul className="grid gap-3 expanded:grid-cols-2">
          {shown.map((item) => {
            const names = classificationNames(item, schemes);
            return (
              <li key={item.classificationId} className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-body-small text-on-surface-variant">{names.scheme}</span>
                  <span className="text-body-large break-words">{names.value}</span>
                  <span className="text-body-small text-on-surface-variant tabular-nums">{item.validTo === null ? T.since(item.validFrom) : T.range(item.validFrom, item.validTo)}</span>
                </div>
                {onEnd !== null && item.validTo === null && (
                  <Button variant="text" aria-label={T.endOf(names.scheme, names.value)} onClick={(event) => onEnd(item, event.currentTarget)}>
                    {T.end}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <SectionToolbar action={classify} filter={hasPast ? <Switch label={T.showPast} active={showPast} onChange={setShowPast} /> : undefined} />
    </section>
  );
}
