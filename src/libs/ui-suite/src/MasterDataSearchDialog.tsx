/* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role -- patrón combobox del APG: la tabla de resultados es una cuadrícula de filas elegibles que se maneja desde el campo de texto con `aria-activedescendant` */
import { useId, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { SelectField, TextField, type SelectOption } from './Fields.tsx';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { findSearchText } from '@suite/locale';
import { ModalDialog } from './ModalDialog.tsx';
import { Tag } from './Tag.tsx';
import { useWindowSizeClass } from './use-window-size-class.ts';
import { NAME_COLUMN, useMasterDataSearch, valueOf } from './use-master-data-search.ts';
import { Pagination } from './master-data-search-pagination.tsx';
import { UI_TEXTS } from './ui-texts.ts';

export { SEARCH_PAGE_SIZE, SEARCH_PAGE_SIZES } from './use-master-data-search.ts';

/** Una lista de más opciones que estas, o con atributos que las distinguen, justifica la búsqueda ampliada; una corta no. */
const SEARCH_MIN_OPTIONS = 8;

/** Si el campo se beneficia de la búsqueda ampliada (tabla con columnas, orden y páginas) y no solo del desplegable. */
export function worthSearching(options: readonly SelectOption[]): boolean {
  return (
    options.length > SEARCH_MIN_OPTIONS || options.some((option) => option.attributes !== undefined && Object.keys(option.attributes).length > 0)
  );
}

/** El texto con lo que coincide con la búsqueda marcado, en posiciones del original (`findSearchText`). */
function highlighted(text: string, query: string): ReactNode {
  const found = findSearchText(text, query);
  if (found === null) return text;
  return (
    <>
      {text.slice(0, found.start)}
      <mark className="rounded-xs bg-primary-container px-1 text-on-primary-container">{text.slice(found.start, found.end)}</mark>
      {text.slice(found.end)}
    </>
  );
}

/** Valores de estado de un maestro que se pintan como etiqueta: verde lo vigente, rojo lo que no se puede usar. */
const STATE_TONE: Readonly<Record<string, 'success' | 'block'>> = { Activo: 'success', Suspendido: 'block' };

/** Una celda de la tabla: el valor con la búsqueda marcada y, si es un estado conocido (Activo, Suspendido), como etiqueta de color. */
function CellValue({ value, query }: { readonly value: string; readonly query: string }) {
  const tone = STATE_TONE[value];
  if (tone === undefined) return highlighted(value, query);
  return (
    <Tag tone={tone} size="compact">
      {highlighted(value, query)}
    </Tag>
  );
}

interface Props {
  /** El nombre del campo («Cliente»): titula el diálogo y su tabla. */
  readonly label: string;
  readonly options: readonly SelectOption[];
  /** El id elegido hoy: arranca resaltado. */
  readonly chosen: string;
  readonly open: boolean;
  /** Cierra sin tocar la selección anterior. */
  readonly onClose: () => void;
  readonly onSelect: (option: SelectOption) => void;
  /** Búsqueda en el servidor (`onTextChange` de `MasterDataSelect`): avisa de lo que se escribe para traer las opciones. */
  readonly onTextChange?: (text: string) => void;
  /** Los ids que el servidor ya encontró para lo escrito (`matchedIds` de `MasterDataSelect`): no se vuelven a filtrar por el texto. */
  readonly matchedIds?: readonly string[];
  /** Lo que se dice sin opciones que mostrar; por defecto, «Ninguna opción coincide con «…».». */
  readonly emptyText?: string;
}

/**
 * Búsqueda ampliada de una opción de un maestro, el «···» de un `MasterDataSelect` o `MasterDataAutocomplete`: un diálogo con una tabla de columnas
 * (el nombre y los atributos que distinguen a una opción de otra), un buscador que filtra por cualquiera de ellas, orden por
 * columna y páginas de `SEARCH_PAGE_SIZE` filas con el total. Busca sobre la lista que el campo ya tiene (no consulta al
 * servidor). Se elige con doble clic, con Intro sobre la fila activa (↑/↓ y Re Pág/Av Pág para moverse) o tocando una fila y
 * pulsando «Seleccionar». Cerrar o «Cancelar» no modifican la selección anterior.
 */
export function MasterDataSearchDialog({ label, options, chosen, open, onClose, onSelect, onTextChange, matchedIds, emptyText }: Props) {
  const compact = useWindowSizeClass() === 'compact';
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      // Las siglas (IMO) se respetan; el resto del rótulo va en minúscula («Buscar producto»).
      title={UI_TEXTS.masterSearch.title(label === label.toUpperCase() ? label : label.toLowerCase())}
      variant={compact ? 'full-screen' : 'basic'}
      className="w-full! max-w-176"
    >
      {open && (
        <Body
          compact={compact}
          label={label}
          options={options}
          chosen={chosen}
          onClose={onClose}
          onSelect={onSelect}
          {...(onTextChange === undefined ? {} : { onTextChange })}
          {...(matchedIds === undefined ? {} : { matchedIds })}
          {...(emptyText === undefined ? {} : { emptyText })}
        />
      )}
    </ModalDialog>
  );
}

function Body({ compact, label, options, chosen, onClose, onSelect, onTextChange, matchedIds, emptyText }: Omit<Props, 'open'> & { readonly compact: boolean }) {
  const id = useId();
  const tableId = `${id}-tabla`;
  const search = useMasterDataSearch({ options, chosen, tableId, onSelect, onTextChange, matchedIds });
  const { columns, text, sort, rows, current, pageSize, shown, active, activeId } = search;
  const from = rows.length === 0 ? 0 : current * pageSize + 1;
  const to = Math.min((current + 1) * pageSize, rows.length);

  const note =
    rows.length === 0 ? (emptyText ?? UI_TEXTS.masterSearch.noMatch(text.trim())) : UI_TEXTS.results(rows.length);

  return (
    <div className="flex flex-col gap-3">
      <TextField
        label={UI_TEXTS.search}
        help={UI_TEXTS.masterSearch.help(columns.map((column) => column.header.toLowerCase()).join(', '))}
        data-autofocus=""
        role="combobox"
        aria-expanded
        aria-haspopup="grid"
        aria-controls={tableId}
        aria-autocomplete="list"
        aria-activedescendant={active === undefined ? undefined : `${tableId}-${active.id}`}
        value={text}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => search.write(event.target.value)}
        onKeyDown={search.onKeyDown}
        finalAction={
          <span aria-hidden="true" className="inline-flex size-12 items-center justify-center text-on-surface-variant">
            <Icon name="search" />
          </span>
        }
      />
      {search.filterable.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {search.filterable.map(({ column, values }) => (
            <SelectField
              key={column.id}
              label={column.header}
              emptyText={UI_TEXTS.all}
              options={values.map((value) => ({ id: value, name: value }))}
              value={search.filters[column.id] ?? ''}
              onChange={(event) => search.filterBy(column.id, event.target.value)}
              className="w-56 max-w-full"
            />
          ))}
          {search.filtering && <Button onClick={search.clearFilters}>{UI_TEXTS.clearFilters}</Button>}
        </div>
      )}
      <div
        // `overscroll-contain`: al llegar al tope de la tabla, la rueda no sigue desplazando la página de atrás.
        className="overflow-auto overscroll-contain rounded-xs border border-outline-variant"
        // Alto según la ventana: lo que sobra tras el título, el buscador, el pie y los botones, entre 12 y 24 rem.
        style={{ maxHeight: 'max(12rem, min(24rem, calc(100dvh - 26rem)))' }}
      >
        <table
          id={tableId}
          role="grid"
          aria-label={UI_TEXTS.masterSearch.grid(label)}
          aria-rowcount={rows.length + 1}
          className="w-full border-separate border-spacing-0 text-left"
        >
          <thead>
            <tr role="row">
              {columns.map((column) => {
                const direction = sort?.column === column.id ? sort.direction : undefined;
                return (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={direction ?? 'none'}
                    className="sticky top-0 z-1 bg-surface-container-high p-0 text-label-large whitespace-nowrap text-on-surface"
                  >
                    <button
                      type="button"
                      onClick={() => search.sortBy(column.id)}
                      className="state-layer flex min-h-12 w-full cursor-pointer items-center gap-1 px-4 text-left"
                    >
                      {column.header}
                      <Icon
                        name={direction === 'descending' ? 'arrow_downward' : 'arrow_upward'}
                        className={joinClasses('size-4', direction === undefined && 'opacity-0')}
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((option, index) => (
              <tr
                key={option.id}
                id={`${tableId}-${option.id}`}
                role="row"
                tabIndex={-1}
                aria-selected={option.id === activeId}
                aria-rowindex={current * pageSize + index + 2}
                onClick={() => search.setActiveId(option.id)}
                onDoubleClick={() => onSelect(option)}
                className={joinClasses(
                  'cursor-pointer',
                  option.id === activeId
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'text-on-surface hover:bg-surface-container-highest',
                )}
              >
                {columns.map((column) => (
                  <td key={column.id} role="gridcell" className="min-h-12 px-4 py-3 text-body-medium">
                    <CellValue value={valueOf(option, column.id)} query={text} />
                    {column.id === NAME_COLUMN && option.id === chosen && <span className="sr-only"> {UI_TEXTS.chosenMark}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-4 py-6 text-center text-body-medium text-on-surface-variant">{note}</p>}
      </div>
      <Pagination
        compact={compact}
        text={rows.length > 0 ? UI_TEXTS.range(from, to, rows.length) : note}
        total={options.length}
        current={current}
        pages={search.pages}
        pageSize={pageSize}
        onPageSize={search.changePageSize}
        onPage={search.changePage}
      />
      <div className="mt-3 flex justify-end gap-2">
        <Button onClick={onClose}>{UI_TEXTS.cancel}</Button>
        <Button variant="filled" disabled={active === undefined} onClick={() => active !== undefined && onSelect(active)}>
          {UI_TEXTS.select}
        </Button>
      </div>
    </div>
  );
}
