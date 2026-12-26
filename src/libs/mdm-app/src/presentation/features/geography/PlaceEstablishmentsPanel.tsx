import type { PlaceEstablishment, PlaceEstablishmentPage, PlaceEstablishmentStatus } from '@mdm/contracts';
import { EmptyState, Button, LoadError, Skeleton } from '@suite/ui';
import { useInfiniteQuery, type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { organizationPath } from '../../mdm-roots.ts';
import { PLACE_ESTABLISHMENTS_TEXTS as T } from './texts.ts';

/** Sedes por página: una página corta basta para reconocer el uso; «Cargar más» pide el resto (G-773, ADR-0261). */
const PAGE_LIMIT = 20;

const STATUS = (): Readonly<Record<PlaceEstablishmentStatus, { readonly tone: 'ready' | 'quiet' | 'outline'; readonly icon: 'check_circle' | 'pause' | 'cancel'; readonly text: string }>> => ({
  active: { tone: 'ready', icon: 'check_circle', text: T.active },
  inactive: { tone: 'quiet', icon: 'pause', text: T.inactive },
  closed: { tone: 'outline', icon: 'cancel', text: T.closed },
});

function EstablishmentRow({ item, showPlace }: { readonly item: PlaceEstablishment; readonly showPlace: boolean }) {
  const status = STATUS()[item.status];
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="flex min-w-0 flex-col">
        <Link className="text-body-medium-emphasized text-primary underline-offset-4 hover:underline" to={`${organizationPath(item.partyId)}?seccion=establecimientos`}>
          {item.name}
        </Link>
        <span className="text-body-small text-on-surface-variant">
          {item.partyName}
          {showPlace ? ` · ${item.placeName}` : ''}
        </span>
      </div>
      <StatusTag tone={status.tone} icon={status.icon} text={status.text} />
    </li>
  );
}

/**
 * «Sedes que usan este lugar» (observación 16 del inventario, P-25): antes de corregir o desactivar un lugar, quién
 * depende de él. Una sede guarda el lugar del nivel de dirección; un departamento «lo usa» a través de sus distritos,
 * por eso se muestra también el lugar exacto cuando difiere del consultado. Paginada por cursor, sin total.
 */
export function PlaceEstablishmentsPanel({ placeId, placeName }: { readonly placeId: string; readonly placeName: string }) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const result = useInfiniteQuery({
    queryKey: ['mdm', session.role, 'geo', 'place', placeId, 'establishments'],
    queryFn: ({ pageParam, signal }) => gateway.listEstablishmentsByPlace(placeId, { limit: PAGE_LIMIT, cursor: pageParam }, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor : undefined),
  });

  return (
    <section aria-labelledby="place-establishments-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <h2 id="place-establishments-heading" className="text-title-large">{T.heading}</h2>
      <p className="text-body-medium text-on-surface-variant">{T.intro(placeName)}</p>
      <PanelBody result={result} placeId={placeId} />
    </section>
  );
}

function PanelBody({ result, placeId }: { readonly result: UseInfiniteQueryResult<InfiniteData<PlaceEstablishmentPage>>; readonly placeId: string }) {
  if (result.isError) return <LoadError subject={T.subject} error={result.error} onRetry={() => void result.refetch()} />;
  if (result.data === undefined) return <div className="flex flex-col gap-2" aria-hidden="true"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>;
  const items = result.data.pages.flatMap((page) => page.items);
  if (items.length === 0) return <EmptyState placement="sheet" icon="info" title={T.empty} />;
  return (
    <>
      <ul className="divide-y divide-outline-variant">
        {items.map((item) => (
          <EstablishmentRow key={item.establishmentId} item={item} showPlace={item.placeId !== placeId} />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-body-small text-on-surface-variant">{T.shown(items.length, result.hasNextPage)}</p>
        {result.hasNextPage && (
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>
            {result.isFetchingNextPage ? T.loading : T.loadMore}
          </Button>
        )}
      </div>
    </>
  );
}
