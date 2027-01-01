import type { PointLicense, PointProposal, PointProposals } from '@mdm/contracts';
import { Button, InlineNotice } from '@suite/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { KEPT_AS_MANUAL, acceptProposal, acceptedPointOf, addressKeyOf, isPointOutdated, proposalRequestOf, type LocationDraft } from '../../../domain/site-location-form.ts';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { LicenseLink } from '../geo-catalogs/CatalogTags.tsx';
import { POINT_PROPOSAL_TEXTS as T, PRECISION_NAMES } from './texts.ts';

/** De quién es un punto geocodificado. Su licencia pide mostrarlo donde se use (ADR-MDM-004). */
export function PointCredit({ license }: { readonly license: PointLicense }) {
  return (
    <span className="text-body-small text-on-surface-variant [overflow-wrap:anywhere]">
      {T.credit(license.authority)}. {license.attributionText}{' '}
      <LicenseLink name={license.name} url={license.url} />
    </span>
  );
}

function detailOf({ precision, confidence, isEstimated }: PointProposal): string {
  return [PRECISION_NAMES[precision], ...(isEstimated ? [T.estimated] : []), ...(confidence === null ? [] : [T.match(Math.round(confidence * 100))])].join(' · ');
}

function ProposalList({ found, onUse }: { readonly found: PointProposals; readonly onUse: (proposal: PointProposal) => void }) {
  if (found.items.length === 0) return <InlineNotice severity="info" title={T.none} />;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-title-small">{T.listTitle}</p>
      <ul className="flex flex-col gap-2">
        {found.items.map((item) => (
          <li key={`${String(item.latitude)},${String(item.longitude)}`} className="flex items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-body-medium [overflow-wrap:anywhere]">{item.label}</span>
              <span className="block text-body-small text-on-surface-variant">{detailOf(item)}</span>
            </span>
            <Button onClick={() => onUse(item)} aria-label={T.pick(item.label)}>
              {T.pickShort}
            </Button>
          </li>
        ))}
      </ul>
      <PointCredit license={found.license} />
    </div>
  );
}

interface AcceptedProps {
  readonly draft: LocationDraft;
  readonly saved: boolean;
  readonly busy: boolean;
  readonly onKeep: () => void;
}

/** El punto aceptado: de quién es y, si la dirección cambió después, que al guardar se quita salvo que se conserve como manual. */
function AcceptedNotice({ draft, saved, busy, onKeep }: AcceptedProps) {
  const accepted = acceptedPointOf(draft);
  if (accepted === null) return null;
  return (
    <div className="flex flex-col gap-2">
      {isPointOutdated(draft) ? (
        <InlineNotice
          severity="warning"
          title={T.outdated}
          actions={
            <Button variant="text-inherit" disabled={busy} onClick={onKeep}>
              {T.keepManual}
            </Button>
          }
        />
      ) : (
        !saved && <InlineNotice severity="info" title={T.chosen} />
      )}
      <PointCredit license={accepted.license} />
    </div>
  );
}

interface Props {
  readonly draft: LocationDraft;
  /** Lo que tenía el formulario al abrirse. */
  readonly initial: LocationDraft;
  readonly busy: boolean;
  readonly onAccept: (patch: ReturnType<typeof acceptProposal>) => void;
  /** El punto de la dirección anterior pasa a ser de la persona (G-793). */
  readonly onKeepManual: (patch: typeof KEPT_AS_MANUAL) => void;
  /** Falta la dirección. */
  readonly onMissingAddress: () => void;
}

/** Pide puntos para la dirección escrita (LO-12) y deja que la persona elija. Se pregunta solo al pulsar: cada consulta se paga. */
export function PointProposalPanel({ draft, initial, busy, onAccept, onKeepManual, onMissingAddress }: Props) {
  const gateway = useMdmGateway();
  const key = addressKeyOf(draft);
  const place = `${draft.latitude} ${draft.longitude}`;
  const [keptPlace, setKeptPlace] = useState<string | null>(null);
  const search = useMutation({
    mutationFn: ({ request }: { readonly request: NonNullable<ReturnType<typeof proposalRequestOf>>; readonly key: string }) => gateway.proposeSiteLocationPoints(request),
    onError: (error) => logProblem('LO-12', error),
  });
  // Lo que se encontró para otra dirección ya no vale.
  const current = search.variables?.key === key;

  function propose(): void {
    const request = proposalRequestOf(draft);
    if (request === null) onMissingAddress();
    else search.mutate({ request, key });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-small text-on-surface-variant">{T.help}</p>
      <Button variant="tonal" className="self-start" disabled={busy || search.isPending} onClick={propose}>
        {search.isPending ? T.pending : T.propose}
      </Button>
      <div aria-live="polite" className="flex flex-col gap-3">
        {current && search.isError && (
          <InlineNotice severity="error" title={T.failed}>
            {problemSentence(search.error)}
          </InlineNotice>
        )}
        {current && search.data !== undefined && (
          <ProposalList
            found={search.data}
            onUse={(proposal) => {
              onAccept(acceptProposal(proposal, search.data.license, key));
              search.reset();
            }}
          />
        )}
        <AcceptedNotice
          draft={draft}
          saved={draft.accepted === initial.accepted}
          busy={busy}
          onKeep={() => {
            setKeptPlace(place);
            onKeepManual(KEPT_AS_MANUAL);
          }}
        />
        {draft.accepted === null && keptPlace === place && <InlineNotice severity="info" title={T.kept} />}
      </div>
    </div>
  );
}
