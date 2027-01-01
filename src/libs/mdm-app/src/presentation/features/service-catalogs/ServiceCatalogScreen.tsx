import type { ServiceCatalogList } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  Switch,
  TABLE_STYLES,
  useCollectionViewPreference,
  useDocumentTitle,
  useSnackbar,
  useWindowSizeClass,
  intlLocale,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import type { UseQueryResult } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import type { ServiceCatalogCache } from '../../../application/service-catalog-queries.ts';
import { useIsClientTenant } from '../../../application/platform-data.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { toggleOf, type ServiceCatalogItem, type ServiceCatalogKind, type ServiceCatalogToggle } from '../../../domain/service-catalog-form.ts';
import { equivalenceOf } from '../../../domain/unit-measure.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { ServiceCatalogDialog } from './ServiceCatalogDialog.tsx';
import { ServiceCatalogStatusTag } from './ServiceCatalogStatusTag.tsx';
import { ToggleServiceCatalogDialog } from './ToggleServiceCatalogDialog.tsx';
import { SERVICE_CATALOG_COLUMNS as COLUMNS, SERVICE_CATALOG_COMMON_TEXTS as C, SERVICE_CATALOG_STATE_TEXTS as STATE, SERVICE_CATALOG_TEXTS, type ServiceCatalogTexts } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog<T> =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly item: T }
  | { readonly kind: 'view'; readonly item: T }
  | { readonly kind: 'toggle'; readonly item: T; readonly action: ServiceCatalogToggle };

type RowCommand = 'edit' | ServiceCatalogToggle;

function menuSelector(kind: ServiceCatalogKind, code: string): string {
  return `[data-service-catalog-menu="${kind}:${code}"] button[aria-haspopup="menu"]`;
}

/** El código UN/ECE de una unidad y los tributarios de cada país («PE ZZ, CL 06»); `null` en una categoría. */
function unitCodes(item: ServiceCatalogItem): { readonly unEce20Code: string; readonly taxCodes: string } | null {
  if (!('unEce20Code' in item)) return null;
  const taxCodes = item.taxCodes.map((tax) => `${tax.countryCode} ${tax.code}`).join(', ');
  return { unEce20Code: item.unEce20Code ?? C.noCode, taxCodes: taxCodes || C.noCode };
}

/** «0,45359237 kg · Imperial»: a cuánto equivale la unidad y de qué sistema es (D-068); `null` en una categoría. */
function unitEquivalence(item: ServiceCatalogItem): string | null {
  if (!('conversion' in item)) return null;
  const system = item.measurementSystem === null ? null : STATE.systems[item.measurementSystem];
  return [equivalenceOf(item, intlLocale()), system].filter((part) => part !== null).join(' · ') || STATE.noEquivalence;
}

const toggleLabel = (): Readonly<Record<ServiceCatalogToggle, string>> => ({ activate: C.activate, deactivate: C.deactivate });

interface RowProps<T> {
  readonly kind: ServiceCatalogKind;
  readonly texts: ServiceCatalogTexts;
  /** `null` si la persona solo consulta: sin menú por fila. */
  readonly onCommand: ((command: RowCommand, item: T) => void) | null;
  /** El código de la fila abre su hoja: editar para quien puede mantener, ver (solo lectura) para quien no. */
  readonly onOpen: (item: T) => void;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton<T extends ServiceCatalogItem>({ item, kind, onOpen }: { readonly item: T; readonly kind: ServiceCatalogKind; readonly onOpen: (item: T) => void }) {
  return (
    <button type="button" aria-haspopup="dialog" data-service-catalog-code={`${kind}:${item.code}`} onClick={() => onOpen(item)} className={TABLE_STYLES.codeButton}>
      {item.code}
    </button>
  );
}

function RowMenu<T extends ServiceCatalogItem>({ item, kind, texts, onCommand }: { readonly item: T } & Omit<RowProps<T>, 'onOpen'>) {
  if (onCommand === null) return null;
  const toggle = toggleOf(item);
  const items: MenuItem[] = [
    { id: 'edit', label: C.edit, onSelect: () => onCommand('edit', item) },
    { id: toggle, label: toggleLabel()[toggle], onSelect: () => onCommand(toggle, item) },
  ];
  return (
    <div data-service-catalog-menu={`${kind}:${item.code}`}>
      <ActionMenu scrollable label={texts.moreActions(item.name)} items={items} />
    </div>
  );
}

interface ListProps<T> extends RowProps<T> {
  readonly items: readonly T[];
}

/**
 * Lista sobre `CollectionView` (G-1578): código, nombre, en la unidad su código UN/ECE y los tributarios, y estado; columnas
 * elegibles por usuario. En `medium` se ocultan por omisión los códigos de la unidad.
 */
function ServiceCatalogTable<T extends ServiceCatalogItem>({
  items,
  kind,
  texts,
  full,
  onCommand,
  onOpen,
  summary,
}: ListProps<T> & { readonly full: boolean; readonly summary: string }) {
  const session = useMdmSession();
  const units = kind === 'units';
  const columns: ReadonlyArray<CollectionColumn<T>> = [
    { id: 'code', label: COLUMNS.code, required: true, cellClassName: 'py-2 whitespace-nowrap', render: (item) => <CodeButton item={item} kind={kind} onOpen={onOpen} /> },
    { id: 'name', label: COLUMNS.name, primary: true, render: (item) => item.name },
    ...(units
      ? [
          { id: 'equivalence', label: COLUMNS.equivalence, cellClassName: 'whitespace-nowrap', render: (item: T) => unitEquivalence(item) },
          { id: 'unEce20Code', label: COLUMNS.unEce20Code, cellClassName: 'whitespace-nowrap', render: (item: T) => unitCodes(item)?.unEce20Code },
          { id: 'taxCodes', label: COLUMNS.taxCodes, render: (item: T) => unitCodes(item)?.taxCodes },
        ]
      : []),
    { id: 'status', label: COLUMNS.status, primary: true, cellClassName: 'py-2', render: (item) => <ServiceCatalogStatusTag isActive={item.isActive} /> },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey(`mdm.catalogo-servicios.${kind}`, session.userId),
    columns,
    defaultHidden: full ? [] : ['unEce20Code', 'taxCodes'],
  });
  return (
    <CollectionView
      label={texts.caption(items.length)}
      rows={items}
      rowKey={(item) => item.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowClassName={full ? TABLE_STYLES.rowOneLine : TABLE_STYLES.rowTwoLines}
      rowActions={onCommand === null ? undefined : { label: C.rowActions, render: (item) => <RowMenu item={item} kind={kind} texts={texts} onCommand={onCommand} /> }}
    />
  );
}

/** `compact`: lista de dos líneas, sin tablas a 320 px (WCAG 1.4.10). */
function ServiceCatalogCards<T extends ServiceCatalogItem>({ items, kind, texts, onCommand, onOpen }: ListProps<T>) {
  return (
    <ul aria-label={texts.title} className="flex flex-col gap-2">
      {items.map((item) => {
        const codes = unitCodes(item);
        return (
          <li key={item.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-title-medium break-words">{item.name}</span>
              <span className="break-all">
                <CodeButton item={item} kind={kind} onOpen={onOpen} />
              </span>
              {codes !== null && (
                <span className="text-body-medium text-on-surface-variant">
                  {`${COLUMNS.equivalence} ${unitEquivalence(item) ?? STATE.noEquivalence} · ${COLUMNS.unEce20Code} ${codes.unEce20Code} · ${COLUMNS.taxCodes} ${codes.taxCodes}`}
                </span>
              )}
              <ServiceCatalogStatusTag isActive={item.isActive} />
            </div>
            <RowMenu item={item} kind={kind} texts={texts} onCommand={onCommand} />
          </li>
        );
      })}
    </ul>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={3} rowClassName="h-12 w-full" />;
}

interface ContentProps<T> extends ListProps<T> {
  readonly loaded: boolean;
  readonly all: readonly T[];
  /** Texto aplicado en la barra: distingue «sin resultados» del catálogo vacío. */
  readonly text: string;
  readonly sizeClass: WindowSizeClass;
}

/**
 * Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). El contador va en la barra de resultados
 * de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
 */
function CatalogContent<T extends ServiceCatalogItem>({ loaded, all, items, text, sizeClass, kind, texts, onCommand, onOpen }: ContentProps<T>) {
  if (!loaded) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={texts.none} noneAtAll={texts.noneAtAll} hint={C.noneHint} />;
  const summary = texts.count(items.length);
  if (sizeClass !== 'compact') {
    return <ServiceCatalogTable items={items} kind={kind} texts={texts} full={sizeClass !== 'medium'} onCommand={onCommand} onOpen={onOpen} summary={summary} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <ServiceCatalogCards items={items} kind={kind} texts={texts} onCommand={onCommand} onOpen={onOpen} />
    </div>
  );
}

/** «Ver» de quien no edita: los datos de la fila en una hoja de detalles de solo lectura (`DetailsSheet`). */
function ServiceCatalogDetails({ item, kind, onClose }: { readonly item: ServiceCatalogItem; readonly kind: ServiceCatalogKind; readonly onClose: () => void }) {
  const codes = unitCodes(item);
  const items = [
    { label: COLUMNS.code, value: item.code },
    { label: COLUMNS.name, value: item.name },
    ...(codes === null
      ? []
      : [
          { label: COLUMNS.equivalence, value: unitEquivalence(item) ?? STATE.noEquivalence },
          { label: COLUMNS.unEce20Code, value: codes.unEce20Code },
          { label: COLUMNS.taxCodes, value: codes.taxCodes },
        ]),
    { label: COLUMNS.status, value: item.isActive ? STATE.active : STATE.inactive },
  ];
  return <DetailsSheet title={SERVICE_CATALOG_TEXTS[kind].viewTitle(item.name)} items={items} onClose={onClose} />;
}

interface DialogProps<T extends ServiceCatalogItem> {
  readonly dialog: OpenDialog<T>;
  readonly takenCodes: readonly string[];
  readonly cache: ServiceCatalogCache<T>;
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

function Dialog<T extends ServiceCatalogItem>({ dialog, takenCodes, cache, onCreated, onClose }: DialogProps<T>) {
  switch (dialog.kind) {
    case 'create':
      return <ServiceCatalogDialog item={null} takenCodes={takenCodes} cache={cache} onCreated={onCreated} onClose={onClose} />;
    case 'edit':
      return <ServiceCatalogDialog item={dialog.item} takenCodes={takenCodes} cache={cache} onCreated={onCreated} onClose={onClose} />;
    case 'view':
      return <ServiceCatalogDetails item={dialog.item} kind={cache.kind} onClose={onClose} />;
    case 'toggle':
      return <ToggleServiceCatalogDialog item={dialog.item} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

interface Props<T extends ServiceCatalogItem> {
  /** Lista completa del catálogo, con las desactivadas (SC-01 o SC-02 con `includeInactive=true`). */
  readonly catalog: UseQueryResult<ServiceCatalogList<T>>;
  readonly cache: ServiceCatalogCache<T>;
}

/**
 * P-SRV-04 «Categorías de servicio» y P-SRV-05 «Unidades de medida» (UI-MDM-003 §6): patrón de los catálogos de servicio.
 * Catálogo pequeño que carga completo al abrir (exento del filtro mínimo, ADR-0283 D3 propuesta y API-MDM-004 §4.3).
 * Por defecto se ven las activas; «Mostrar inactivos» suma las desactivadas sin otra consulta. Quien administra los
 * catálogos de servicio (`serviceCatalog.maintain` → `service.catalog_admin`: analista y responsable de MDM, D-996) da de
 * alta (nace inactiva), corrige, activa y desactiva; el resto consulta. El servidor decide igual (`403`).
 */
export function ServiceCatalogScreen<T extends ServiceCatalogItem>({ catalog, cache }: Props<T>) {
  const kind = cache.kind;
  const texts = SERVICE_CATALOG_TEXTS[kind];
  useDocumentTitle(texts.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const snackbar = useSnackbar();
  const sizeClass = useWindowSizeClass();
  const [showInactive, setShowInactive] = useState(false);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<OpenDialog<T>>(fallback, catalog.dataUpdatedAt);
  const canMaintain = session.can('serviceCatalog.maintain');
  const ownedByPlatform = useIsClientTenant() && kind === 'units';
  const items = all.filter((item) => (showInactive || item.isActive) && matchesLocalSearch(text, item));

  const onCommand = canMaintain
    ? (command: RowCommand, item: T) => {
        const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(kind, item.code));
        host.open(command === 'edit' ? { kind: 'edit', item } : { kind: 'toggle', item, action: command }, returnFocus);
      }
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (item: T): void => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(`[data-service-catalog-code="${kind}:${item.code}"]`);
    host.open(canMaintain ? { kind: 'edit', item } : { kind: 'view', item }, returnFocus);
  };

  // Lo recién creado nace inactivo: se encienden los inactivos para que se vea, y el aviso ofrece «Activar ahora» (RC-11).
  function onCreated(code: string): void {
    setShowInactive(true);
    snackbar.show({
      text: texts.created(code),
      action: {
        label: C.activateNow,
        onPress: () => {
          void cache.reload(code).then((fresh) => {
            if (fresh !== null && !fresh.isActive) host.open({ kind: 'toggle', item: fresh, action: 'activate' }, () => document.querySelector<HTMLElement>(menuSelector(kind, code)));
          });
        },
      },
    });
  }

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={texts.title}
          help={MDM_PAGE_HELP[kind === 'categories' ? 'serviceCategories' : 'unitsOfMeasure']}
          titleRef={heading}
          actions={
            <SectionToolbar
              action={
                canMaintain
                  ? {
                      kind: 'available',
                      label: texts.newItem,
                      onSelect: (trigger) => host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null)),
                    }
                  : // Sin el permiso de aprobación (API-MDM-004 SC-07 a SC-10) la acción se ve bloqueada con su motivo, como en
                    // el resto de la suite: sin ella, la pantalla parecía no permitir el mantenimiento sin decir por qué.
                    { kind: 'blocked', label: texts.newItem, reason: ownedByPlatform ? C.unitsOnlyPlatform : texts.onlyCatalogAdmin }
              }
            />
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey={`mdm.recientes.${kind}`}
          matches={(typed) => localSearchMatches(typed, all, setText, 'tag')}
        />
      }
      filters={<Switch label={C.showInactive} description={texts.showInactiveHelp} active={showInactive} onChange={setShowInactive} />}
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={texts.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={texts.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <CatalogContent loaded={catalog.data !== undefined} all={all} items={items} text={text} sizeClass={sizeClass} kind={kind} texts={texts} onCommand={onCommand} onOpen={onOpen} />
      )}
      {host.dialog !== null && <Dialog dialog={host.dialog} takenCodes={all.map((item) => item.code)} cache={cache} onCreated={onCreated} onClose={host.close} />}
    </ListPage>
  );
}
