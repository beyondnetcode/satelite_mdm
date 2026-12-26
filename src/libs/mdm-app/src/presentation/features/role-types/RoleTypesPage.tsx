import type { PartyRoleType } from '@mdm/contracts';
import {
  ActionMenu,
  Button,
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
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useRoleTypeCache, type RoleTypeCache } from '../../../application/role-type-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { RoleTypeDialog } from './RoleTypeDialog.tsx';
import { RoleTypeStatusTag } from './RoleTypeStatusTag.tsx';
import { ToggleRoleTypeDialog } from './ToggleRoleTypeDialog.tsx';
import { ROLE_TYPE_COLUMNS as C, ROLE_TYPE_TEXTS as T, NATURE_LABEL, partyTypesText } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly type: PartyRoleType }
  | { readonly kind: 'view'; readonly type: PartyRoleType }
  | { readonly kind: 'toggle'; readonly type: PartyRoleType; readonly action: 'deactivate' | 'activate' };

type RowCommand = 'edit' | 'deactivate' | 'activate';

/** Selector del botón del menú de una fila: el foco vuelve a él al cerrar un diálogo. */
function menuSelector(code: string): string {
  return `[data-role-type-menu="${code}"] button[aria-haspopup="menu"]`;
}

function codeSelector(code: string): string {
  return `[data-role-type-code="${code}"]`;
}

interface RowProps {
  /** `null` si la persona solo consulta: sin menú por fila. */
  readonly onCommand: ((command: RowCommand, type: PartyRoleType) => void) | null;
  /** El código de la fila abre su hoja: editar para quien puede mantener, ver (solo lectura) para quien no. */
  readonly onOpen: (type: PartyRoleType) => void;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ type, onOpen }: { readonly type: PartyRoleType; readonly onOpen: (type: PartyRoleType) => void }) {
  return (
    <button type="button" aria-haspopup="dialog" data-role-type-code={type.code} onClick={() => onOpen(type)} className={TABLE_STYLES.codeButton}>
      {type.code}
    </button>
  );
}

function RowMenu({ type, onCommand }: { readonly type: PartyRoleType } & Pick<RowProps, 'onCommand'>) {
  if (onCommand === null) return null;
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', type) },
    type.isActive
      ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', type) }
      : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', type) },
  ];
  return (
    <div data-role-type-menu={type.code}>
      <ActionMenu scrollable label={T.moreActions(type.name)} items={items} />
    </div>
  );
}

function Edifact({ type }: { readonly type: PartyRoleType }) {
  if (type.unEdifact3035Code !== null) return <span className="tabular-nums">{type.unEdifact3035Code}</span>;
  return (
    <span className="text-on-surface-variant">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{T.noCode}</span>
    </span>
  );
}

/**
 * Lista de P-MDM-04 (UI-MDM-001 §3.7) sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por
 * usuario. En `medium` se ocultan por omisión EDIFACT y fiscal.
 */
function RoleTypesTable({ items, full, onCommand, onOpen, summary }: { readonly items: readonly PartyRoleType[]; readonly full: boolean; readonly summary: string } & RowProps) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<PartyRoleType>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (type) => <CodeButton type={type} onOpen={onOpen} /> },
    {
      id: 'name',
      label: C.name,
      primary: true,
      render: (type) => (
        <>
          {type.name}
          {type.description !== null && <span className="block text-body-small text-on-surface-variant">{type.description}</span>}
        </>
      ),
    },
    { id: 'edifact', label: C.edifact, render: (type) => <Edifact type={type} /> },
    { id: 'partyTypes', label: C.partyTypes, primary: true, render: (type) => partyTypesText(type.allowedPartyTypes) },
    { id: 'fiscal', label: C.fiscal, render: (type) => (type.requiresFiscalIdentifier ? T.yes : T.no) },
    { id: 'nature', label: C.nature, render: (type) => NATURE_LABEL[type.nature] },
    { id: 'status', label: C.status, primary: true, render: (type) => <RoleTypeStatusTag isActive={type.isActive} /> },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.tipos-rol', session.userId),
    columns,
    defaultHidden: full ? [] : ['edifact', 'fiscal', 'nature'],
  });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(type) => type.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={onCommand === null ? undefined : { label: T.rowActions, render: (type) => <RowMenu type={type} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas de P-MDM-04 en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function RoleTypeCards({ items, onCommand, onOpen }: { readonly items: readonly PartyRoleType[] } & RowProps) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((type) => (
        <li key={type.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{type.name}</span>
            <span className="break-all">
              <CodeButton type={type} onOpen={onOpen} />
            </span>
            {type.description !== null && <span className="text-body-medium text-on-surface-variant">{type.description}</span>}
            <dl className="flex flex-col text-body-medium">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.edifact}</dt>
                <dd>
                  <Edifact type={type} />
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.partyTypes}</dt>
                <dd>{partyTypesText(type.allowedPartyTypes)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.fiscal}</dt>
                <dd>{type.requiresFiscalIdentifier ? T.yes : T.no}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.nature}</dt>
                <dd>{NATURE_LABEL[type.nature]}</dd>
              </div>
            </dl>
            <span>
              <RoleTypeStatusTag isActive={type.isActive} />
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
  return <SkeletonRows count={5} rowClassName="h-12 w-full" />;
}

function Results({ items, sizeClass, onCommand, onOpen }: { readonly items: readonly PartyRoleType[]; readonly sizeClass: WindowSizeClass } & RowProps) {
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(items.length);
  if (sizeClass !== 'compact') return <RoleTypesTable items={items} full={sizeClass !== 'medium'} onCommand={onCommand} onOpen={onOpen} summary={summary} />;
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <RoleTypeCards items={items} onCommand={onCommand} onOpen={onOpen} />
    </div>
  );
}

interface ContentProps extends RowProps {
  readonly loaded: boolean;
  readonly all: readonly PartyRoleType[];
  readonly items: readonly PartyRoleType[];
  /** Texto aplicado en la barra: distingue «sin resultados» del catálogo vacío. */
  readonly text: string;
  readonly sizeClass: WindowSizeClass;
}

/** Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). */
function CatalogContent({ loaded, all, items, text, sizeClass, onCommand, onOpen }: ContentProps) {
  if (!loaded) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={T.none} noneAtAll={T.noneAtAll} />;
  return <Results items={items} sizeClass={sizeClass} onCommand={onCommand} onOpen={onOpen} />;
}

/** «Ver» de quien no edita: los datos de la fila en una hoja de detalles de solo lectura (`DetailsSheet`). */
function RoleTypeDetails({ type, onClose }: { readonly type: PartyRoleType; readonly onClose: () => void }) {
  const items = [
    { label: C.code, value: type.code },
    { label: C.name, value: type.name },
    { label: C.description, value: type.description ?? T.noDescription },
    { label: C.edifact, value: type.unEdifact3035Code ?? T.noCode },
    { label: C.partyTypes, value: partyTypesText(type.allowedPartyTypes) },
    { label: C.fiscal, value: type.requiresFiscalIdentifier ? T.yes : T.no },
    { label: C.nature, value: NATURE_LABEL[type.nature] },
    { label: C.status, value: type.isActive ? T.active : T.inactive },
  ];
  return <DetailsSheet title={T.viewTitle(type.name)} items={items} onClose={onClose} />;
}

interface DialogProps {
  readonly dialog: OpenDialog;
  readonly takenCodes: readonly string[];
  readonly cache: RoleTypeCache;
  readonly onClose: () => void;
}

function Dialog({ dialog, takenCodes, cache, onClose }: DialogProps) {
  switch (dialog.kind) {
    case 'create':
      return <RoleTypeDialog type={null} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'edit':
      return <RoleTypeDialog type={dialog.type} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'view':
      return <RoleTypeDetails type={dialog.type} onClose={onClose} />;
    case 'toggle':
      return <ToggleRoleTypeDialog type={dialog.type} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

/**
 * P-MDM-04 «Tipos de rol» (US-MDM-014, D-046; UX-MDM-001 §5.7; UI-MDM-001 §3.7): el catálogo `PartyRoleType` con
 * código, nombre, código UN/EDIFACT 3035, tipos de parte, «exige identificador fiscal» y estado; por defecto solo los
 * activos, con «Mostrar inactivos». Quien administra (analista y responsable, SUPUESTO) da de alta, edita, desactiva y
 * reactiva; el resto consulta, sin botones ni menús. El servidor decide igualmente (`403`).
 */
export function RoleTypesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const sizeClass = useWindowSizeClass();
  const cache = useRoleTypeCache();
  const catalog = useQuery(mdmQueries.roleTypeCatalog(gateway));
  const [showInactive, setShowInactive] = useState(false);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  const canMaintain = session.can('roleType.maintain');
  const items = all.filter((type) => (showInactive || type.isActive) && matchesLocalSearch(text, type));

  const onCommand = canMaintain
    ? (command: RowCommand, type: PartyRoleType) => {
        const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(type.code));
        host.open(command === 'edit' ? { kind: 'edit', type } : { kind: 'toggle', type, action: command }, returnFocus);
      }
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (type: PartyRoleType): void => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(codeSelector(type.code));
    host.open(canMaintain ? { kind: 'edit', type } : { kind: 'view', type }, returnFocus);
  };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.roleTypes}
          titleRef={heading}
          actions={
            canMaintain ? (
              <Button
                variant="tonal"
                onClick={(event) => {
                  const trigger = event.currentTarget;
                  host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null));
                }}
              >
                {T.newRoleType}
              </Button>
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.tipos-de-rol"
          matches={(typed) => localSearchMatches(typed, all, setText)}
        />
      }
      filters={<Switch label={T.showInactive} active={showInactive} onChange={setShowInactive} />}
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <CatalogContent loaded={catalog.data !== undefined} all={all} items={items} text={text} sizeClass={sizeClass} onCommand={onCommand} onOpen={onOpen} />
      )}

      {host.dialog !== null && <Dialog dialog={host.dialog} takenCodes={all.map((type) => type.code)} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}
