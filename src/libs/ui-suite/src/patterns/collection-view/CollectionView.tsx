import { Fragment, useId, type MouseEvent, type ReactNode } from 'react';
import { ActionMenu } from '../../ActionMenu.tsx';
import { Icon, type IconName } from '../../Icon.tsx';
import { joinClasses } from '../../join-classes.ts';
import type { MenuEntry } from '../../menu-entries.ts';
import { TABLE_STYLES } from '../../table-styles.ts';
import { useWindowSizeClass } from '../../use-window-size-class.ts';
import { TableRegion } from '../TableRegion.tsx';
import { contiguousGroups, GroupToggle, useCollapsedGroups, type CollectionRowGroups } from './row-groups.tsx';
import { COLLECTION_VIEW_MODES, type CollectionViewMode, type CollectionViewState } from './view-preference.ts';
import { localized } from '../../i18n.tsx';

/** Textos del selector de vista y del menú de columnas; los de omisión sirven a cualquier lista de la suite. */
export const COLLECTION_VIEW_TEXTS = localized({
  es: {
    viewGroup: 'Vista de la lista',
    views: { table: 'Tabla', gallery: 'Galería', compact: 'Compacta' },
    columns: 'Columnas',
    columnsMenu: 'Mostrar u ocultar columnas',
    requiredColumn: 'Siempre visible: identifica la fila',
    resetColumns: 'Restablecer columnas',
  },
  en: {
    viewGroup: 'List view',
    views: { table: 'Table', gallery: 'Gallery', compact: 'Compact' },
    columns: 'Columns',
    columnsMenu: 'Show or hide columns',
    requiredColumn: 'Always visible: identifies the row',
    resetColumns: 'Reset columns',
  },
});

const VIEW_ICON: Readonly<Record<CollectionViewMode, IconName>> = { table: 'table_rows', gallery: 'grid_view', compact: 'density_small' };

/** Una columna de la lista: la misma definición pinta la celda de la tabla y el dato de la tarjeta de la galería. */
export interface CollectionColumn<Row> {
  readonly id: string;
  readonly label: string;
  /**
   * El identificador de la fila: no se puede ocultar y es el titular de la tarjeta. Sin ninguna marcada, lo es la primera.
   * Si hay varias, el titular es la primera marcada.
   */
  readonly required?: boolean;
  /** Va en la tarjeta de la galería (la primera columna es siempre su titular). */
  readonly primary?: boolean;
  readonly render: (row: Row) => ReactNode;
  /** Clases extra de la celda (política de columna de `TABLE_STYLES`). */
  readonly cellClassName?: string;
  /**
   * Encabezado propio, ya como `<th>` (p. ej. `SortableHeaderCell`); sin él, el rótulo. `className` trae las clases que el `<th>`
   * debe sumar (las de la columna fija, con `stickyKeyColumn`).
   */
  readonly headerCell?: (className?: string) => ReactNode;
}

interface Props<Row> {
  /** Nombre de la tabla (`caption`), de la región desplazable y de la galería. */
  readonly label: string;
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  /** En orden; la primera es el identificador (su celda lleva el enlace o el botón de la fila). */
  readonly columns: ReadonlyArray<CollectionColumn<Row>>;
  /** La vista y las columnas guardadas (`useCollectionViewPreference`). */
  readonly preference: CollectionViewState;
  /** Acciones de la fila (menú «⋮»): última columna en la tabla y pie de la tarjeta en la galería. Nunca se ocultan. */
  readonly rowActions?: { readonly label: string; readonly render: (row: Row) => ReactNode } | undefined;
  /** Casilla de selección de la fila: primera celda de la tabla y esquina de la tarjeta. Nunca se oculta. */
  readonly rowSelection?: { readonly label: string; readonly render: (row: Row) => ReactNode } | undefined;
  /** Clases de la fila de la tabla (o una función de la fila); por omisión, una línea (48 dp, 40 dp en compacta). */
  readonly rowClassName?: string | ((row: Row) => string) | undefined;
  /**
   * Encabezado de fila (`<th scope="row">`), que el lector anuncia con cada dato: `true`, la celda del identificador; o el
   * `id` de otra columna (p. ej. el nombre, cuando el identificador es un código).
   */
  readonly rowHeader?: boolean | string | undefined;
  /**
   * Detalle desplegado de la fila (D-079): en la tabla, una fila más debajo que ocupa todo el ancho; en la galería, el pie
   * de la tarjeta. `null` si la fila no está desplegada.
   */
  readonly rowDetail?: { readonly render: (row: Row) => ReactNode; readonly id?: (row: Row) => string; readonly className?: string } | undefined;
  /**
   * Clic en la fila (fuera de sus enlaces, botones y campos), al modo de `DataTable`: abre su destino por comodidad o, en una
   * lista-detalle, la selecciona. Recibe el primer enlace de la fila, para devolverle el foco al cerrar el detalle. La vía de
   * teclado sigue siendo el enlace o el botón de la fila.
   */
  readonly onRowClick?: ((row: Row, link: HTMLAnchorElement | null) => void) | undefined;
  /** Clave de la fila seleccionada (`aria-current="true"` y `secondary-container`), o `null`. */
  readonly selectedRowKey?: string | null | undefined;
  /** El identificador queda fijo a la izquierda al desplazar la tabla en horizontal (tablas con muchas columnas). */
  readonly stickyKeyColumn?: boolean | undefined;
  /** Clases extra del contenedor de la tabla (p. ej. `@container` para ocultar columnas por el ancho de la tabla). */
  readonly regionClassName?: string | undefined;
  /** Nota para el lector sobre cómo leer la tabla (p. ej. qué significa una etiqueta): `aria-describedby` de la tabla. */
  readonly description?: string | undefined;
  /** Contenido antes de las tarjetas o de la tabla, en la misma fila que el selector (p. ej. el recuento). */
  readonly toolbarStart?: ReactNode | undefined;
  /** Agrupa las filas seguidas que comparten clave bajo una cabecera plegable (tabla y galería). */
  readonly rowGroups?: CollectionRowGroups<Row> | undefined;
  readonly texts?: typeof COLLECTION_VIEW_TEXTS;
}

const rowClassOf = <Row,>(rowClassName: Props<Row>['rowClassName'], row: Row): string => (typeof rowClassName === 'function' ? rowClassName(row) : (rowClassName ?? TABLE_STYLES.rowOneLine));

/** Lo que ya atiende su propio clic: el de la fila no lo repite. */
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="menu"], [role="menuitem"], [role="dialog"]';

/**
 * El clic de la fila (o de la tarjeta): solo si no cayó en algo interactivo de dentro ni es una selección de texto. Devuelve el
 * primer enlace de la fila, para quien deba devolverle el foco.
 */
function rowClickHandler<Row>(row: Row, onRowClick: Props<Row>['onRowClick']): ((event: MouseEvent<HTMLElement>) => void) | undefined {
  if (onRowClick === undefined) return undefined;
  return (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest(INTERACTIVE) !== null) return;
    if ((globalThis.getSelection()?.toString() ?? '') !== '') return;
    onRowClick(row, event.currentTarget.querySelector('a'));
  };
}

/** Celda del identificador fija a la izquierda, opaca para tapar lo que se desplaza debajo (`row-sticky-cell`). */
const STICKY_KEY = 'sticky left-0 z-10 border-r border-outline-variant row-sticky-cell';
const STICKY_KEY_HEADER = 'sticky left-0 z-10 border-r border-outline-variant bg-surface';
const SELECTED_ROW = 'bg-secondary-container text-on-secondary-container';

/** La primera columna es obligatoria aunque no lo declare: sin ella la fila no se identifica. */
/** El identificador: la primera columna marcada `required`, o la primera si ninguna lo está. */
const keyIndexOf = <Row,>(columns: ReadonlyArray<CollectionColumn<Row>>): number => Math.max(0, columns.findIndex((column) => column.required === true));

/** Obligatoria: la marcada o, si ninguna lo está, la primera. Sin ella la fila no se identifica. */
const isRequired = <Row,>(column: CollectionColumn<Row>, index: number, columns: ReadonlyArray<CollectionColumn<Row>>): boolean => column.required === true || index === keyIndexOf(columns);

/** Botones segmentados de M3 (selección única): cada segmento con icono y rótulo, el elegido con `aria-pressed`. */
function ViewSwitcher({ view, onChange, texts }: { readonly view: CollectionViewMode; readonly onChange: (view: CollectionViewMode) => void; readonly texts: typeof COLLECTION_VIEW_TEXTS }) {
  return (
    <div role="group" aria-label={texts.viewGroup} className="inline-flex h-10 divide-x divide-outline overflow-hidden rounded-full border border-outline">
      {COLLECTION_VIEW_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={view === mode}
          onClick={() => onChange(mode)}
          className="state-layer target-48 inline-flex cursor-pointer items-center gap-2 px-3 text-label-large text-on-surface aria-pressed:bg-secondary-container aria-pressed:text-on-secondary-container"
        >
          <Icon name={view === mode ? 'check' : VIEW_ICON[mode]} className="size-4.5" />
          {texts.views[mode]}
        </button>
      ))}
    </div>
  );
}

/** Menú «Columnas»: casillas para mostrar u ocultar; las obligatorias se ven marcadas y deshabilitadas, con su motivo. */
function ColumnsMenu<Row>({ columns, preference, texts }: { readonly columns: ReadonlyArray<CollectionColumn<Row>>; readonly preference: CollectionViewState; readonly texts: typeof COLLECTION_VIEW_TEXTS }) {
  const items: MenuEntry[] = [
    { type: 'section', id: 'seccion-columnas', label: texts.columns },
    ...columns.map((column, index) =>
      isRequired(column, index, columns)
        ? { id: `columna-${column.id}`, label: column.label, type: 'checkbox' as const, checked: true, disabled: true, reason: texts.requiredColumn, onSelect: () => undefined }
        : { id: `columna-${column.id}`, label: column.label, type: 'checkbox' as const, checked: !preference.hidden.includes(column.id), onSelect: () => preference.toggleColumn(column.id) },
    ),
    { type: 'divider', id: 'separador-restablecer' },
    { id: 'restablecer-columnas', label: texts.resetColumns, icon: 'undo', onSelect: preference.resetColumns },
  ];
  return <ActionMenu label={texts.columnsMenu} menuLabel={texts.columns} icon="view_column" items={items} />;
}

type TableProps<Row> = Omit<Props<Row>, 'preference' | 'texts' | 'toolbarStart'> & { readonly compact: boolean };

/** Las columnas que ocupa una fila entera: las de datos, la de selección y la de acciones. */
const spanOf = <Row,>({ columns, rowActions, rowSelection }: Pick<TableProps<Row>, 'columns' | 'rowActions' | 'rowSelection'>): number =>
  columns.length + (rowActions === undefined ? 0 : 1) + (rowSelection === undefined ? 0 : 1);

function TableHead<Row>({ columns, rowActions, rowSelection, stickyKeyColumn }: Pick<TableProps<Row>, 'columns' | 'rowActions' | 'rowSelection' | 'stickyKeyColumn'>) {
  const keyIndex = stickyKeyColumn === true ? keyIndexOf(columns) : -1;
  return (
    <thead>
      <tr className={TABLE_STYLES.headerRow}>
        {rowSelection !== undefined && (
          <th scope="col" className={joinClasses(TABLE_STYLES.headerCell, 'w-14')}>
            <span className="sr-only">{rowSelection.label}</span>
          </th>
        )}
        {columns.map((column, index) => (
          <Fragment key={column.id}>
            {column.headerCell?.(index === keyIndex ? STICKY_KEY_HEADER : undefined) ?? (
              <th scope="col" className={joinClasses(TABLE_STYLES.headerCell, index === keyIndex && STICKY_KEY_HEADER)}>
                {column.label}
              </th>
            )}
          </Fragment>
        ))}
        {rowActions !== undefined && (
          <th scope="col" className={TABLE_STYLES.headerCell}>
            <span className="sr-only">{rowActions.label}</span>
          </th>
        )}
      </tr>
    </thead>
  );
}

type RowProps<Row> = Pick<TableProps<Row>, 'columns' | 'rowActions' | 'rowSelection' | 'rowClassName' | 'rowHeader' | 'rowDetail' | 'onRowClick' | 'stickyKeyColumn'> & {
  readonly row: Row;
  readonly selected: boolean;
};

/** El índice de la columna que va como encabezado de fila (`<th scope="row">`), o -1. */
function headerIndexOf<Row>(columns: ReadonlyArray<CollectionColumn<Row>>, rowHeader: Props<Row>['rowHeader']): number {
  if (typeof rowHeader === 'string') return columns.findIndex((column) => column.id === rowHeader);
  return rowHeader === true ? keyIndexOf(columns) : -1;
}

/** Clases de una celda: la política de su columna, la del encabezado de fila y, si va fija, la de la columna fija. */
function cellClassOf<Row>(column: CollectionColumn<Row>, header: boolean, sticky: boolean, selected: boolean): string {
  const stickyClass = selected ? joinClasses(STICKY_KEY, 'bg-secondary-container') : STICKY_KEY;
  return joinClasses(TABLE_STYLES.cell, header && 'text-left font-normal', column.cellClassName, sticky && stickyClass);
}

function TableRow<Row>({ row, columns, rowActions, rowSelection, rowClassName, rowHeader, rowDetail, onRowClick, stickyKeyColumn, selected }: RowProps<Row>) {
  const detail = rowDetail?.render(row) ?? null;
  const headerIndex = headerIndexOf(columns, rowHeader);
  const stickyIndex = stickyKeyColumn === true ? keyIndexOf(columns) : -1;
  const cellClass = (column: CollectionColumn<Row>, index: number): string => cellClassOf(column, index === headerIndex, index === stickyIndex, selected);
  return (
    <>
      <tr
        aria-current={selected ? 'true' : undefined}
        onClick={rowClickHandler(row, onRowClick)}
        className={joinClasses('row-state', rowClassOf(rowClassName, row), onRowClick !== undefined && 'cursor-pointer', selected && SELECTED_ROW)}
      >
        {rowSelection !== undefined && <td className="w-14 px-1">{rowSelection.render(row)}</td>}
        {columns.map((column, index) =>
          index === headerIndex ? (
            <th key={column.id} scope="row" className={cellClass(column, index)}>
              {column.render(row)}
            </th>
          ) : (
            <td key={column.id} className={cellClass(column, index)}>
              {column.render(row)}
            </td>
          ),
        )}
        {rowActions !== undefined && <td className={TABLE_STYLES.actionsCell}>{rowActions.render(row)}</td>}
      </tr>
      {detail !== null && (
        <tr id={rowDetail?.id?.(row)} className={joinClasses(TABLE_STYLES.row, rowDetail?.className)}>
          <td colSpan={spanOf({ columns, rowActions, rowSelection })} className="px-3">
            {detail}
          </td>
        </tr>
      )}
    </>
  );
}

function CollectionTable<Row>({ label, rows, rowKey, columns, compact, regionClassName, description, selectedRowKey, rowGroups, ...row }: TableProps<Row>) {
  const noteId = useId();
  const collapsed = useCollapsedGroups();
  const rowsOf = (items: readonly Row[]) =>
    items.map((item) => <TableRow key={rowKey(item)} row={item} columns={columns} selected={selectedRowKey !== undefined && selectedRowKey !== null && rowKey(item) === selectedRowKey} {...row} />);
  return (
    <div data-density={compact ? 'compact' : undefined}>
      <TableRegion label={label} {...(regionClassName === undefined ? {} : { className: regionClassName })}>
        {description !== undefined && (
          <p id={noteId} className="sr-only">
            {description}
          </p>
        )}
        <table aria-describedby={description === undefined ? undefined : noteId} className={TABLE_STYLES.table}>
          <caption className="sr-only">{label}</caption>
          <TableHead columns={columns} rowActions={row.rowActions} rowSelection={row.rowSelection} stickyKeyColumn={row.stickyKeyColumn} />
          {rowGroups === undefined ? (
            <tbody>{rowsOf(rows)}</tbody>
          ) : (
            contiguousGroups(rows, rowGroups.key).map((group, index) => {
              const expanded = !collapsed.isCollapsed(group.key);
              return (
                <tbody key={`${group.key}-${String(index)}`}>
                  <tr className="border-b border-outline-variant bg-surface-container-low">
                    <th scope="rowgroup" colSpan={spanOf({ columns, rowActions: row.rowActions, rowSelection: row.rowSelection })} className="p-0 text-left font-normal">
                      <GroupToggle expanded={expanded} onToggle={() => collapsed.toggle(group.key)}>
                        {rowGroups.header(group.rows)}
                      </GroupToggle>
                    </th>
                  </tr>
                  {expanded && rowsOf(group.rows)}
                </tbody>
              );
            })
          )}
        </table>
      </TableRegion>
    </div>
  );
}

/** El detalle desplegado dentro de la tarjeta, con el `id` que controla su botón de revelación. */
function GalleryDetail<Row>({ row, rowDetail }: { readonly row: Row; readonly rowDetail: Props<Row>['rowDetail'] }) {
  const detail = rowDetail?.render(row) ?? null;
  if (detail === null) return null;
  return <div id={rowDetail?.id?.(row)}>{detail}</div>;
}

/**
 * Galería: una tarjeta delineada de M3 por fila, con la primera columna como titular y las principales como pares
 * rótulo-valor. El enlace del titular puede cubrir la tarjeta (`after:absolute`): las acciones van por encima.
 */
type GalleryProps<Row> = Pick<Props<Row>, 'label' | 'rows' | 'rowKey' | 'columns' | 'rowActions' | 'rowSelection' | 'rowDetail' | 'onRowClick' | 'selectedRowKey'>;

/** La galería agrupada: una sección por grupo, con su cabecera plegable y sus tarjetas debajo. */
function GroupedGallery<Row>({ rowGroups, ...props }: GalleryProps<Row> & { readonly rowGroups: CollectionRowGroups<Row> }) {
  const collapsed = useCollapsedGroups();
  return (
    <div className="flex flex-col gap-4">
      {contiguousGroups(props.rows, rowGroups.key).map((group, index) => {
        const expanded = !collapsed.isCollapsed(group.key);
        const name = rowGroups.label(group.rows);
        return (
          <section key={`${group.key}-${String(index)}`} aria-label={name} className="flex flex-col gap-2">
            <div className="overflow-hidden rounded-md bg-surface-container-low">
              <GroupToggle expanded={expanded} onToggle={() => collapsed.toggle(group.key)}>
                {rowGroups.header(group.rows)}
              </GroupToggle>
            </div>
            {expanded && <CollectionGallery {...props} label={name} rows={group.rows} />}
          </section>
        );
      })}
    </div>
  );
}

function CollectionGallery<Row>({ label, rows, rowKey, columns, rowActions, rowSelection, rowDetail, onRowClick, selectedRowKey }: GalleryProps<Row>) {
  const keyIndex = keyIndexOf(columns);
  const titleColumn = columns[keyIndex];
  if (titleColumn === undefined) return null;
  const rest = columns.filter((_, index) => index !== keyIndex);
  const details = rest.filter((column) => column.primary === true);
  return (
    <ul aria-label={label} className="grid gap-3 medium:grid-cols-2 large:grid-cols-3">
      {rows.map((row) => (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- comodidad del ratón: el teclado usa el enlace o el botón del titular, como en la tabla
        <li
          key={rowKey(row)}
          aria-current={selectedRowKey !== undefined && selectedRowKey !== null && rowKey(row) === selectedRowKey ? 'true' : undefined}
          onClick={rowClickHandler(row, onRowClick)}
          className={joinClasses('row-state flex flex-col gap-3 rounded-md border border-outline-variant bg-surface p-4 aria-[current=true]:bg-secondary-container', onRowClick !== undefined && 'cursor-pointer')}
        >
          <div className="flex items-start justify-between gap-2">
            {rowSelection !== undefined && <div className="relative z-10 -my-2 -ms-2 shrink-0">{rowSelection.render(row)}</div>}
            <div className="min-w-0 flex-1 text-body-large">{titleColumn.render(row)}</div>
            {rowActions !== undefined && <div className="relative z-10 -my-2 -me-2 shrink-0">{rowActions.render(row)}</div>}
          </div>
          {details.length > 0 && (
            <dl className="grid gap-x-4 gap-y-1 text-body-medium">
              {details.map((column) => (
                <div key={column.id} className="flex min-w-0 gap-2">
                  <dt className="shrink-0 text-on-surface-variant">{column.label}:</dt>
                  <dd className="min-w-0">{column.render(row)}</dd>
                </div>
              ))}
            </dl>
          )}
          <GalleryDetail row={row} rowDetail={rowDetail} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Lista con vista elegible (G-1577, UI-MDM-001 §5.1): tabla, galería de tarjetas o tabla compacta, y columnas que la
 * persona muestra u oculta (menos el identificador y las acciones). La preferencia es de cada usuario y de cada lista y
 * vive en el navegador. En `compact` no hay tabla que quepa (WCAG 1.4.10): se ve siempre la galería, sin selector. Con
 * `rowGroups`, las filas seguidas de un mismo grupo van bajo una cabecera que se pliega y se despliega, en la tabla y en la galería.
 * Solo cambia cómo se ve lo ya cargado: nunca consulta (ADR-0283).
 */
export function CollectionView<Row>({ preference, texts = COLLECTION_VIEW_TEXTS, columns, toolbarStart, ...props }: Props<Row>) {
  const narrow = useWindowSizeClass() === 'compact';
  const view: CollectionViewMode = narrow ? 'gallery' : preference.view;
  const shown = columns.filter((column, index) => isRequired(column, index, columns) || !preference.hidden.includes(column.id));
  const { label, rows, rowKey, rowActions, rowSelection, rowDetail, onRowClick, selectedRowKey } = props;
  const gallery: GalleryProps<Row> = { label, rows, rowKey, rowActions, rowSelection, rowDetail, onRowClick, selectedRowKey, columns: shown };
  return (
    <div className="flex flex-col gap-3">
      {!narrow && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {toolbarStart !== undefined && <div className="me-auto min-w-0">{toolbarStart}</div>}
          <ViewSwitcher view={preference.view} onChange={preference.setView} texts={texts} />
          <ColumnsMenu columns={columns} preference={preference} texts={texts} />
        </div>
      )}
      {view === 'gallery' ? (
        props.rowGroups === undefined ? (
          <CollectionGallery {...gallery} />
        ) : (
          <GroupedGallery {...gallery} rowGroups={props.rowGroups} />
        )
      ) : (
        <CollectionTable {...props} columns={shown} compact={view === 'compact'} />
      )}
    </div>
  );
}
