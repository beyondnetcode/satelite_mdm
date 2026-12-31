import { Fragment, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { IconButton } from '../Button.tsx';
import { formatDateTime } from '../format.ts';
import { Icon } from '../Icon.tsx';
import { joinClasses } from '../join-classes.ts';
import { TABLE_STYLES } from '../table-styles.ts';
import { UI_TEXTS } from '../ui-texts.ts';

export type SortDirection = 'asc' | 'desc';

export interface TableSort<Column extends string> {
  readonly column: Column;
  readonly direction: SortDirection;
}

export interface TableColumn<Row, Column extends string> {
  readonly id: Column;
  readonly label: string;
  /** Cifras alineadas a la derecha (cantidades). */
  readonly align?: 'start' | 'end';
  /** Clases extra de la celda (p. ej. `whitespace-nowrap tabular-nums`). */
  readonly cellClassName?: string;
  readonly render: (row: Row) => ReactNode;
}

interface DataTableProps<Row, Column extends string> {
  /** Título de la tabla para el lector de pantalla (`caption`). */
  readonly caption: string;
  /** Nombre de la región desplazable. */
  readonly regionLabel: string;
  /** La primera columna: fija al desplazar en horizontal y con el enlace de la fila. */
  readonly keyColumn: { readonly id: Column; readonly label: string; readonly text: (row: Row) => string };
  readonly columns: ReadonlyArray<TableColumn<Row, Column>>;
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  /**
   * Destino de la fila: lo abre el enlace de la primera columna y, por comodidad, el clic en la fila. Sin él, la fila no
   * navega: la primera columna es texto y la fila no es clicable (datos que solo se leen).
   */
  readonly rowHref?: (row: Row) => string;
  /** `state` del historial al abrir una fila (p. ej. para que «Volver» conserve los filtros). */
  readonly rowState?: unknown;
  readonly sort: TableSort<Column> | null;
  /** El orden que se aplica cuando `sort` es `null`: lo marca el encabezado. */
  readonly defaultSort: TableSort<Column>;
  readonly onSort: (column: Column) => void;
  /**
   * Una acción por fila en la última columna, fija a la derecha para que se vea sin desplazar: `label` nombra la
   * columna para el lector de pantalla y `render` da el botón o el enlace de la fila (o nada, si no aplica).
   */
  readonly rowAction?: { readonly label: string; readonly render: (row: Row) => ReactNode };
  /**
   * Filas que se despliegan hacia abajo con un detalle (D-079). Con ella, el clic en la fila despliega o pliega su
   * detalle en lugar de abrir el destino, que sigue en el enlace de la primera columna. Un botón con chevron delante del
   * enlace es la vía de teclado y de lector de pantalla (`aria-expanded`, `aria-controls`). El detalle solo se pinta
   * desplegado.
   */
  readonly expansion?: RowExpansion<Row>;
  /**
   * Selección al modo de Google Drive (lista-detalle, R-17): con ella, el clic en la fila (fuera del enlace) la
   * selecciona en vez de abrir el destino, y recibe el enlace de la fila para devolverle el foco al cerrar el detalle.
   * El enlace de la primera columna sigue abriendo el destino, también con el teclado. No se combina con `expansion`,
   * que también usa el clic en la fila: con las dos, manda `expansion`.
   */
  readonly onSelectRow?: (row: Row, link: HTMLAnchorElement | null) => void;
  /** Clave de la fila seleccionada (`aria-current="true"`, contenedor `secondary-container`), o `null`. */
  readonly selectedKey?: string | null;
}

export interface RowExpansion<Row> {
  readonly isExpanded: (row: Row) => boolean;
  readonly onToggle: (row: Row) => void;
  /** Nombre del botón que despliega, p. ej. «Solicitudes del expediente SIL-00001». */
  readonly toggleLabel: (row: Row) => string;
  readonly render: (row: Row) => ReactNode;
}

/**
 * Tabla plana de M3 (`TABLE_STYLES`, UI-SIL-001 §4.7): sin caja ni radio, cabecera sin fondo con un divisor de 1 dp
 * debajo y un divisor bajo cada fila, también la última. Alturas de los tokens de componente (UI-SIL-001 §3.11), que
 * bajan con `data-density="compact"`: filas de una línea, de 48 dp (D-994 §4, densidad de Google Drive), y encabezado
 * de 48 dp que no se envuelve (UI-03): si las columnas no caben, la tabla se desplaza en horizontal. El enlace de la
 * fila mide 32 dp (≥ 24 px, WCAG 2.5.8) para caber con el divisor en la fila compacta de 40 dp, y el botón de orden
 * también (encabezado de 40 dp); la fila entera también abre el destino. Celdas y encabezados llevan las mismas clases
 * que el resto de tablas de la suite (`TABLE_STYLES.headerCell` y `TABLE_STYLES.cell`).
 */
const HEADER = TABLE_STYLES.headerCell;
const CELL = joinClasses('h-row-one-line', TABLE_STYLES.cell);
/**
 * Divisores de 1 dp. El de la cabecera es el borde SUPERIOR de cada fila del cuerpo, no el inferior de la fila de
 * cabecera (`TABLE_STYLES.headerRow`): con `border-collapse`, este último suma medio píxel al alto de la cabecera. La
 * última fila cierra con su borde inferior.
 */
const ROW_DIVIDERS = 'border-t border-outline-variant last:border-b';
/**
 * Primera columna fija al desplazar en horizontal, con su separador: el identificador siempre a la vista. Es opaca
 * para tapar lo que pasa por debajo (`OPAQUE`): `row-sticky-cell` pinta encima el tinte de `row-state`, y la fila se ve
 * de un solo tono; en la fila seleccionada, toma el `secondary-container` de la fila.
 */
const FIXED =
  'sticky left-0 z-10 border-r border-outline-variant ' +
  // Con la tabla desplazada a la derecha, una sombra junto a la columna fija marca lo que pasa por debajo de ella.
  'after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-3 after:bg-linear-to-r after:from-on-surface/16 ' +
  'after:to-transparent after:opacity-0 after:transition-opacity group-data-scrolled/tabla:after:opacity-100';

/**
 * Si la región ya no está al inicio (se desplazó a la derecha). El desplazamiento es un sistema externo: se sincroniza
 * con un efecto.
 */
function useScrolledFromStart(region: { readonly current: HTMLDivElement | null }): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const node = region.current;
    if (node === null) return undefined;
    const measure = (): void => setScrolled(node.scrollLeft > 0);
    measure();
    node.addEventListener('scroll', measure, { passive: true });
    return () => node.removeEventListener('scroll', measure);
  }, [region]);
  return scrolled;
}
/** La columna de la acción de la fila, fija a la derecha con su separador: 56 dp para un botón de icono. */
const FIXED_END = 'sticky right-0 z-10 w-14 border-l border-outline-variant px-1 text-center align-middle';
/** Fondo opaco de una celda fija: la superficie con el tinte de la fila o, si la fila está seleccionada, su contenedor. */
const OPAQUE = 'row-sticky-cell';
const SELECTED = 'bg-secondary-container text-on-secondary-container';
const fixedBackground = (selected: boolean): string => (selected ? 'bg-secondary-container' : OPAQUE);
/**
 * La fila de detalle de una fila desplegada: sin divisores (es parte de su fila y la superficie ya la separa; UI-06),
 * con el contenedor bajo de M3 y el contenido fijo a la izquierda para que se vea aunque la tabla se desplace en horizontal.
 */
const DETAIL_ROW = 'bg-surface-container-low';

/** Un dato que no se informó se deja vacío, con su nombre para el lector de pantalla. */
export function EmptyCell() {
  return (
    <>
      <span aria-hidden="true" className="text-on-surface-variant">
        —
      </span>
      <span className="sr-only">{UI_TEXTS.noValue}</span>
    </>
  );
}

/** Fecha y hora en una sola línea, en la región y la zona del navegador, sin partir y con cifras tabulares: la fila mide 48 dp (D-994 §4). */
export function DateTimeCell({ instant }: { readonly instant: string }) {
  return <span className="whitespace-nowrap tabular-nums">{formatDateTime(instant)}</span>;
}

function ariaSort<Column extends string>(column: Column, sort: TableSort<Column>): 'ascending' | 'descending' | 'none' {
  if (sort.column !== column) return 'none';
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

interface HeaderCellProps<Column extends string> {
  readonly column: Column;
  readonly label: string;
  readonly sort: TableSort<Column>;
  readonly onSort: (column: Column) => void;
  readonly className?: string | false;
  /** Sustituye por completo la clase de la celda de encabezado (tablas con su propia altura de fila). */
  readonly headerClassName?: string;
  /** Sustituye la clase del botón de ordenar. */
  readonly buttonClassName?: string;
  /** `false`: el botón se nombra por su texto visible, sin el «: ordenar» del `aria-label`. */
  readonly labelledForSort?: boolean;
  /** `end`: columna de cifras alineada a la derecha; la flecha va delante para que el texto acabe donde acaban las cifras. */
  readonly align?: 'start' | 'end';
}

/** 32 dp: cabe con el divisor en el encabezado compacto de 40 dp (D-994); ≥ 24 px de objetivo (WCAG 2.5.8). */
const SORT_BUTTON = 'group/orden state-layer -mx-2 inline-flex h-8 cursor-pointer items-center gap-1 rounded-xs px-2 text-left';

/**
 * Encabezado que ordena. En una columna sin ordenar, la flecha aparece tenue al pasar el puntero o al enfocar el botón:
 * indica que la columna se puede ordenar. Va en una caja de 18 dp, el mismo sitio que reservaba el marcador vacío, y se
 * pinta centrada encima con el tamaño de la flecha de la columna ordenada (`Icon` lleva `size-6`, que prevalece sobre
 * `size-4.5`): la columna no se ensancha. Es decorativa (`aria-hidden`); el orden lo dicen el nombre del botón y `aria-sort`.
 */
/** Celda de encabezado ordenable con `aria-sort`: la comparten `DataTable` y las tablas propias de cada sistema. */
export function SortableHeaderCell<Column extends string>(props: HeaderCellProps<Column>) {
  const { column, label, sort, onSort, className, headerClassName, buttonClassName, labelledForSort = true, align = 'start' } = props;
  const direction = ariaSort(column, sort);
  return (
    <th scope="col" aria-sort={direction} className={headerClassName ?? joinClasses(HEADER, align === 'end' && 'text-right', className)}>
      <button
        type="button"
        aria-label={labelledForSort ? `${label}: ordenar` : undefined}
        onClick={() => onSort(column)}
        className={joinClasses(buttonClassName ?? SORT_BUTTON, align === 'end' && 'flex-row-reverse')}
      >
        {label}
        {direction === 'none' ? (
          <span aria-hidden="true" className="inline-flex size-4.5 items-center justify-center">
            <Icon name="arrow_upward" className="opacity-0 transition-opacity group-hover/orden:opacity-38 group-focus-visible/orden:opacity-38" />
          </span>
        ) : (
          <Icon name={direction === 'ascending' ? 'arrow_upward' : 'arrow_downward'} className="size-4.5" />
        )}
      </button>
    </th>
  );
}

interface KeyCellContentProps<Row> {
  readonly row: Row;
  readonly text: string;
  /** Destino de la fila; sin él, la primera columna es texto (datos que solo se leen). */
  readonly href: string | undefined;
  readonly rowState: unknown;
  readonly expansion: RowExpansion<Row> | undefined;
  readonly expanded: boolean;
  /** `id` de la fila de detalle, para `aria-controls` del botón que despliega. */
  readonly detailId: string;
}

/**
 * Lo que va en la primera columna: el botón con chevron que despliega la fila (si la tabla despliega filas, D-079) y el
 * enlace de la fila o, sin destino, su texto.
 */
function KeyCellContent<Row>({ row, text, href, rowState, expansion, expanded, detailId }: KeyCellContentProps<Row>) {
  return (
    <span className="inline-flex items-center gap-1">
      {expansion !== undefined && (
        <IconButton
          aria-label={expansion.toggleLabel(row)}
          aria-expanded={expanded}
          aria-controls={expanded ? detailId : undefined}
          onClick={() => expansion.onToggle(row)}
          className="-my-1 -ml-2"
        >
          <Icon name={expanded ? 'expand_less' : 'expand_more'} />
        </IconButton>
      )}
      {href === undefined ? (
        <span className="inline-flex min-h-8 items-center text-body-medium-emphasized">{text}</span>
      ) : (
        <Link to={href} state={rowState} className="inline-flex min-h-8 items-center text-body-medium-emphasized text-primary underline-offset-2 hover:underline">
          {text}
        </Link>
      )}
    </span>
  );
}

/**
 * Tabla de datos plana: composición con tokens de M3 (M3 no especifica tabla, D-021, G-136) con las mismas clases que
 * el resto de tablas de la suite (`TABLE_STYLES`: sin caja ni radio, cabecera sin fondo con divisor). Encabezado de
 * 48 dp, filas de una línea de 48 dp (D-994 §4; tokens de componente con densidad) y primera columna fija. La fila
 * entera es clicable mediante un enlace real en la primera columna, que sirve a teclado y a lectores de pantalla. Cada
 * encabezado ordena por su columna; si no caben, se desplaza en horizontal y, desplazada, una sombra junto a la columna
 * fija marca lo que pasa por debajo.
 */
export function DataTable<Row, Column extends string>(props: DataTableProps<Row, Column>) {
  const { caption, regionLabel, keyColumn, columns, rows, rowKey, rowHref, rowState, sort, defaultSort, onSort, rowAction, expansion, onSelectRow, selectedKey = null } = props;
  const navigate = useNavigate();
  // Región desplazable: sin sombra en el borde derecho; la sombra va junto a la columna fija al desplazarse (`FIXED`).
  const region = useRef<HTMLDivElement>(null);
  const scrolled = useScrolledFromStart(region);
  const detailPrefix = useId();
  const effective = sort ?? defaultSort;
  const columnCount = columns.length + 1 + (rowAction === undefined ? 0 : 1);
  const selecting = expansion === undefined && onSelectRow !== undefined;
  // Un clic en un enlace o en un botón de la fila hace lo suyo; en el resto de la fila, la despliega, la selecciona o abre
  // su destino. `Element` y no `HTMLElement`: el clic sobre el icono de un botón llega desde su `<svg>`, que no es HTML.
  const openRow = (event: MouseEvent<HTMLTableRowElement>, row: Row): void => {
    if (event.target instanceof Element && event.target.closest('a, button, [role="tooltip"]') !== null) return;
    if (expansion !== undefined) expansion.onToggle(row);
    else if (onSelectRow !== undefined) onSelectRow(row, event.currentTarget.querySelector('a'));
    else if (rowHref !== undefined) void navigate(rowHref(row), { state: rowState });
  };
  return (
    <div className="relative">
      {/* Región desplazable con foco de teclado: las flechas la mueven cuando la tabla no cabe (WCAG 2.1.1). */}
      <div
        ref={region}
        role="region"
        aria-label={regionLabel}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- una región que se desplaza debe poder enfocarse para moverla con el teclado (axe scrollable-region-focusable)
        tabIndex={0}
        data-scrolled={scrolled ? '' : undefined}
        className="group/tabla focus-ring-inset overflow-x-auto"
      >
        <table className={TABLE_STYLES.table}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            {/* Sin `TABLE_STYLES.headerRow`: el divisor bajo la cabecera es el borde superior de cada fila (`ROW_DIVIDERS`). */}
            <tr>
              <SortableHeaderCell column={keyColumn.id} label={keyColumn.label} sort={effective} onSort={onSort} className={joinClasses(FIXED, OPAQUE)} />
              {columns.map((column) => (
                <SortableHeaderCell key={column.id} column={column.id} label={column.label} sort={effective} onSort={onSort} align={column.align ?? 'start'} />
              ))}
              {rowAction !== undefined && (
                <th scope="col" className={joinClasses('h-table-header text-title-small', FIXED_END, OPAQUE)}>
                  <span className="sr-only">{rowAction.label}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = rowKey(row);
              const detailId = `${detailPrefix}-detalle-${key}`;
              const expanded = expansion?.isExpanded(row) === true;
              const selected = selecting && key === selectedKey;
              return (
                <Fragment key={key}>
                  {/* El enlace de la primera columna es la vía para teclado y lector de pantalla; el clic en la fila es solo una comodidad del puntero. */}
                  <tr
                    onClick={(event) => openRow(event, row)}
                    data-expanded={expansion === undefined ? undefined : String(expanded)}
                    // La elegida se anuncia con `aria-current`: `aria-selected` no es válido en la fila de una `table` (solo en
                    // `grid`/`treegrid`) y el lector no lo lee. Las demás no llevan el atributo (`false` no aporta nada).
                    {...(selected ? { 'aria-current': 'true' as const } : {})}
                    // `row-state`: capa de estado sobre toda la fila, también sobre la celda fija, y anillo de foco hacia dentro (UI-SIL-001 §3.9);
                    // la seleccionada, en `secondary-container` (UI-SIL-001 §4.7).
                    className={joinClasses(
                      ROW_DIVIDERS,
                      'row-state',
                      (rowHref !== undefined || expansion !== undefined || selecting) && 'cursor-pointer',
                      selected && SELECTED,
                    )}
                  >
                    <td className={joinClasses(CELL, FIXED, fixedBackground(selected), 'whitespace-nowrap tabular-nums')}>
                      <KeyCellContent row={row} text={keyColumn.text(row)} href={rowHref?.(row)} rowState={rowState} expansion={expansion} expanded={expanded} detailId={detailId} />
                    </td>
                    {columns.map((column) => (
                      <td key={column.id} className={joinClasses(CELL, column.align === 'end' && TABLE_STYLES.cellNumeric, column.cellClassName)}>
                        {column.render(row)}
                      </td>
                    ))}
                    {rowAction !== undefined && (
                      <td className={joinClasses('h-row-one-line', FIXED_END, fixedBackground(selected))}>
                        {rowAction.render(row)}
                      </td>
                    )}
                  </tr>
                  {expansion !== undefined && expanded && (
                    <tr id={detailId} data-detail-row="" className={DETAIL_ROW}>
                      <td colSpan={columnCount} className="p-0">
                        <div className="sticky left-0 w-fit max-w-3xl px-4 py-3">{expansion.render(row)}</div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
