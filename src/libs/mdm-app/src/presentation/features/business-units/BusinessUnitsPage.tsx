import type { BusinessUnit } from '@mdm/contracts';
import {
  ActiveStatus,
  ActionMenu,
  Button,
  CollectionView,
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
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { useBusinessUnitCache, type BusinessUnitCache } from '../../../application/business-unit-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { AssignmentsDialog } from './AssignmentsDialog.tsx';
import { BusinessUnitDialog } from './BusinessUnitDialog.tsx';
import { ToggleBusinessUnitDialog } from './ToggleBusinessUnitDialog.tsx';
import { BUSINESS_UNIT_COLUMNS as C, BUSINESS_UNIT_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly unit: BusinessUnit }
  | { readonly kind: 'toggle'; readonly unit: BusinessUnit; readonly action: 'deactivate' | 'activate' }
  | { readonly kind: 'companies'; readonly unit: BusinessUnit };

type RowCommand = 'edit' | 'deactivate' | 'activate' | 'companies';
type OnCommand = (command: RowCommand, unit: BusinessUnit) => void;
/** El código de la fila abre su hoja: la de edición (la pantalla solo la ve quien mantiene el catálogo). */
type OnOpen = (unit: BusinessUnit) => void;

function menuSelector(code: string): string {
  return `[data-business-unit-catalog-menu="${code}"] button[aria-haspopup="menu"]`;
}

function codeSelector(code: string): string {
  return `[data-business-unit-code="${code}"]`;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ unit, onOpen }: { readonly unit: BusinessUnit; readonly onOpen: OnOpen }) {
  return (
    <button type="button" aria-haspopup="dialog" data-business-unit-code={unit.code} onClick={() => onOpen(unit)} className={TABLE_STYLES.codeButton}>
      {unit.code}
    </button>
  );
}

function StatusOf({ isActive }: { readonly isActive: boolean }) {
  return <ActiveStatus active={isActive} activeText={T.active} inactiveText={T.inactive} />;
}

function Description({ unit }: { readonly unit: BusinessUnit }) {
  if (unit.description !== null) return <>{unit.description}</>;
  return (
    <span className="text-on-surface-variant">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{T.noDescription}</span>
    </span>
  );
}

function RowMenu({ unit, onCommand }: { readonly unit: BusinessUnit; readonly onCommand: OnCommand }) {
  const session = useMdmSession();
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', unit) },
    unit.isActive
      ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', unit) }
      : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', unit) },
    // BU-UC-06: BU-06 con la unidad como filtro (ADR-0283), solo para quien ve organizaciones (D-133).
    ...(session.can('party.read') ? [{ id: 'companies', label: T.viewCompanies, onSelect: () => onCommand('companies', unit) }] : []),
  ];
  return (
    <div data-business-unit-catalog-menu={unit.code}>
      <ActionMenu scrollable label={T.moreActions(unit.name)} items={items} />
    </div>
  );
}

/** Lista desde `medium` sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function BusinessUnitsTable({
  items,
  onCommand,
  onOpen,
  summary,
}: { readonly items: readonly BusinessUnit[]; readonly onCommand: OnCommand; readonly onOpen: OnOpen; readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<BusinessUnit>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (unit) => <CodeButton unit={unit} onOpen={onOpen} /> },
    { id: 'name', label: C.name, primary: true, render: (unit) => unit.name },
    { id: 'description', label: C.description, render: (unit) => <Description unit={unit} /> },
    { id: 'status', label: C.status, primary: true, render: (unit) => <StatusOf isActive={unit.isActive} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.unidades-negocio', session.userId), columns });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(unit) => unit.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={{ label: T.rowActions, render: (unit) => <RowMenu unit={unit} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function BusinessUnitCards({ items, onCommand, onOpen }: { readonly items: readonly BusinessUnit[]; readonly onCommand: OnCommand; readonly onOpen: OnOpen }) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((unit) => (
        <li key={unit.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{unit.name}</span>
            <span className="break-all">
              <CodeButton unit={unit} onOpen={onOpen} />
            </span>
            <span className="text-body-medium text-on-surface-variant">
              <Description unit={unit} />
            </span>
            <span>
              <StatusOf isActive={unit.isActive} />
            </span>
          </div>
          <RowMenu unit={unit} onCommand={onCommand} />
        </li>
      ))}
    </ul>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={4} rowClassName="h-12 w-full" />;
}

interface ContentProps {
  readonly loaded: boolean;
  readonly all: readonly BusinessUnit[];
  readonly items: readonly BusinessUnit[];
  /** Texto aplicado en la barra: distingue «sin resultados» del catálogo vacío. */
  readonly text: string;
  readonly compact: boolean;
  readonly onCommand: OnCommand;
  readonly onOpen: OnOpen;
}

/** Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). */
function CatalogContent({ loaded, all, items, text, compact, onCommand, onOpen }: ContentProps) {
  if (!loaded) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={T.none} noneAtAll={T.noneAtAll} />;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(items.length);
  if (!compact) return <BusinessUnitsTable items={items} onCommand={onCommand} onOpen={onOpen} summary={summary} />;
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <BusinessUnitCards items={items} onCommand={onCommand} onOpen={onOpen} />
    </div>
  );
}

function Dialog({ dialog, takenCodes, cache, onClose }: { readonly dialog: OpenDialog; readonly takenCodes: readonly string[]; readonly cache: BusinessUnitCache; readonly onClose: () => void }) {
  switch (dialog.kind) {
    case 'create':
      return <BusinessUnitDialog unit={null} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'edit':
      return <BusinessUnitDialog unit={dialog.unit} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'toggle':
      return <ToggleBusinessUnitDialog unit={dialog.unit} action={dialog.action} cache={cache} onClose={onClose} />;
    case 'companies':
      return <AssignmentsDialog filter={{ kind: 'unit', code: dialog.unit.code, name: dialog.unit.name }} onClose={onClose} />;
  }
}

/**
 * Contenido de P-MDM-10 para quien administra el catálogo: lista con «Mostrar inactivas», alta, edición, desactivación,
 * reactivación y «Ver empresas» (BU-06). El servidor decide igualmente (`403`).
 */
function BusinessUnitsCatalog() {
  const gateway = useMdmGateway();
  const compact = useWindowSizeClass() === 'compact';
  const cache = useBusinessUnitCache();
  const catalog = useQuery(mdmQueries.businessUnitCatalog(gateway));
  const [showInactive, setShowInactive] = useState(false);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  const items = all.filter((unit) => (showInactive || unit.isActive) && matchesLocalSearch(text, { ...unit, extra: [unit.description] }));

  const onCommand: OnCommand = (command, unit) => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(unit.code));
    host.open(command === 'edit' || command === 'companies' ? { kind: command, unit } : { kind: 'toggle', unit, action: command }, returnFocus);
  };

  // El código abre la hoja de edición de la fila (quien no mantiene el catálogo no llega a la lista). Al cerrar, el foco
  // vuelve al código.
  const onOpen: OnOpen = (unit) => host.open({ kind: 'edit', unit }, () => document.querySelector<HTMLElement>(codeSelector(unit.code)));

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.businessUnits}
          titleRef={heading}
          actions={
            <Button
              variant="tonal"
              onClick={(event) => {
                const trigger = event.currentTarget;
                host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null));
              }}
            >
              {T.newBusinessUnit}
            </Button>
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.unidades-de-negocio"
          matches={(typed) => localSearchMatches(typed, all, setText, 'person')}
        />
      }
      filters={<Switch label={T.showInactive} active={showInactive} onChange={setShowInactive} />}
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <CatalogContent loaded={catalog.data !== undefined} all={all} items={items} text={text} compact={compact} onCommand={onCommand} onOpen={onOpen} />
      )}

      {host.dialog !== null && <Dialog dialog={host.dialog} takenCodes={all.map((unit) => unit.code)} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}

/**
 * P-MDM-10 «Unidades de negocio» (PROP-MDM-006 §9.3; patrón de P-MDM-09 «Tipos de contacto»): el catálogo `BusinessUnit`
 * (C-27 a C-31) con código, nombre, descripción y estado. Se lista entero (DA-12, exento de D-090). Solo para quien administra los catálogos (`party.catalog_admin`, supuesto
 * `businessUnit.maintain`): sin el permiso no figura en el riel y, si se llega por dirección, se explica.
 */
export function BusinessUnitsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  // Solo para que el `h1` lleve `tabIndex=-1` (enfocable por programa), como antes de migrar a `PageHeader`.
  const heading = useRef<HTMLHeadingElement>(null);
  if (session.can('businessUnit.maintain')) return <BusinessUnitsCatalog />;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={T.title} help={MDM_PAGE_HELP.businessUnits} titleRef={heading} />
      <p className="max-w-prose text-body-large">{T.noPermission}</p>
    </div>
  );
}
