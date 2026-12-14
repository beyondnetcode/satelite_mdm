import type { LogisticsCatalogItem } from '@mdm/contracts';
import {
  ActionMenu,
  Button,
  Checkbox,
  CollectionView,
  DetailsSheet,
  EmptyState,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  Switch,
  TABLE_STYLES,
  ToggleChip,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type DetailsItem,
  type MenuItem,
} from '@suite/ui';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useState, type ReactNode } from 'react';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { catalogState, isPendingValidation, toggleOf, visibleItems, type CatalogStateView, type CatalogToggle } from '../../../domain/logistics-catalog.ts';
import { localSearchMatches } from '../../common/local-search.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { CATALOG_STATE_TEXTS as S, CATALOG_TEXTS as T } from './catalog-texts.ts';

/**
 * Lista de un catálogo pequeño de P-CEX-01 a P-CEX-03 (UX-MDM-005 §5.2, RC-01 a RC-06): se carga entera al abrir y se
 * filtra en local —«Mostrar inactivos», «Buscar por código o nombre» y el chip «Pendientes de validar»— sin otra
 * consulta. Tabla desde `medium` (reducida en `medium`), tarjetas en `compact`. Con el chip encendido, quien puede
 * validar elige filas y pulsa «Validar y activar» (US-CEX-027).
 */

export type RowCommand = 'edit' | CatalogToggle;

/** Catálogo de la lista: prefijo del menú de cada fila (para devolverle el foco) y de los identificadores. */
export type CatalogKind = 'operation-type' | 'operation-regime' | 'container-type' | 'container-size' | 'container-technology' | 'product-type' | 'shipment-type' | 'dangerous-goods-class' | 'dangerous-goods-division';

/** Filtros locales de la lista (RC-01, US-CEX-027): no consultan al servidor. */
export interface CatalogFilterState {
  readonly showInactive: boolean;
  readonly pendingChip: boolean;
  readonly search: string;
}

/**
 * «Mostrar inactivos» encendido por omisión (D-1062): la interfaz de mantenimiento ve todo, como `includeInactive` `true`
 * de API-MDM-005, para que un registro referenciado (p. ej. el régimen de un tipo) nunca desaparezca de la lista.
 */
export const INITIAL_CATALOG_FILTER: CatalogFilterState = { showInactive: true, pendingChip: false, search: '' };

/** Una columna propia del catálogo (entre «Código» y «Estado», que pone la lista). */
export interface CatalogColumn<T> {
  readonly id: string;
  readonly heading: string;
  readonly cell: (item: T) => ReactNode;
  /** Valor en la hoja de detalles si no debe ser la celda (p. ej. un texto que la fila recorta); por omisión, la celda. */
  readonly detail?: (item: T) => ReactNode;
  /** También en `medium`; si no, solo desde `expanded` y en las tarjetas. */
  readonly inMedium?: boolean;
  /** Obligatoria: siempre visible y no se puede ocultar desde «Columnas» (p. ej. el régimen del tipo, D-1062). */
  readonly required?: boolean;
}

export interface CatalogListTexts {
  readonly newItem: string;
  readonly loading: string;
  readonly count: (total: number) => string;
  readonly caption: (total: number) => string;
  readonly none: string;
  readonly noneHint: string;
  readonly noneAtAll: string;
  readonly noneFound: string;
  readonly nonePending: string;
  readonly moreActions: (name: string) => string;
  /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita): «Tipo de contenedor Dry». */
  readonly viewTitle: (name: string) => string;
  /** «Mostrar inactivas» en un catálogo de nombre femenino; por omisión, «Mostrar inactivos». */
  readonly showInactive?: string;
}

interface Props<T extends LogisticsCatalogItem> {
  /** Prefijo del atributo del menú de cada fila, para devolverle el foco al cerrar un diálogo. */
  readonly kind: CatalogKind;
  readonly items: readonly T[] | undefined;
  readonly isFetching: boolean;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly today: string;
  readonly texts: CatalogListTexts;
  readonly columns: ReadonlyArray<CatalogColumn<T>>;
  /** Filtro previo (p. ej. el régimen de la dirección) y su chip. */
  readonly preFilter?: { readonly accepts: (item: T) => boolean; readonly chip: ReactNode } | undefined;
  /** `null` si la persona solo consulta: sin «Nuevo» ni menús. */
  readonly onCreate: ((trigger: HTMLElement) => void) | null;
  readonly onCommand: ((command: RowCommand, item: T) => void) | null;
  /** El código de la fila abre su hoja: editar para quien puede mantener, ver (solo lectura) para quien no. */
  readonly onOpen: (item: T) => void;
  /** `null` si la persona no valida sembrados: el chip filtra, pero sin selección. */
  readonly onValidate: ((items: readonly T[], trigger: HTMLElement) => void) | null;
  /** Activar un sembrado se ofrece solo a quien valida (§2 de API-MDM-005). */
  readonly canValidate: boolean;
  /** Celda de estado propia del catálogo (p. ej. en femenino, o con el motivo); por omisión, la común. */
  readonly statusCell?: ((item: T) => ReactNode) | undefined;
  /**
   * Filtros controlados desde fuera: la pantalla con pestañas los conserva por pestaña mientras no se sale de ella
   * (SU-CEX-08). Sin ellos, la lista los guarda y se pierden al desmontarla.
   */
  readonly filter?: { readonly value: CatalogFilterState; readonly onChange: (next: CatalogFilterState) => void } | undefined;
}

export function catalogMenuSelector(kind: CatalogKind, code: string): string {
  return `[data-catalog-menu="${kind}:${code}"] button[aria-haspopup="menu"]`;
}

/** Selector del código de una fila: el foco vuelve a él al cerrar la hoja que abrió. */
export function catalogCodeSelector(kind: CatalogKind, code: string): string {
  return `[data-catalog-code="${kind}:${code}"]`;
}

const TOGGLE_LABEL: Readonly<Record<CatalogToggle, string>> = { activate: T.activate, reactivate: T.reactivate, deactivate: T.deactivate };

/** Estado del elemento (RC-04 y RC-06): icono y texto; la fila inactiva no se atenúa. */
export function CatalogStatusTag({ view }: { readonly view: CatalogStateView }) {
  switch (view.kind) {
    case 'unactivated':
      return (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusTag tone="quiet" icon="edit_note" text={S.unactivated} />
          {view.pendingValidation && <StatusTag tone="attention" icon="hourglass_top" text={S.pendingValidation} />}
        </span>
      );
    case 'active':
      return <StatusTag tone="ready" icon="check_circle" text={S.active} />;
    case 'outOfValidity':
      return (
        <span className="inline-flex flex-col items-start gap-1">
          <StatusTag tone="quiet" icon="schedule" text={S.outOfValidity} />
          <span className="text-body-small text-on-surface-variant">{view.when === 'starts' ? S.starts(view.date) : S.ended(view.date)}</span>
        </span>
      );
    case 'inactive':
      return <StatusTag tone="quiet" icon="pause" text={S.inactive} />;
  }
}

function StatusCell({ item, today }: { readonly item: LogisticsCatalogItem; readonly today: string }) {
  const actorName = useActorLabel();
  return (
    <>
      <CatalogStatusTag view={catalogState(item, today)} />
      {item.seeded && item.firstActivatedAt !== null && item.firstActivatedBy !== null && (
        <span className="block text-body-small text-on-surface-variant">{T.activatedBy(actorName(item.firstActivatedBy), item.firstActivatedAt)}</span>
      )}
    </>
  );
}

interface RowParts<T extends LogisticsCatalogItem> {
  readonly kind: Props<T>['kind'];
  readonly texts: CatalogListTexts;
  readonly onCommand: Props<T>['onCommand'];
  readonly onOpen: Props<T>['onOpen'];
  readonly canValidate: boolean;
  /** Selección para validar, o `null` si no se ofrece. */
  readonly selection: { readonly selected: ReadonlySet<string>; readonly toggle: (code: string) => void } | null;
  readonly statusCell?: ((item: T) => ReactNode) | undefined;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton<T extends LogisticsCatalogItem>({ item, kind, onOpen }: { readonly item: T; readonly kind: CatalogKind; readonly onOpen: (item: T) => void }) {
  return (
    <button type="button" translate="no" aria-haspopup="dialog" data-catalog-code={`${kind}:${item.code}`} onClick={() => onOpen(item)} className={TABLE_STYLES.codeButton}>
      {item.code}
    </button>
  );
}

function RowMenu<T extends LogisticsCatalogItem>({ item, kind, texts, onCommand, canValidate }: { readonly item: T } & Omit<RowParts<T>, 'selection' | 'onOpen'>) {
  if (onCommand === null) return null;
  const toggle = toggleOf(item);
  const items: MenuItem[] = [{ id: 'edit', label: T.edit, onSelect: () => onCommand('edit', item) }];
  // Validar un sembrado es su primera activación: solo se ofrece a quien valida (decisión del propietario).
  if (!(toggle === 'activate' && isPendingValidation(item) && !canValidate)) items.push({ id: toggle, label: TOGGLE_LABEL[toggle], onSelect: () => onCommand(toggle, item) });
  return (
    <div data-catalog-menu={`${kind}:${item.code}`}>
      <ActionMenu scrollable label={texts.moreActions(item.name)} items={items} />
    </div>
  );
}

function SelectBox({ code, selection }: { readonly code: string; readonly selection: NonNullable<RowParts<LogisticsCatalogItem>['selection']> }) {
  return (
    <Checkbox hideLabel label={T.select(code)} checked={selection.selected.has(code)} onChange={() => selection.toggle(code)} />
  );
}

/**
 * Lista desde `medium` sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario; en
 * `medium` se ocultan por omisión las columnas que no son de `medium`.
 */
function CatalogTable<T extends LogisticsCatalogItem>({
  items,
  today,
  full,
  columns,
  summary,
  ...parts
}: { readonly items: readonly T[]; readonly today: string; readonly full: boolean; readonly columns: ReadonlyArray<CatalogColumn<T>>; readonly summary: string } & RowParts<T>) {
  const session = useMdmSession();
  const { kind, texts, onCommand, onOpen, selection } = parts;
  const listColumns: ReadonlyArray<CollectionColumn<T>> = [
    { id: 'code', label: 'Código', required: true, cellClassName: 'py-2 whitespace-nowrap', render: (item) => <CodeButton item={item} kind={kind} onOpen={onOpen} /> },
    { id: 'name', label: 'Nombre', primary: true, render: (item) => item.name },
    ...columns.map((column) => ({ id: column.id, label: column.heading, primary: column.inMedium === true, required: column.required === true, cellClassName: 'py-2', render: column.cell })),
    { id: 'status', label: 'Estado', primary: true, cellClassName: 'py-2', render: (item) => (parts.statusCell === undefined ? <StatusCell item={item} today={today} /> : parts.statusCell(item)) },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey(`mdm.catalogo-logistico.${kind}`, session.userId),
    columns: listColumns,
    defaultHidden: full ? [] : columns.filter((column) => column.inMedium !== true && column.required !== true).map((column) => column.id),
  });
  return (
    <CollectionView
      label={texts.caption(items.length)}
      rows={items}
      rowKey={(item) => item.code}
      columns={listColumns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowClassName={full ? TABLE_STYLES.rowOneLine : TABLE_STYLES.rowTwoLines}
      rowSelection={selection === null ? undefined : { label: T.selectColumn, render: (item) => <SelectBox code={item.code} selection={selection} /> }}
      rowActions={onCommand === null ? undefined : { label: T.rowActions, render: (item) => <RowMenu item={item} {...parts} /> }}
    />
  );
}

/** `compact`: tarjetas, sin tablas a 320 px (WCAG 1.4.10), con el contador justo encima (UI-SUITE-001 §4.2). */
function CatalogCards<T extends LogisticsCatalogItem>({
  items,
  today,
  columns,
  label,
  summary,
  ...parts
}: { readonly items: readonly T[]; readonly today: string; readonly columns: ReadonlyArray<CatalogColumn<T>>; readonly label: string; readonly summary: string } & RowParts<T>) {
  const { kind, onOpen, selection } = parts;
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <ul aria-label={label} className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
            {selection !== null && <SelectBox code={item.code} selection={selection} />}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-title-medium break-words">{item.name}</span>
              <span className="break-all">
                <CodeButton item={item} kind={kind} onOpen={onOpen} />
              </span>
              {columns.map((column) => (
                <span key={column.id} className="flex flex-wrap items-center gap-x-2 text-body-medium">
                  <span className="text-on-surface-variant">{column.heading}</span>
                  {column.cell(item)}
                </span>
              ))}
              {parts.statusCell === undefined ? <StatusCell item={item} today={today} /> : parts.statusCell(item)}
            </div>
            <RowMenu item={item} {...parts} />
          </li>
        ))}
      </ul>
    </div>
  );
}

interface DetailsProps<T extends LogisticsCatalogItem> {
  readonly item: T;
  readonly texts: CatalogListTexts;
  readonly today: string;
  readonly columns: ReadonlyArray<CatalogColumn<T>>;
  readonly statusCell?: ((item: T) => ReactNode) | undefined;
  /** Datos del formulario de edición que la fila no muestra (p. ej. la descripción de una categoría IMO). */
  readonly extra?: readonly DetailsItem[] | undefined;
  readonly onClose: () => void;
}

/**
 * «Ver» de quien no edita: los datos de la fila —código, nombre, las columnas propias del catálogo y el estado, con el
 * mismo formato que la lista— y los del formulario que la fila no muestra (la vigencia, si no es columna, y `extra`) en
 * una hoja de detalles de solo lectura (`DetailsSheet`).
 */
export function CatalogDetailsSheet<T extends LogisticsCatalogItem>({ item, texts, today, columns, statusCell, extra = [], onClose }: DetailsProps<T>) {
  const validity = columns.some((column) => column.id === 'validity') ? [] : [{ label: T.validityHeading, value: T.validity(item.validFrom, item.validTo) }];
  const items: DetailsItem[] = [
    { label: 'Código', value: item.code },
    { label: 'Nombre', value: item.name },
    ...columns.map((column) => ({ label: column.heading, value: (column.detail ?? column.cell)(item) })),
    ...extra,
    ...validity,
    { label: 'Estado', value: statusCell === undefined ? <StatusCell item={item} today={today} /> : statusCell(item) },
  ];
  return <DetailsSheet title={texts.viewTitle(item.name)} items={items} onClose={onClose} />;
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={3} rowClassName="h-12 w-full" />;
}

interface ContentProps<T extends LogisticsCatalogItem> extends RowParts<T> {
  readonly all: readonly T[] | undefined;
  readonly items: readonly T[];
  readonly emptyText: EmptyView;
  readonly sizeClass: WindowSizeClass;
  readonly today: string;
  readonly columns: ReadonlyArray<CatalogColumn<T>>;
  readonly label: string;
  /** El contador de la barra de resultados: `toolbarStart` de la tabla o encima de las tarjetas. */
  readonly summary: string;
}

/** Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). */
function CatalogContent<T extends LogisticsCatalogItem>({ all, items, emptyText, sizeClass, label, ...rest }: ContentProps<T>) {
  if (all === undefined) return <ResultsSkeleton />;
  if (items.length === 0) return <EmptyState icon={emptyText.icon} announce={emptyText.announce} title={emptyText.title} />;
  if (sizeClass === 'compact') return <CatalogCards items={items} label={label} {...rest} />;
  return <CatalogTable items={items} full={sizeClass !== 'medium'} {...rest} />;
}

/** El vacío de la lista: sin elementos, sin pendientes, sin resultados para lo buscado (anunciado) o por los filtros. */
interface EmptyView {
  readonly title: string;
  readonly icon: 'info' | 'search' | 'tune';
  readonly announce: boolean;
}

function emptyTextOf(texts: CatalogListTexts, all: readonly LogisticsCatalogItem[], state: { readonly pendingOnly: boolean; readonly search: string }): EmptyView {
  if (all.length === 0) return { title: texts.noneAtAll, icon: 'info', announce: false };
  if (state.pendingOnly) return { title: texts.nonePending, icon: 'tune', announce: true };
  if (state.search.trim() !== '') return { title: texts.noneFound, icon: 'search', announce: true };
  return { title: `${texts.none} ${texts.noneHint}`, icon: 'tune', announce: false };
}

/** Selección de filas para validar (US-CEX-027): un conjunto de códigos que se vacía al cambiar el filtro. */
function useSelection() {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const toggle = (code: string): void =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (!next.delete(code)) next.add(code);
      return next;
    });
  return { selected, toggle, clear: () => setSelected(new Set()) };
}

interface ValidationBarProps {
  readonly kind: string;
  readonly chip: ReactNode;
  readonly pendingCount: number;
  readonly pendingOnly: boolean;
  readonly onTogglePending: () => void;
  /** Elegidos a la vista; `null` si no se ofrece validar. */
  readonly chosen: number | null;
  readonly onValidate: (trigger: HTMLElement) => void;
}

/** Chips de la fila de filtros: el filtro previo, «Pendientes de validar ({n})» y, con él encendido, «Validar y activar». */
function ValidationBar({ kind, chip, pendingCount, pendingOnly, onTogglePending, chosen, onValidate }: ValidationBarProps) {
  if (pendingCount === 0 && chip === null) return null;
  const helpId = `${kind}-validar-ayuda`;
  const none = chosen === 0;
  return (
    <>
      {chip}
      {pendingCount > 0 && <ToggleChip label={T.pendingChip(pendingCount)} selected={pendingOnly} onChange={onTogglePending} />}
      {chosen !== null && (
        <Button
          variant="filled"
          aria-disabled={none ? true : undefined}
          aria-describedby={none ? helpId : undefined}
          onClick={(event) => {
            if (!none) onValidate(event.currentTarget);
          }}
        >
          {T.validateSelected(chosen)}
        </Button>
      )}
      {none && (
        <span id={helpId} className="text-body-small text-on-surface-variant">
          {T.validateNone}
        </span>
      )}
    </>
  );
}

/** Los filtros locales: los de fuera si los hay; si no, propios. */
function useFilterState(external: Props<LogisticsCatalogItem>['filter']): readonly [CatalogFilterState, (change: Partial<CatalogFilterState>) => void] {
  const [own, setOwn] = useState(INITIAL_CATALOG_FILTER);
  const value = external?.value ?? own;
  const update = (change: Partial<CatalogFilterState>): void => {
    const next = { ...value, ...change };
    if (external === undefined) setOwn(next);
    else external.onChange(next);
  };
  return [value, update];
}

export function CatalogList<T extends LogisticsCatalogItem>(props: Props<T>) {
  const { kind, items: all, isFetching, error, onRetry, today, texts, columns, preFilter, onCreate, onCommand, onOpen, onValidate, canValidate, statusCell } = props;
  const sizeClass = useWindowSizeClass();
  const [{ showInactive, pendingChip, search }, setFilter] = useFilterState(props.filter);
  const selection = useSelection();
  const scoped = (all ?? []).filter((item) => preFilter?.accepts(item) ?? true);
  const pendingCount = scoped.filter(isPendingValidation).length;
  const pendingOnly = pendingChip && pendingCount > 0;
  const items = visibleItems(scoped, { showInactive, pendingOnly, search });
  const selectable = pendingOnly && onValidate !== null;
  // Solo cuenta lo elegido que sigue a la vista y pendiente: tras validar, las filas salen del filtro solas.
  const chosen = items.filter((item) => selection.selected.has(item.code));
  const parts: RowParts<T> = { kind, texts, onCommand, onOpen, canValidate, selection: selectable ? selection : null, statusCell };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02) dentro de la pestaña: búsqueda hasta 720 dp, filtros debajo y el
    // contador en la barra de resultados (o encima de las tarjetas en `compact`).
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="w-full max-w-180 min-w-0">
          <ListSearchBar
            label={T.search}
            value={search}
            recentKey={`mdm.recientes.${kind}`}
            onSearch={(text) => setFilter({ search: text })}
            matches={(typed) => localSearchMatches(typed, scoped, (code) => setFilter({ search: code }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Switch label={texts.showInactive ?? T.showInactive} active={showInactive} onChange={(value) => setFilter({ showInactive: value })} />
          <ValidationBar
            kind={kind}
            chip={preFilter?.chip ?? null}
            pendingCount={pendingCount}
            pendingOnly={pendingOnly}
            onTogglePending={() => {
              setFilter({ pendingChip: !pendingChip });
              selection.clear();
            }}
            chosen={selectable ? chosen.length : null}
            onValidate={(trigger) => onValidate?.(chosen, trigger)}
          />
          {onCreate !== null && (
            <div className="ms-auto">
              <SectionToolbar action={{ kind: 'available', label: texts.newItem, onSelect: onCreate }} />
            </div>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-col">
        <div className="h-1">{isFetching && <LoadingBar subject={texts.loading} />}</div>
        {all === undefined && error !== null ? (
          <LoadError subject={texts.loading} error={error} onRetry={onRetry} />
        ) : (
          <CatalogContent
            all={all}
            items={items}
            emptyText={emptyTextOf(texts, scoped, { pendingOnly, search })}
            sizeClass={sizeClass}
            today={today}
            columns={columns}
            label={texts.caption(items.length)}
            summary={all === undefined ? '' : texts.count(items.length)}
            {...parts}
          />
        )}
      </div>
    </div>
  );
}
