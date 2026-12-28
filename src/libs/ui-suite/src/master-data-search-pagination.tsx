import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { SEARCH_PAGE_SIZE, SEARCH_PAGE_SIZES } from './use-master-data-search.ts';
import { UI_TEXTS } from './ui-texts.ts';

/* El pie de la tabla de la búsqueda ampliada (`MasterDataSearchDialog.tsx`): solo presentación. */

/** Los números de página a mostrar: la primera, la última y las vecinas de la actual; «gap» donde se salta. */
function pageItems(current: number, pages: number): ReadonlyArray<number | 'gap'> {
  const wanted = new Set([0, pages - 1, current - 1, current, current + 1].filter((page) => page >= 0 && page < pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const items: Array<number | 'gap'> = [];
  sorted.forEach((page, index) => {
    const previous = sorted[index - 1];
    if (previous !== undefined && page - previous > 1) items.push('gap');
    items.push(page);
  });
  return items;
}

interface PaginationProps {
  readonly compact: boolean;
  /** El «1–10 de 72» (o por qué no hay resultados). */
  readonly text: string;
  /** Opciones del maestro: con pocas no se ofrece cambiar las filas por página. */
  readonly total: number;
  readonly current: number;
  readonly pages: number;
  readonly pageSize: number;
  readonly onPageSize: (size: number) => void;
  readonly onPage: (page: number) => void;
}

/** El pie de la tabla: el total y, solo si hay más de una página, las filas por página y los números de página. */
export function Pagination({ compact, text, total, current, pages, pageSize, onPageSize, onPage }: PaginationProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex items-center gap-4">
        <p role="status" className="text-body-medium text-on-surface-variant">
          {text}
        </p>
        {total > SEARCH_PAGE_SIZE && (
          <label className="flex items-center gap-2 text-body-small text-on-surface-variant">
            {UI_TEXTS.pagination.rows}
            <select
              aria-label={UI_TEXTS.pagination.rowsPerPage}
              value={pageSize}
              onChange={(event) => onPageSize(Number(event.target.value))}
              className="min-h-8 cursor-pointer rounded-xs border border-outline bg-surface px-2 text-body-medium text-on-surface"
            >
              {SEARCH_PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {pages > 1 && (
        <nav aria-label={UI_TEXTS.pagination.pages} className="flex items-center gap-1">
          <IconButton aria-label={UI_TEXTS.pagination.previous} aria-disabled={current === 0} onClick={() => onPage(current - 1)}>
            <Icon name="navigate_before" />
          </IconButton>
          {compact && (
            <span className="px-2 text-body-medium text-on-surface-variant">
              Página {current + 1} de {pages}
            </span>
          )}
          {!compact &&
            pageItems(current, pages).map((item, index) =>
              item === 'gap' ? (
                <span key={`gap-${index}`} aria-hidden="true" className="px-1 text-on-surface-variant">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  aria-label={UI_TEXTS.pagination.page(item + 1)}
                  aria-current={item === current ? 'page' : undefined}
                  onClick={() => onPage(item)}
                  className={joinClasses(
                    'state-layer inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-label-large',
                    item === current ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface',
                  )}
                >
                  {item + 1}
                </button>
              ),
            )}
          <IconButton aria-label={UI_TEXTS.pagination.next} aria-disabled={current >= pages - 1} onClick={() => onPage(current + 1)}>
            <Icon name="navigate_next" />
          </IconButton>
        </nav>
      )}
    </div>
  );
}
