import type { ExternalReference, Party, PartyRelationship } from '@mdm/contracts';
import { DateTime, InlineNotice, LoadError, LoadingBar, Skeleton } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { isKnownActor } from '../../../domain/actor-label.ts';
import { deriveHistory, type HistoryEvent, type HistoryMoment } from '../../../domain/party-history.ts';
import type { RoleNames } from '../../common/field-messages.ts';
import { MdmIcon } from '../../common/MdmIcon.tsx';
import { referenceObject } from './ExternalReferencesPanel.tsx';
import { otherPartyText, relationshipSentence, useRelationshipKinds, type RelationshipKinds } from './RelationshipsPanel.tsx';
import { HISTORY_TEXTS as T, REFERENCE_TEXTS as R } from './texts.ts';

interface Props {
  readonly party: Party;
  readonly roleNames: RoleNames;
  readonly today: string;
}

/** Un instante con `<DateTime>` (región y zona del navegador, D-1072); una fecha civil de fin de vigencia, tal cual. */
function Moment({ moment }: { readonly moment: HistoryMoment }) {
  return moment.kind === 'instant' ? <DateTime instant={moment.value} /> : <>{T.onDate(moment.value)}</>;
}

/** « · por Ana Pérez», o nada si no consta quién: nunca un GUID (D-1072). */
function byText(who: string): string {
  return isKnownActor(who) ? ` · ${T.by(who)}` : '';
}

interface Describe {
  readonly party: Party;
  readonly roleNames: RoleNames;
  readonly kinds: RelationshipKinds;
}

/*
 * TODO(G-565): `actor` es el `sub` del usuario tal como lo guarda el contrato (`createdBy`, `closedBy`...); se muestra con
 * `useActorLabel` (tu nombre si fuiste tú, «otro usuario» si no; nunca el GUID). El nombre
 * completo se resolverá cuando UMS publique su directorio de usuarios; hasta entonces NO se copian nombres a la
 * bitácora de MDM (decisión O12). La ayuda visible está en `HISTORY_TEXTS.partialBody`.
 */
function describe(event: HistoryEvent, { party, roleNames, kinds }: Describe): { readonly text: string; readonly actor: string | null } {
  switch (event.kind) {
    case 'created':
      return { text: T.created, actor: event.actor };
    case 'updated':
      return { text: T.updated, actor: event.actor };
    case 'identifierExpired':
      return { text: T.identifierExpired(event.schemeCode, event.value), actor: null };
    case 'roleTerminated':
      return { text: T.roleTerminated(roleNames[event.roleTypeCode] ?? event.roleTypeCode), actor: null };
    case 'establishmentClosed':
      return { text: T.establishmentClosed(event.code), actor: event.actor };
    case 'relationshipEnded': {
      return { text: T.relationshipEnded(relationshipSentence(event.relationship, party.id, kinds), otherPartyText(event.relationship, party.id)), actor: null };
    }
    case 'referenceUnlinked': {
      const { reference } = event;
      const line = R.line(reference.systemCode, reference.systemInstance, reference.externalObjectType, reference.externalKey);
      return { text: `${T.referenceUnlinked(line)} (${referenceObject(reference, party.code, party.establishments)})`, actor: event.actor };
    }
  }
}

/** Clave estable de un evento de la línea de tiempo. */
function eventKey(event: HistoryEvent, index: number): string {
  return `${event.kind}-${event.at.value}-${index}`;
}

function Timeline({ party, events, ...rest }: Omit<Describe, 'party'> & { readonly party: Party; readonly events: readonly HistoryEvent[] }) {
  const actorName = useActorLabel();
  return (
    <ul aria-label={T.list(party.code)} className="flex flex-col">
      {events.map((event, index) => {
        const { text, actor } = describe(event, { party, ...rest });
        return (
          <li key={eventKey(event, index)} className="flex min-h-14 items-start gap-4 border-b border-outline-variant py-2 last:border-b-0">
            <MdmIcon name="history" className="mt-1 text-on-surface-variant" />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-body-medium text-on-surface break-words">{text}</span>
              <span className="text-body-small text-on-surface-variant tabular-nums"><Moment moment={event.at} />
                {actor === null ? '' : byText(actorName(actor))}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Sección «Historial» (UX-MDM-001 §5.4 y §6.4; UI-MDM-001 §3.3): línea de tiempo de solo lectura DERIVADA de lo que el
 * contrato deja ver — alta y última actualización (P-03), identificadores vencidos, roles terminados, establecimientos
 * cerrados, relaciones terminadas (R-01) y referencias desvinculadas (X-01) — con un aviso de que el historial
 * completo no está disponible (SU-MDM-11, G-565). No se inventan eventos.
 */
export function HistoryPanel(props: Props) {
  // `mdm-api` aún no sirve relaciones ni referencias (G-741): la línea de tiempo sale solo de la ficha.
  return useInPartyApiArea() ? (
    <div className="flex flex-col gap-4">
      <PartialNotice />
      <HistoryBody {...props} kinds={NO_KINDS} relationships={[]} references={[]} />
    </div>
  ) : (
    <FullHistory {...props} />
  );
}

const NO_KINDS: RelationshipKinds = new Map();

function PartialNotice() {
  return (
    <InlineNotice severity="info" title={T.partialTitle}>
      {T.partialBody}
    </InlineNotice>
  );
}

function FullHistory({ party, roleNames, today }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const relationships = useQuery(mdmQueries.relationships(gateway, role, party.id, false));
  const references = useQuery(mdmQueries.partyReferences(gateway, role, party.id));
  const kinds = useRelationshipKinds();
  const relationshipItems = relationships.data?.items ?? [];
  const failed = relationships.isError ? relationships : references.isError ? references : null;

  return (
    <div className="flex flex-col gap-4">
      <PartialNotice />
      {failed !== null && (
        // Sin una de las fuentes, la línea de tiempo no se presenta como completa.
        <LoadError subject={T.loadingSubject} error={failed.error} onRetry={() => void Promise.all([relationships.refetch(), references.refetch()])} />
      )}
      {failed === null && (relationships.isPending || references.isPending) && (
        <>
          <LoadingBar subject={T.loadingSubject} />
          <Skeleton className="h-14 w-full" />
        </>
      )}
      {relationships.data !== undefined && references.data !== undefined && (
        <HistoryBody party={party} roleNames={roleNames} kinds={kinds} today={today} relationships={relationshipItems} references={references.data.items} />
      )}
    </div>
  );
}

function HistoryBody({
  relationships,
  references,
  today,
  ...rest
}: Describe & { readonly today: string; readonly relationships: readonly PartyRelationship[]; readonly references: readonly ExternalReference[] }) {
  const actorName = useActorLabel();
  const events = deriveHistory(rest.party, relationships, references, today);
  const [only] = events;
  if (events.length === 1 && only?.kind === 'created') {
    const who = actorName(only.actor);
    return (
      <p className="text-body-medium text-on-surface-variant">
        {T.onlyCreated}
        <DateTime instant={rest.party.createdAt} />
        {isKnownActor(who) ? T.onlyCreatedBy(who) : '.'}
      </p>
    );
  }
  return <Timeline events={events} {...rest} />;
}
