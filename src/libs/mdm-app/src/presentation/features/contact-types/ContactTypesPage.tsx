import type { ContactType } from '@mdm/contracts';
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
import { useContactTypeCache, type ContactTypeCache } from '../../../application/contact-type-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { ContactTypeDialog } from './ContactTypeDialog.tsx';
import { ToggleContactTypeDialog } from './ToggleContactTypeDialog.tsx';
import { CONTACT_TYPE_COLUMNS as C, CONTACT_TYPE_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly type: ContactType }
  | { readonly kind: 'toggle'; readonly type: ContactType; readonly action: 'deactivate' | 'activate' };

type RowCommand = 'edit' | 'deactivate' | 'activate';
type OnCommand = (command: RowCommand, type: ContactType) => void;
/** El código de la fila abre su hoja: la de edición (la pantalla solo la ve quien mantiene el catálogo). */
type OnOpen = (type: ContactType) => void;

function menuSelector(code: string): string {
  return `[data-contact-type-menu="${code}"] button[aria-haspopup="menu"]`;
}

function codeSelector(code: string): string {
  return `[data-contact-type-code="${code}"]`;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ type, onOpen }: { readonly type: ContactType; readonly onOpen: OnOpen }) {
  return (
    <button type="button" aria-haspopup="dialog" data-contact-type-code={type.code} onClick={() => onOpen(type)} className={TABLE_STYLES.codeButton}>
      {type.code}
    </button>
  );
}

function StatusOf({ isActive }: { readonly isActive: boolean }) {
  return <ActiveStatus active={isActive} activeText={T.active} inactiveText={T.inactive} />;
}

function Description({ type }: { readonly type: ContactType }) {
  if (type.description !== null) return <>{type.description}</>;
  return (
    <span className="text-on-surface-variant">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{T.noDescription}</span>
    </span>
  );
}

function RowMenu({ type, onCommand }: { readonly type: ContactType; readonly onCommand: OnCommand }) {
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', type) },
    type.isActive
      ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', type) }
      : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', type) },
  ];
  return (
    <div data-contact-type-menu={type.code}>
      <ActionMenu scrollable label={T.moreActions(type.name)} items={items} />
    </div>
  );
}

/** Lista desde `medium` sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function ContactTypesTable({
  items,
  onCommand,
  onOpen,
  summary,
}: { readonly items: readonly ContactType[]; readonly onCommand: OnCommand; readonly onOpen: OnOpen; readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<ContactType>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (type) => <CodeButton type={type} onOpen={onOpen} /> },
    { id: 'name', label: C.name, primary: true, render: (type) => type.name },
    { id: 'description', label: C.description, render: (type) => <Description type={type} /> },
    { id: 'status', label: C.status, primary: true, render: (type) => <StatusOf isActive={type.isActive} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.tipos-contacto', session.userId), columns });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(type) => type.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={{ label: T.rowActions, render: (type) => <RowMenu type={type} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function ContactTypeCards({ items, onCommand, onOpen }: { readonly items: readonly ContactType[]; readonly onCommand: OnCommand; readonly onOpen: OnOpen }) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((type) => (
        <li key={type.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{type.name}</span>
            <span className="break-all">
              <CodeButton type={type} onOpen={onOpen} />
            </span>
            <span className="text-body-medium text-on-surface-variant">
              <Description type={type} />
            </span>
            <span>
              <StatusOf isActive={type.isActive} />
            </span>
          </div>
          <RowMenu type={type} onCommand={onCommand} />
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
  readonly all: readonly ContactType[];
  readonly items: readonly ContactType[];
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
  if (!compact) return <ContactTypesTable items={items} onCommand={onCommand} onOpen={onOpen} summary={summary} />;
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <ContactTypeCards items={items} onCommand={onCommand} onOpen={onOpen} />
    </div>
  );
}

function Dialog({ dialog, takenCodes, cache, onClose }: { readonly dialog: OpenDialog; readonly takenCodes: readonly string[]; readonly cache: ContactTypeCache; readonly onClose: () => void }) {
  switch (dialog.kind) {
    case 'create':
      return <ContactTypeDialog type={null} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'edit':
      return <ContactTypeDialog type={dialog.type} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'toggle':
      return <ToggleContactTypeDialog type={dialog.type} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

/**
 * Contenido de P-MDM-09 para quien administra el catálogo: lista con «Mostrar inactivos», alta, edición, desactivación y
 * reactivación. El servidor decide igualmente (`403`).
 */
function ContactTypesCatalog() {
  const gateway = useMdmGateway();
  const compact = useWindowSizeClass() === 'compact';
  const cache = useContactTypeCache();
  const catalog = useQuery(mdmQueries.contactTypeCatalog(gateway));
  const [showInactive, setShowInactive] = useState(false);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  const items = all.filter((type) => (showInactive || type.isActive) && matchesLocalSearch(text, { ...type, extra: [type.description] }));

  const onCommand: OnCommand = (command, type) => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(type.code));
    host.open(command === 'edit' ? { kind: 'edit', type } : { kind: 'toggle', type, action: command }, returnFocus);
  };

  // El código abre la hoja de edición de la fila (quien no mantiene el catálogo no llega a la lista). Al cerrar, el foco
  // vuelve al código.
  const onOpen: OnOpen = (type) => host.open({ kind: 'edit', type }, () => document.querySelector<HTMLElement>(codeSelector(type.code)));

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.contactTypes}
          titleRef={heading}
          actions={
            <Button
              variant="tonal"
              onClick={(event) => {
                const trigger = event.currentTarget;
                host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null));
              }}
            >
              {T.newContactType}
            </Button>
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.tipos-de-contacto"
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
      {host.dialog !== null && <Dialog dialog={host.dialog} takenCodes={all.map((type) => type.code)} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}

/**
 * P-MDM-09 «Tipos de contacto» (API-MDM-002 0.20.0 §3.11; patrón de P-MDM-04 «Tipos de rol»): el catálogo `ContactType`
 * con código, nombre, descripción y estado. Solo para quien administra los catálogos (`party.catalog_admin`, supuesto
 * `contactType.maintain`): sin el permiso no figura en el riel y, si se llega por dirección, se explica.
 */
export function ContactTypesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  // Solo para que el `h1` lleve `tabIndex=-1` (enfocable por programa), como antes de migrar a `PageHeader`.
  const heading = useRef<HTMLHeadingElement>(null);
  if (session.can('contactType.maintain')) return <ContactTypesCatalog />;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={T.title} help={MDM_PAGE_HELP.contactTypes} titleRef={heading} />
      <p className="max-w-prose text-body-large">{T.noPermission}</p>
    </div>
  );
}
