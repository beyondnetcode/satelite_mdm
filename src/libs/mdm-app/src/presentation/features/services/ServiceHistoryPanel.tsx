import type { Service } from '@mdm/contracts';
import { Button, DateTime, LoadError, LoadingBar, Skeleton } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useActorLabel } from '../../../application/session-context.ts';
import { serviceQueries, useServiceGateway } from '../../../application/service-queries.ts';
import { isKnownActor } from '../../../domain/actor-label.ts';
import { MdmIcon } from '../../common/MdmIcon.tsx';
import { HISTORY_TEXTS as T, eventText } from './texts.ts';

interface PageProps {
  readonly serviceId: string;
  readonly cursor: string | null;
  /** Solo la última página cargada ofrece «Cargar más». */
  readonly last: boolean;
  readonly onMore: (cursor: string) => void;
}

/** « · por Ana Pérez», o nada si no consta quién: nunca un GUID (D-1072). */
function actorSuffix(who: string): string {
  return isKnownActor(who) ? ` · ${T.by(who)}` : '';
}

function HistoryPage({ serviceId, cursor, last, onMore }: PageProps) {
  const actorName = useActorLabel();
  const { gateway, role } = useServiceGateway();
  const page = useQuery(serviceQueries.history(gateway, role, serviceId, cursor));
  if (page.isPending)
    return (
      <li className="py-2">
        <LoadingBar subject={T.loading} />
        <Skeleton className="h-14 w-full" />
      </li>
    );
  if (page.isError)
    return (
      <li className="py-2">
        <LoadError subject={T.loading} error={page.error} onRetry={() => void page.refetch()} />
      </li>
    );
  const { items, nextCursor, hasMore } = page.data;
  return (
    <>
      {items.map((entry) => (
        <li key={entry.version} className="flex min-h-14 items-start gap-4 border-b border-outline-variant py-2">
          <MdmIcon name="history" className="mt-1 text-on-surface-variant" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-body-medium break-words">{eventText(entry.eventType, entry.usageKind)}</span>
            <span className="text-body-small text-on-surface-variant">
              <DateTime instant={entry.occurredAt} />
              {actorSuffix(actorName(entry.actor))}
            </span>
            {entry.reason !== null && <span className="text-body-small text-on-surface-variant">{T.reason(entry.reason)}</span>}
            {entry.comment !== null && <span className="text-body-small text-on-surface-variant">{T.comment(entry.comment)}</span>}
          </div>
        </li>
      ))}
      {last && hasMore && nextCursor !== null && (
        <li className="list-none pt-3">
          <Button variant="tonal" onClick={() => onMore(nextCursor)}>
            {T.loadMore}
          </Button>
        </li>
      )}
    </>
  );
}

/**
 * Pestaña «Historial» (UI-MDM-003 §3): línea de tiempo de S-21, de lo más reciente a lo más antiguo, con «Cargar más»
 * por cursor (ADR-0261). Texto por `eventType`; uno desconocido es «Cambio en el servicio» (enumeración abierta).
 */
export function ServiceHistoryPanel({ service }: { readonly service: Service }) {
  const [cursors, setCursors] = useState<ReadonlyArray<string | null>>([null]);
  return (
    <ul aria-label={T.list(service.code)} className="flex flex-col">
      {cursors.map((cursor, index) => (
        <HistoryPage
          key={cursor ?? 'first'}
          serviceId={service.id}
          cursor={cursor}
          last={index === cursors.length - 1}
          onMore={(next) => setCursors((previous) => [...previous, next])}
        />
      ))}
    </ul>
  );
}
