import { normalizeVesselSearch, type Product, type ProductPage } from '@mdm/contracts';
import {
  ActiveStatus,
  ActionMenu,
  Button,
  ChoiceChip,
  CollectionView,
  InputChip,
  ListPage,
  ListSearchBar,
  ResultCount,
  TABLE_STYLES,
  ToggleChip,
  useCollectionViewPreference,
  useDocumentTitle,
  useWindowSizeClass,
  viewPreferenceKey,
  type ChoiceOption,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useInfiniteQuery, useQuery, type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries } from '../../../application/logistics-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useVesselProductCache, vesselProductQueries, type VesselProductCache } from '../../../application/vessel-product-queries.ts';
import { EMPTY_PRODUCT_SEARCH, parseProductSearch, productOptionsCount, productSearchIssue, productSearchToParams, textIssue, type ProductSearch } from '../../../domain/vessel-product-search.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { ProductDetailsSheet, productTypesText } from './ProductDetailsSheet.tsx';
import { EditProductSheet, NewProductSheet } from './ProductSheets.tsx';
import { ProductSearchDialog } from './ProductSearchDialog.tsx';
import { ToggleProductDialog } from './ToggleProductDialog.tsx';
import { PRODUCT_COLUMNS as C, PRODUCT_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { CursorListResults } from '../../common/CursorListResults.tsx';
const SECONDARY = 'block text-body-small text-on-surface-variant';

const statusOptions = (): readonly ChoiceOption[] => [
  { id: 'active', name: T.statusActive },
  { id: 'inactive', name: T.statusInactive },
];

type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'view'; readonly item: Product }
  | { readonly kind: 'edit'; readonly item: Product }
  | { readonly kind: 'toggle'; readonly item: Product; readonly action: 'deactivate' | 'activate' };

type RowCommand = 'view' | 'edit' | 'deactivate' | 'activate';
type OnCommand = (command: RowCommand, item: Product) => void;

function menuSelector(productId: string): string {
  return `[data-product-menu="${productId}"] button[aria-haspopup="menu"]`;
}

function codeSelector(productId: string): string {
  return `[data-product-code="${productId}"]`;
}

/** El código de la fila abre la ficha (PD-03). */
function CodeButton({ item, onCommand }: { readonly item: Product; readonly onCommand: OnCommand }) {
  return (
    <button type="button" translate="no" aria-haspopup="dialog" data-product-code={item.productId} onClick={() => onCommand('view', item)} className={TABLE_STYLES.codeButton}>
      {item.code}
    </button>
  );
}

function StatusOf({ item }: { readonly item: Product }) {
  return <ActiveStatus active={item.status === 'Active'} activeText={T.active} inactiveText={T.inactive} />;
}

function Dangerous({ item }: { readonly item: Product }) {
  return item.dangerousGoodsDivision === null ? null : <StatusTag tone="attention" icon="warning" text={T.dangerous(item.dangerousGoodsDivision.code)} />;
}

function RowMenu({ item, maintain, onCommand }: { readonly item: Product; readonly maintain: boolean; readonly onCommand: OnCommand }) {
  const items: MenuItem[] = [{ id: 'view', label: T.view, onSelect: () => onCommand('view', item) }];
  if (maintain) {
    items.push({ id: 'edit', label: T.edit, onSelect: () => onCommand('edit', item) });
    items.push(
      item.status === 'Active'
        ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', item) }
        : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', item) },
    );
  }
  return (
    <div data-product-menu={item.productId}>
      <ActionMenu label={T.moreActions(item.code)} items={items} />
    </div>
  );
}

interface RowsProps {
  readonly rows: readonly Product[];
  readonly maintain: boolean;
  readonly onCommand: OnCommand;
}

/** Columnas que `medium` oculta por omisión (la persona puede mostrarlas). */
const PRODUCT_MEDIUM_HIDDEN: readonly string[] = ['hsCode', 'types'];

/** Lista desde `medium` sobre `CollectionView`: tabla, galería o compacta y columnas elegibles por usuario (G-1577). */
function ProductTable({ rows, maintain, onCommand, size, summary }: RowsProps & { readonly size: WindowSizeClass; readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<Product>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap py-2', render: (item) => <CodeButton item={item} onCommand={onCommand} /> },
    { id: 'name', label: C.name, primary: true, cellClassName: 'py-2', render: (item) => item.name },
    { id: 'hsCode', label: C.hsCode, cellClassName: 'py-2 tabular-nums', render: (item) => <span translate="no">{item.hsCode ?? '—'}</span> },
    { id: 'types', label: C.types, primary: true, cellClassName: 'py-2', render: productTypesText },
    {
      id: 'status',
      label: C.status,
      primary: true,
      cellClassName: 'py-2',
      render: (item) => (
        <span className="flex flex-col items-start gap-1">
          <StatusOf item={item} />
          <Dangerous item={item} />
        </span>
      ),
    },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.productos', session.userId),
    columns,
    defaultHidden: size === 'medium' ? PRODUCT_MEDIUM_HIDDEN : [],
  });
  return (
    <CollectionView
      label={T.caption}
      rows={rows}
      rowKey={(item) => item.productId}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowClassName={TABLE_STYLES.rowTwoLines}
      rowActions={{ label: T.rowActions, render: (item) => <RowMenu item={item} maintain={maintain} onCommand={onCommand} /> }}
    />
  );
}

function ProductCards({ rows, maintain, onCommand }: RowsProps) {
  return (
    <ul aria-label={T.caption} className="flex flex-col gap-2">
      {rows.map((item) => (
        <li key={item.productId} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="break-all">
              <CodeButton item={item} onCommand={onCommand} />
            </span>
            <span className="text-body-medium break-words">{item.name}</span>
            <span className={SECONDARY}>{productTypesText(item)}</span>
            <span className="flex flex-wrap gap-2">
              <StatusOf item={item} />
              <Dangerous item={item} />
            </span>
          </div>
          <RowMenu item={item} maintain={maintain} onCommand={onCommand} />
        </li>
      ))}
    </ul>
  );
}

interface ResultsProps {
  readonly search: ProductSearch;
  readonly applied: boolean;
  readonly result: UseInfiniteQueryResult<InfiniteData<ProductPage>>;
  readonly size: WindowSizeClass;
  readonly maintain: boolean;
  readonly onCommand: OnCommand;
  readonly onClear: () => void;
}

function Results({ search, applied, result, size, maintain, onCommand, onClear }: ResultsProps) {
  return (
    <CursorListResults
      needsFilter={productSearchIssue(search) !== null}
      applied={applied}
      result={result}
      compact={size === 'compact'}
      texts={T}
      onClear={onClear}
      cards={(rows) => <ProductCards rows={rows} maintain={maintain} onCommand={onCommand} />}
      table={(rows, summary) => <ProductTable rows={rows} maintain={maintain} onCommand={onCommand} size={size} summary={summary} />}
    />
  );
}

interface FilterLineProps {
  readonly search: ProductSearch;
  readonly applied: boolean;
  readonly typeName: string | null;
  readonly onChange: (next: Partial<ProductSearch>) => void;
  readonly onClear: () => void;
}

/**
 * Línea de chips bajo la barra (UI-MDM-001 §5.2): lo aplicado en «Opciones de búsqueda» (tipo de producto e IMO) como chips que
 * se quitan, «Sin tipo de producto» y el estado como chips de acceso directo, y «Quitar filtros».
 */
function FilterLine({ search, applied, typeName, onChange, onClear }: FilterLineProps) {
  const type = search.productTypeCode;
  const division = search.dangerousGoodsDivisionCode;
  const typeText = type === null ? null : (typeName ?? type);
  return (
    <>
      {typeText !== null && <InputChip icon="category" label={T.productTypeChip(typeText)} removeLabel={T.removeProductType(typeText)} onRemove={() => onChange({ productTypeCode: null })} />}
      {division !== null && <InputChip icon="warning" label={T.divisionChip(division)} removeLabel={T.removeDivision(division)} onRemove={() => onChange({ dangerousGoodsDivisionCode: null })} />}
      <ToggleChip label={T.withoutTypes} selected={search.withoutProductTypes} onChange={(selected) => onChange({ withoutProductTypes: selected })} />
      <ChoiceChip label={T.status} options={statusOptions()} value={search.status} anyText={T.statusAny} onChange={(value) => onChange({ status: value === 'active' || value === 'inactive' ? value : null })} />
      {applied && (
        <Button onClick={onClear} className="h-8">
          {T.clear}
        </Button>
      )}
    </>
  );
}

function Dialog({ dialog, cache, onClose, onShow }: { readonly dialog: OpenDialog; readonly cache: VesselProductCache; readonly onClose: () => void; readonly onShow: (code: string) => void }) {
  switch (dialog.kind) {
    case 'create':
      return <NewProductSheet cache={cache} onClose={onClose} onShow={onShow} />;
    case 'view':
      return <ProductDetailsSheet item={dialog.item} onClose={onClose} />;
    case 'edit':
      return <EditProductSheet item={dialog.item} cache={cache} onClose={onClose} />;
    case 'toggle':
      return <ToggleProductDialog item={dialog.item} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

function dialogOf(command: RowCommand, item: Product): OpenDialog {
  if (command === 'deactivate' || command === 'activate') return { kind: 'toggle', item, action: command };
  return { kind: command, item };
}

/**
 * «Productos» (API-MDM-005 0.8.0 §3.13, PROP-MDM-009 §9.1, grupo Comercio exterior; `product.read`). Abre vacía y solo consulta
 * con un filtro (ADR-0283, skill `listados-vacios-y-rango-fechas-unilog`); con `product.maintain`, alta, edición, desactivación
 * y reactivación. El servidor decide igualmente (`403`).
 */
export function ProductsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const gateway = useMdmGateway();
  const size = useWindowSizeClass();
  const cache = useVesselProductCache();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = parseProductSearch(searchParams);
  const applied = productSearchToParams(search).toString() !== '';
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const maintain = session.can('product.maintain');
  const panel = useAdvancedSearch();
  const optionsApplied = productOptionsCount(search);
  const types = useQuery(logisticsQueries.productTypes(gateway));
  const divisions = useQuery(logisticsQueries.dangerousGoodsDivisions(gateway));
  const typeOptions = (types.data?.items ?? []).map((item) => ({ id: item.code, name: `${item.code} · ${item.name}` }));
  const divisionOptions = (divisions.data?.items ?? []).map((item) => ({ id: item.code, name: `${item.code} · ${item.name}` }));
  const typeName = typeOptions.find((option) => option.id === search.productTypeCode)?.name ?? null;
  const result = useInfiniteQuery({ ...vesselProductQueries.products(gateway, session.role, search), enabled: productSearchIssue(search) === null });
  const host = useDialogHost<OpenDialog>(fallback, result.dataUpdatedAt);

  const change = (next: Partial<ProductSearch>): void => setSearchParams(productSearchToParams({ ...search, ...next }));
  const clear = (): void => {
    setSearchParams(productSearchToParams(EMPTY_PRODUCT_SEARCH));
    heading.current?.focus();
  };
  const show = (code: string): void => setSearchParams(productSearchToParams({ ...EMPTY_PRODUCT_SEARCH, text: code }));
  const onCommand: OnCommand = (command, item) => {
    const selector = command === 'view' ? codeSelector(item.productId) : menuSelector(item.productId);
    host.open(dialogOf(command, item), () => document.querySelector<HTMLElement>(selector));
  };
  const openCreate = (event: { readonly currentTarget: HTMLElement }): void => {
    const trigger = event.currentTarget;
    host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null));
  };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.products}
          titleRef={heading}
          actions={
            maintain ? (
              <Button variant="tonal" onClick={openCreate}>
                {T.newProduct}
              </Button>
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={T.text}
          value={search.text ?? ''}
          maxLength={100}
          recentKey="mdm.recientes.productos"
          validate={(text) => (textIssue(text) === null ? null : T.textTooShort)}
          onSearch={(text) => change({ text: text === '' ? null : normalizeVesselSearch(text) })}
          options={{ label: T.searchOptionsApplied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
        />
      }
      filters={<FilterLine search={search} applied={applied} typeName={typeName} onChange={change} onClear={clear} />}
    >
      <Results search={search} applied={applied} result={result} size={size} maintain={maintain} onCommand={onCommand} onClear={clear} />
      {host.dialog !== null && <Dialog dialog={host.dialog} cache={cache} onClose={host.close} onShow={show} />}
      <ProductSearchDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={size === 'compact'}
        search={search}
        productTypes={typeOptions}
        divisions={divisionOptions}
        onApply={(next) => {
          setSearchParams(productSearchToParams(next));
          panel.hide();
        }}
      />
    </ListPage>
  );
}
