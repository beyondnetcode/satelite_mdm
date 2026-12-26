import type { PlaceCursorPage, PlaceStatus } from '@mdm/contracts';
import { Button, CardList, CollectionView, EmptyState, LoadError, ResultCount, Skeleton, TABLE_STYLES, useCollectionViewPreference, viewPreferenceKey, type CollectionColumn } from '@suite/ui';
import type { WindowSizeClass } from '@sil/ui-tokens';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmSession } from '../../../application/session-context.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { placePath } from '../../mdm-roots.ts';
import { useLevelLabel, useSchemeName } from './place-display.ts';
import { GEOGRAPHY_LIST_TEXTS as T, PLACE_STATUS_TEXTS } from './texts.ts';

/* Resultados de P-GEO-01 «Geografía»: tabla o tarjetas de lugares, «Cargar más» y su espera, error o vacío (G-1867). */

/** Se lee al pintar (no al importar): el texto sigue el idioma actual. */
function placeStatus(status: PlaceStatus): { readonly text: string; readonly tone: 'ready' | 'quiet' | 'outline'; readonly icon: 'check_circle' | 'pause' | 'history' } {
  if (status === 'Active') return { text: PLACE_STATUS_TEXTS.active, tone: 'ready', icon: 'check_circle' };
  if (status === 'Inactive') return { text: PLACE_STATUS_TEXTS.inactive, tone: 'quiet', icon: 'pause' };
  return { text: PLACE_STATUS_TEXTS.historical, tone: 'outline', icon: 'history' };
}

/** Cabeceras y celdas de las tablas de MDM (como P-MDM-01). */
const SECONDARY_LINE = 'block text-body-small text-on-surface-variant';
/** Separador de la jerarquía que trae el servidor: «Miraflores › Lima › Perú». */
const PATH_SEPARATOR = ' › ';

/** Los antecesores del lugar, sin repetir su propio nombre si la jerarquía lo trae primero: «Lima › Perú». */
function ancestorsOf(place: PlaceCursorPage['items'][number]): string {
  const parts = place.displayPath.split(PATH_SEPARATOR);
  return (parts[0] === place.officialName ? parts.slice(1) : parts).join(PATH_SEPARATOR);
}

/** Solo lo que no es lo normal habla: un lugar vigente no lleva etiqueta (UI-GEO §2, DV-GEO-08). */
function NotCurrentTag({ status }: { readonly status: PlaceStatus }) {
  return status === 'Active' ? null : <StatusTag {...placeStatus(status)} />;
}

interface ResultsProps {
  readonly result: UseInfiniteQueryResult<InfiniteData<PlaceCursorPage>> & { readonly data: InfiniteData<PlaceCursorPage> };
  readonly size: WindowSizeClass;
}

function PlaceCards({ items, levelLabel, schemeName }: { readonly items: PlaceCursorPage['items']; readonly levelLabel: (countryCode: string, level: number | null) => string; readonly schemeName: (code: string) => string }) {
  return (
    <CardList
      label={T.resultsCaption}
      rows={items}
      rowKey={(place) => place.id}
      rowHref={(place) => placePath(place.id)}
      title={(place) => place.officialName}
      body={(place) => (
        <>
          <span className="text-body-medium text-on-surface-variant">
            {levelLabel(place.countryCode, place.level)}
            {place.canonicalCode !== null && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="sr-only">, </span>
                <span translate="no" className="tabular-nums">{place.canonicalCode.value}</span> ({schemeName(place.canonicalCode.schemeCode)})
              </>
            )}
          </span>
          {ancestorsOf(place) !== '' && <span className={SECONDARY_LINE}>{ancestorsOf(place)}</span>}
          {place.matchedName !== null && <span className={SECONDARY_LINE}>{T.matched(place.matchedName)}</span>}
          {place.status !== 'Active' && <span><NotCurrentTag status={place.status} /></span>}
        </>
      )}
    />
  );
}

/** Lista de lugares sobre `CollectionView` (G-1578); en `medium` el nivel se oculta por omisión y abre la línea de antecesores. */
function PlaceTable({
  items,
  full,
  levelLabel,
  schemeName,
  summary,
}: {
  readonly items: PlaceCursorPage['items'];
  readonly full: boolean;
  readonly levelLabel: (countryCode: string, level: number | null) => string;
  readonly schemeName: (code: string) => string;
  readonly summary: string;
}) {
  const session = useMdmSession();
  type Place = PlaceCursorPage['items'][number];
  const columns: ReadonlyArray<CollectionColumn<Place>> = [
    {
      id: 'place',
      label: T.placeColumn,
      required: true,
      cellClassName: 'py-2',
      render: (place) => {
        // Sin la columna Nivel (`medium`), el nivel abre la línea de antecesores.
        const secondary = (full ? [ancestorsOf(place)] : [levelLabel(place.countryCode, place.level), ancestorsOf(place)]).filter((part) => part !== '').join(PATH_SEPARATOR);
        return (
          <>
            <span className="flex flex-wrap items-center gap-x-2">
              <Link className={TABLE_STYLES.rowLink} to={placePath(place.id)}>
                {place.officialName}
              </Link>
              <NotCurrentTag status={place.status} />
            </span>
            {secondary !== '' && <span className={SECONDARY_LINE}>{secondary}</span>}
            {place.matchedName !== null && <span className={SECONDARY_LINE}>{T.matched(place.matchedName)}</span>}
          </>
        );
      },
    },
    { id: 'level', label: T.levelColumn, primary: true, cellClassName: 'py-2', render: (place) => levelLabel(place.countryCode, place.level) },
    {
      id: 'officialCode',
      label: T.officialCodeColumn,
      primary: true,
      cellClassName: 'py-2',
      render: (place) => (
        <>
          {place.canonicalCode === null ? (
            '—'
          ) : (
            <span translate="no" className="tabular-nums">
              {place.canonicalCode.value}
            </span>
          )}
          {place.canonicalCode !== null && <span className={SECONDARY_LINE}>{schemeName(place.canonicalCode.schemeCode)}</span>}
        </>
      ),
    },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.geografia', session.userId), columns, defaultHidden: full ? [] : ['level'] });
  return (
    <CollectionView
      label={T.resultsCaption}
      description={T.statusNote}
      rows={items}
      rowKey={(place) => place.id}
      columns={columns}
      preference={preference}
      rowHeader
      rowClassName={TABLE_STYLES.rowTwoLines}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
    />
  );
}

function Results({ result, size }: ResultsProps) {
  const items = result.data.pages.flatMap((page) => page.items);
  const levelLabel = useLevelLabel(items.map((place) => place.countryCode));
  const schemeName = useSchemeName();
  if (items.length === 0) return <EmptyState icon="search" title={T.placesNone} announce />;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.shown(items.length, result.hasNextPage);
  return (
    <div className="flex flex-col gap-3">
      {size === 'compact' ? (
        <>
          <ResultCount>{summary}</ResultCount>
          <PlaceCards items={items} levelLabel={levelLabel} schemeName={schemeName} />
        </>
      ) : (
        <PlaceTable items={items} full={size !== 'medium'} levelLabel={levelLabel} schemeName={schemeName} summary={summary} />
      )}
      {result.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>
            {result.isFetchingNextPage ? T.loading : T.loadMore}
          </Button>
        </div>
      )}
    </div>
  );
}

export function PlaceResults({
  idle,
  noCountries,
  result,
  size,
  onRetry,
}: {
  /** Sin filtros aplicados: no se consultó y la lista invita a filtrar. */
  readonly idle: boolean;
  /** No hay países registrados: sin ellos tampoco hay lugares que buscar. */
  readonly noCountries: boolean;
  readonly result: UseInfiniteQueryResult<InfiniteData<PlaceCursorPage>>;
  readonly size: WindowSizeClass;
  readonly onRetry: () => void;
}) {
  if (idle && noCountries) return <EmptyState icon="public" title={T.countryNoneRegistered} />;
  if (idle) return <EmptyState icon="search" title={T.placesIdleTitle}>{T.placesIdleHelp}</EmptyState>;
  if (result.isError) return <LoadError subject={T.placesSubject} error={result.error} onRetry={onRetry} />;
  if (result.data === undefined) return <div className="flex flex-col gap-2" aria-hidden="true"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>;
  if (noCountries && result.data.pages.every((page) => page.items.length === 0)) return <EmptyState icon="public" title={T.countryNoneRegistered} />;
  return <Results result={{ ...result, data: result.data }} size={size} />;
}
