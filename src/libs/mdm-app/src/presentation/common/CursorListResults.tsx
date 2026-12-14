import { hasProblemCode, problemFrom } from '@mdm/contracts';
import { Button, EmptyState, InlineNotice, LoadError, LoadingBar, ResultCount, SkeletonRows } from '@suite/ui';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { problemText } from './problem-text.ts';

/** Los textos de una lista por cursor: cada catálogo los tiene en su `texts.ts`. */
export interface CursorListTexts {
  readonly idle: string;
  readonly serverFilterRequired: string;
  readonly loadSubject: string;
  readonly loadingSubject: string;
  readonly none: string;
  readonly clear: string;
  readonly loading: string;
  readonly loadMore: string;
  readonly shown: (count: number, more: boolean) => string;
}

interface Props<Page extends { readonly items: readonly unknown[] }> {
  /** La búsqueda no alcanza para consultar (ADR-0283): sin nada aplicado, el vacío inicial; con algo aplicado, qué falta. */
  readonly needsFilter: boolean;
  readonly applied: boolean;
  readonly result: UseInfiniteQueryResult<InfiniteData<Page>>;
  readonly compact: boolean;
  readonly texts: CursorListTexts;
  readonly onClear: () => void;
  /** Las tarjetas de `compact`. */
  readonly cards: (rows: ReadonlyArray<Page['items'][number]>) => ReactNode;
  /** La tabla desde `medium`, con el contador en su barra de resultados. */
  readonly table: (rows: ReadonlyArray<Page['items'][number]>, summary: string) => ReactNode;
}

/**
 * Resultados de una lista de MDM por cursor, exactamente uno de: vacío inicial, qué falta, error con reintento (el `403` con su
 * texto), cargando, sin resultados o la lista con «Cargar más». El contador va en la barra de resultados de la tabla o, en
 * `compact`, encima de las tarjetas (UI-SUITE-001 §4.2). Lo usan productos, naves y asociaciones portuarias; cada uno pone sus
 * tarjetas, su tabla y sus textos.
 */
export function CursorListResults<Page extends { readonly items: readonly unknown[] }>({ needsFilter, applied, result, compact, texts: T, onClear, cards, table }: Props<Page>) {
  if (needsFilter) {
    if (!applied) return <EmptyState icon="search" title={T.idle} />;
    return <InlineNotice severity="warning" announce title={T.serverFilterRequired} />;
  }
  if (result.isError) {
    if (hasProblemCode(result.error, 'validation.filter_required')) return <InlineNotice severity="warning" announce title={T.serverFilterRequired} />;
    if (problemFrom(result.error)?.status === 403) {
      const text = problemText(result.error);
      return (
        <InlineNotice severity="error" announce title={text.message}>
          {text.hint}
        </InlineNotice>
      );
    }
    return <LoadError subject={T.loadSubject} error={result.error} onRetry={() => void result.refetch()} />;
  }
  if (result.data === undefined) return <SkeletonRows count={3} rowClassName="h-14 w-full" />;
  const rows = result.data.pages.flatMap((page) => page.items);
  const summary = T.shown(rows.length, result.hasNextPage);
  let list: ReactNode;
  if (rows.length === 0) {
    list = (
      <EmptyState
        icon="search"
        title={T.none}
        action={
          <Button variant="outlined" onClick={onClear}>
            {T.clear}
          </Button>
        }
      />
    );
  } else if (compact) {
    list = (
      <>
        <ResultCount>{summary}</ResultCount>
        {cards(rows)}
      </>
    );
  } else {
    list = table(rows, summary);
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="h-1">{result.isFetching && <LoadingBar subject={T.loadingSubject} />}</div>
      {list}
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
