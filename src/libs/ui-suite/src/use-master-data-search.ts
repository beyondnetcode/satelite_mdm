import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { foldSearchText } from '@suite/locale';
import type { SelectOption } from './Fields.tsx';
import { UI_TEXTS } from './ui-texts.ts';

/** Filas por página: con más resultados se pagina, y el total dice cuántos hay. */
export const SEARCH_PAGE_SIZE = 10;
/** Tamaños de página que se pueden elegir; el primero es el de partida. */
export const SEARCH_PAGE_SIZES = [SEARCH_PAGE_SIZE, 25, 50] as const;
/** Una columna con más valores distintos que estos no se ofrece como filtro: para eso está el buscador. */
const FILTER_MAX_VALUES = 40;

export const NAME_COLUMN = '\u0000nombre';
export interface Column {
  readonly id: string;
  readonly header: string;
}
export type Sort = {
  readonly column: string;
  readonly direction: 'ascending' | 'descending';
} | null;

/** «Nombre» y, después, cada atributo en el orden en que aparece por primera vez. */
function columnsOf(options: readonly SelectOption[]): readonly Column[] {
  const attributes: string[] = [];
  for (const option of options) for (const key of Object.keys(option.attributes ?? {})) if (!attributes.includes(key)) attributes.push(key);
  return [{ id: NAME_COLUMN, header: UI_TEXTS.masterSearch.nameColumn }, ...attributes.map((key) => ({ id: key, header: key }))];
}

export const valueOf = (option: SelectOption, column: string): string => (column === NAME_COLUMN ? option.name : (option.attributes?.[column] ?? ''));

const compareText = (a: string, b: string): number => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });

/** Las columnas con pocos valores distintos (Estado, País…) se ofrecen como filtro. */
function filterableColumns(options: readonly SelectOption[], columns: readonly Column[]) {
  const choosable = options.filter((option) => option.id !== '');
  return (
    columns
      .filter((column) => column.id !== NAME_COLUMN)
      .map((column) => ({
        column,
        values: [...new Set(choosable.map((option) => valueOf(option, column.id)).filter((value) => value !== ''))].sort(compareText),
      }))
      // Solo si los valores se repiten (Estado, País): una columna única por fila, como el RUC, no agrupa nada.
      .filter(({ values }) => values.length >= 2 && values.length <= FILTER_MAX_VALUES && values.length < choosable.length)
  );
}

interface Criteria {
  readonly text: string;
  readonly sort: Sort;
  readonly filters: Readonly<Record<string, string>>;
  /** Lo que el servidor ya encontró para el texto: cumple el texto aunque ninguna columna lo contenga. */
  readonly matchedIds: readonly string[] | undefined;
}

/**
 * ¿La opción cumple lo escrito (`searched`, ya plegado con `foldSearchText`)? Sin texto, sí; si el servidor ya la encontró
 * (`matchedIds`: por código, subpartida o IMO), también, sin volver a filtrarla; si no, alguno de sus `texts` lo contiene.
 */
export function matchesSearched(option: SelectOption, searched: string, matchedIds: readonly string[] | undefined, texts: readonly string[]): boolean {
  return searched === '' || matchedIds?.includes(option.id) === true || texts.some((text) => foldSearchText(text).includes(searched));
}

/** Las opciones que cumplen los filtros y el texto, en el orden pedido. */
function searchRows(options: readonly SelectOption[], columns: readonly Column[], { text, sort, filters, matchedIds }: Criteria): readonly SelectOption[] {
  const searched = foldSearchText(text);
  const found = options.filter(
    (option) =>
      option.id !== '' &&
      Object.entries(filters).every(([column, value]) => value === '' || valueOf(option, column) === value) &&
      matchesSearched(option, searched, matchedIds, columns.map((column) => valueOf(option, column.id))),
  );
  if (sort === null) return found;
  const sign = sort.direction === 'ascending' ? 1 : -1;
  return [...found].sort((a, b) => sign * compareText(valueOf(a, sort.column), valueOf(b, sort.column)));
}

/** Orden por columna: ascendente, descendente y, a la tercera, sin orden. */
function nextSort(previous: Sort, column: string): Sort {
  if (previous?.column !== column) return { column, direction: 'ascending' };
  return previous.direction === 'ascending' ? { column, direction: 'descending' } : null;
}

interface Options {
  readonly options: readonly SelectOption[];
  /** El id elegido hoy: arranca resaltado y su página es la primera que se ve. */
  readonly chosen: string;
  /** Id de la tabla: el de cada fila es `<tableId>-<id>`. */
  readonly tableId: string;
  readonly onSelect: (option: SelectOption) => void;
  readonly onTextChange?: ((text: string) => void) | undefined;
  /** Los ids que el servidor ya encontró para el texto (`matchedIds` del campo). */
  readonly matchedIds?: readonly string[] | undefined;
}

/** Paginación sobre las filas encontradas: la página vigente acotada y la fila activa que la sigue. */
function usePaging(rows: readonly SelectOption[], initialPage: number, setActiveId: (id: string) => void) {
  const [pageSize, setPageSize] = useState<number>(SEARCH_PAGE_SIZE);
  const [page, setPage] = useState(initialPage);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);

  function goTo(index: number): void {
    const target = rows[Math.min(Math.max(index, 0), rows.length - 1)];
    if (target === undefined) return;
    setActiveId(target.id);
    setPage(Math.floor(rows.indexOf(target) / pageSize));
  }

  function changePage(next: number): void {
    const target = Math.min(Math.max(next, 0), pages - 1);
    setPage(target);
    const first = rows[target * pageSize];
    if (first !== undefined) setActiveId(first.id);
  }

  return { pageSize, setPageSize, setPage, pages, current, shown: rows.slice(current * pageSize, (current + 1) * pageSize), goTo, changePage };
}

/**
 * Estado de la búsqueda ampliada: texto, filtros por columna, orden, páginas y fila activa, y las teclas del buscador
 * (↑/↓, Re Pág/Av Pág e Intro). Busca sobre la lista que el campo ya tiene (no consulta al servidor).
 */
export function useMasterDataSearch({ options, chosen, tableId, onSelect, onTextChange, matchedIds }: Options) {
  const columns = useMemo(() => columnsOf(options), [options]);
  const [text, setText] = useState('');
  const [sort, setSort] = useState<Sort>(null);
  /** Valor elegido por columna; sin entrada (o vacío) es «todos». */
  const [filters, setFilters] = useState<Readonly<Record<string, string>>>({});
  const [activeId, setActiveId] = useState(chosen);

  const filterable = useMemo(() => filterableColumns(options, columns), [options, columns]);
  const rows = useMemo(() => searchRows(options, columns, { text, sort, filters, matchedIds }), [options, columns, text, sort, filters, matchedIds]);
  // La página con la opción elegida es la primera que se ve.
  const [initialPage] = useState(() =>
    Math.max(0, Math.floor(options.filter((option) => option.id !== '').findIndex((option) => option.id === chosen) / SEARCH_PAGE_SIZE)),
  );
  const paging = usePaging(rows, initialPage, setActiveId);
  const active = rows.find((row) => row.id === activeId);

  // La fila activa (↑/↓) se mantiene a la vista.
  useEffect(() => {
    const row = document.getElementById(`${tableId}-${activeId}`);
    if (row !== null && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
  }, [activeId, tableId]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    const index = active === undefined ? -1 : rows.indexOf(active);
    if (event.key === 'ArrowDown') paging.goTo(index + 1);
    else if (event.key === 'ArrowUp') paging.goTo(index < 0 ? 0 : index - 1);
    else if (event.key === 'PageDown') paging.changePage(paging.current + 1);
    else if (event.key === 'PageUp') paging.changePage(paging.current - 1);
    else if (event.key === 'Enter') {
      if (active !== undefined) onSelect(active);
    } else return;
    event.preventDefault();
  }

  return {
    columns,
    text,
    write: (next: string): void => {
      setText(next);
      paging.setPage(0);
      onTextChange?.(next);
    },
    sort,
    sortBy: (column: string): void => {
      setSort((previous) => nextSort(previous, column));
      paging.setPage(0);
    },
    filters,
    filterable,
    filtering: Object.values(filters).some((value) => value !== ''),
    filterBy: (column: string, value: string): void => {
      setFilters((previous) => ({ ...previous, [column]: value }));
      paging.setPage(0);
    },
    clearFilters: (): void => {
      setFilters({});
      paging.setPage(0);
    },
    pageSize: paging.pageSize,
    changePageSize: (size: number): void => {
      paging.setPageSize(size);
      paging.setPage(0);
    },
    rows,
    pages: paging.pages,
    current: paging.current,
    shown: paging.shown,
    activeId,
    setActiveId,
    active,
    changePage: paging.changePage,
    onKeyDown,
  };
}
