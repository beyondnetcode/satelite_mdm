import type { ExternalSystem, SystemOrigin } from '@mdm/contracts';
import {
  ActionMenu,
  ChoiceChip,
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
import { useExternalSystemCache, type ExternalSystemCache } from '../../../application/external-system-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { AssignmentsDialog } from '../business-units/AssignmentsDialog.tsx';
import { ExternalSystemDialog } from './ExternalSystemDialog.tsx';
import { ExternalSystemStatusTag } from './ExternalSystemStatusTag.tsx';
import { SystemOriginTag } from './SystemOriginTag.tsx';
import { ToggleExternalSystemDialog } from './ToggleExternalSystemDialog.tsx';
import { EXTERNAL_SYSTEM_COLUMNS as C, EXTERNAL_SYSTEM_TEXTS as T, ORIGIN_LABELS, entriesText } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Opciones del filtro de procedencia; sin elegir, se ven todas. */
const originOptions = () =>
  [
    { id: 'INTERNAL', name: ORIGIN_LABELS.INTERNAL },
    { id: 'GROUP', name: ORIGIN_LABELS.GROUP },
    { id: 'CUSTOMER', name: ORIGIN_LABELS.CUSTOMER },
  ] as const;

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly system: ExternalSystem }
  | { readonly kind: 'view'; readonly system: ExternalSystem }
  | { readonly kind: 'toggle'; readonly system: ExternalSystem; readonly action: 'deactivate' | 'activate' }
  | { readonly kind: 'units'; readonly system: ExternalSystem };

type RowCommand = 'edit' | 'deactivate' | 'activate';

/** Selector del botón del menú de una fila: el foco vuelve a él al cerrar un diálogo. */
function menuSelector(code: string): string {
  return `[data-external-system-menu="${code}"] button[aria-haspopup="menu"]`;
}

function codeSelector(code: string): string {
  return `[data-external-system-code="${code}"]`;
}

interface RowProps {
  /** `null` si la persona solo consulta: sin editar, desactivar ni reactivar. */
  readonly onCommand: ((command: RowCommand, system: ExternalSystem) => void) | null;
  /** «Ver unidades que lo usan» (BU-06 `?systemCode=`, PROP-MDM-006 §9.3): lectura, de todos. `null` con `mdm-api`, que no la sirve (G-741). */
  readonly onViewUnits: ((system: ExternalSystem) => void) | null;
  /** El código de la fila abre su hoja: editar para quien puede mantener, ver (solo lectura) para quien no. */
  readonly onOpen: (system: ExternalSystem) => void;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ system, onOpen }: { readonly system: ExternalSystem; readonly onOpen: (system: ExternalSystem) => void }) {
  return (
    <button type="button" aria-haspopup="dialog" data-external-system-code={system.code} onClick={() => onOpen(system)} className={TABLE_STYLES.codeButton}>
      {system.code}
    </button>
  );
}

function RowMenu({ system, onCommand, onViewUnits }: { readonly system: ExternalSystem } & Omit<RowProps, 'onOpen'>) {
  const maintain: MenuItem[] =
    onCommand === null
      ? []
      : [
          { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', system) },
          system.isActive
            ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', system) }
            : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', system) },
        ];
  // Solo los de la suite y del grupo se asignan a una unidad; uno de clientes conserva los usos que tenía (§3.8).
  const items: MenuItem[] = onViewUnits === null ? maintain : [...maintain, { id: 'units', label: T.viewUnits, onSelect: () => onViewUnits(system) }];
  if (items.length === 0) return null;
  return (
    <div data-external-system-menu={system.code}>
      <ActionMenu scrollable label={T.moreActions(system.name)} items={items} />
    </div>
  );
}

/**
 * Identificador del sistema (API-MDM-002 0.25.0, `organizacion_arch#ADR-0296` D4): el que acuña MDM y guardan los demás sistemas
 * (UMS lo usa como `MDMReferenceId`). Se ve completo y se puede seleccionar para copiarlo; sin él (un `mdm-api` anterior), nada.
 */
function SystemId({ system }: { readonly system: ExternalSystem }) {
  if (system.id === null) return null;
  return (
    <span className="block text-body-small text-on-surface-variant break-all whitespace-normal">
      {C.id}: <span className="tabular-nums select-all">{system.id}</span>
    </span>
  );
}

const instancesOf = (system: ExternalSystem) => entriesText(system.instances, T.noInstances, T.inactiveEntry);

/**
 * Lista de P-MDM-05 sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. En
 * `medium` se ocultan por omisión las instancias. Los tipos de objeto solo salen en la hoja de cada sistema.
 */
function ExternalSystemsTable({
  items,
  full,
  onCommand,
  onViewUnits,
  onOpen,
  summary,
}: { readonly items: readonly ExternalSystem[]; readonly full: boolean; readonly summary: string } & RowProps) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<ExternalSystem>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (system) => <CodeButton system={system} onOpen={onOpen} /> },
    {
      id: 'name',
      label: C.name,
      primary: true,
      render: (system) => (
        <>
          {system.name}
          {system.description !== null && <span className="block text-body-small text-on-surface-variant">{system.description}</span>}
          <SystemId system={system} />
        </>
      ),
    },
    { id: 'origin', label: C.origin, primary: true, render: (system) => <SystemOriginTag origin={system.origin} /> },
    { id: 'instances', label: C.instances, render: instancesOf },
    { id: 'status', label: C.status, primary: true, render: (system) => <ExternalSystemStatusTag isActive={system.isActive} /> },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.sistemas-externos', session.userId),
    columns,
    defaultHidden: full ? [] : ['instances'],
  });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(system) => system.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={onCommand === null && onViewUnits === null ? undefined : { label: T.rowActions, render: (system) => <RowMenu system={system} onCommand={onCommand} onViewUnits={onViewUnits} /> }}
    />
  );
}

/** Tarjetas de P-MDM-05 en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function ExternalSystemCards({ items, onCommand, onViewUnits, onOpen }: { readonly items: readonly ExternalSystem[] } & RowProps) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((system) => (
        <li key={system.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{system.name}</span>
            <span className="break-all">
              <CodeButton system={system} onOpen={onOpen} />
            </span>
            {system.description !== null && <span className="text-body-medium text-on-surface-variant">{system.description}</span>}
            <dl className="flex flex-col text-body-medium">
              {system.id !== null && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-on-surface-variant">{C.id}</dt>
                  <dd className="break-all tabular-nums select-all">{system.id}</dd>
                </div>
              )}
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.instances}</dt>
                <dd>{instancesOf(system)}</dd>
              </div>
            </dl>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <SystemOriginTag origin={system.origin} />
              <ExternalSystemStatusTag isActive={system.isActive} />
            </span>
          </div>
          <RowMenu system={system} onCommand={onCommand} onViewUnits={onViewUnits} />
        </li>
      ))}
    </ul>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={3} rowClassName="h-12 w-full" />;
}

interface ContentProps extends RowProps {
  readonly loaded: boolean;
  /** Origen elegido en el filtro: cambia el texto del vacío. */
  readonly origin: SystemOrigin | null;
  readonly all: readonly ExternalSystem[];
  readonly items: readonly ExternalSystem[];
  /** Texto aplicado en la barra: distingue «sin resultados» del catálogo vacío. */
  readonly text: string;
  readonly sizeClass: WindowSizeClass;
}

/** Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). */
function CatalogContent({ loaded, origin, all, items, text, sizeClass, onCommand, onViewUnits, onOpen }: ContentProps) {
  if (!loaded) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={origin === null ? T.none : T.noneWithOrigin} noneAtAll={T.noneAtAll} />;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(items.length);
  if (sizeClass !== 'compact') {
    return <ExternalSystemsTable items={items} full={sizeClass !== 'medium'} onCommand={onCommand} onViewUnits={onViewUnits} onOpen={onOpen} summary={summary} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <ExternalSystemCards items={items} onCommand={onCommand} onViewUnits={onViewUnits} onOpen={onOpen} />
    </div>
  );
}

/** «Ver» de quien no edita: los datos de la fila y del formulario en una hoja de detalles de solo lectura (`DetailsSheet`). */
function ExternalSystemDetails({ system, onClose }: { readonly system: ExternalSystem; readonly onClose: () => void }) {
  const items = [
    ...(system.id === null ? [] : [{ label: C.id, value: system.id }]),
    { label: C.code, value: system.code },
    { label: C.name, value: system.name },
    { label: C.description, value: system.description ?? T.noDescription },
    { label: C.origin, value: ORIGIN_LABELS[system.origin] },
    { label: C.instances, value: instancesOf(system) },
    { label: C.acceptsReferences, value: system.acceptsReferences ? T.yes : T.no },
    { label: C.objectTypes, value: entriesText(system.objectTypes, T.noObjectTypes, T.inactiveObjectType) },
    { label: C.status, value: system.isActive ? T.active : T.inactive },
  ];
  return <DetailsSheet title={T.viewTitle(system.name)} items={items} onClose={onClose} />;
}

interface DialogProps {
  readonly dialog: OpenDialog;
  readonly takenCodes: readonly string[];
  readonly cache: ExternalSystemCache;
  readonly onClose: () => void;
}

function Dialog({ dialog, takenCodes, cache, onClose }: DialogProps) {
  switch (dialog.kind) {
    case 'create':
      return <ExternalSystemDialog system={null} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'edit':
      return <ExternalSystemDialog system={dialog.system} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'view':
      return <ExternalSystemDetails system={dialog.system} onClose={onClose} />;
    case 'toggle':
      return <ToggleExternalSystemDialog system={dialog.system} action={dialog.action} cache={cache} onClose={onClose} />;
    case 'units':
      return <AssignmentsDialog filter={{ kind: 'system', code: dialog.system.code, name: dialog.system.name }} onClose={onClose} />;
  }
}

/**
 * P-MDM-05 «Sistemas externos» (G-564; API-MDM-002 §3.7; patrón de P-MDM-04): el catálogo sistema → instancias → tipos
 * de objeto con su estado; por defecto solo los activos, con «Mostrar inactivos». Quien administra (analista y
 * responsable, SUPUESTO) da de alta, edita agregando instancias y tipos, desactiva y reactiva; el resto consulta, sin
 * botones ni menús. El servidor decide igualmente (`403`).
 */
export function ExternalSystemsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const inApi = useInPartyApiArea();
  const sizeClass = useWindowSizeClass();
  const cache = useExternalSystemCache();
  const catalog = useQuery(mdmQueries.externalSystemCatalog(gateway));
  const [showInactive, setShowInactive] = useState(false);
  const [origin, setOrigin] = useState<SystemOrigin | null>(null);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  const canMaintain = session.can('externalSystem.maintain');
  const items = all.filter((system) => (showInactive || system.isActive) && (origin === null || system.origin === origin) && matchesLocalSearch(text, system));

  const onCommand = canMaintain
    ? (command: RowCommand, system: ExternalSystem) => {
        const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(system.code));
        host.open(command === 'edit' ? { kind: 'edit', system } : { kind: 'toggle', system, action: command }, returnFocus);
      }
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (system: ExternalSystem): void => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(codeSelector(system.code));
    host.open(canMaintain ? { kind: 'edit', system } : { kind: 'view', system }, returnFocus);
  };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.externalSystems}
          titleRef={heading}
          actions={
            canMaintain ? (
              <SectionToolbar action={{ kind: 'available', label: T.newSystem, onSelect: (trigger) => host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null)) }} />
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.sistemas"
          matches={(typed) => localSearchMatches(typed, all, setText, 'apps')}
        />
      }
      filters={
        <>
          <ChoiceChip
            label={T.originFilter}
            options={originOptions()}
            value={origin}
            anyText={T.originAny}
            onChange={(value) => setOrigin(originOptions().find((option) => option.id === value)?.id ?? null)}
          />
          <Switch label={T.showInactive} description={T.showInactiveHelp} active={showInactive} onChange={setShowInactive} />
        </>
      }
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <CatalogContent
          loaded={catalog.data !== undefined}
          origin={origin}
          all={all}
          items={items}
          text={text}
          sizeClass={sizeClass}
          onCommand={onCommand}
          onViewUnits={inApi ? null : (system) => host.open({ kind: 'units', system }, () => document.querySelector<HTMLElement>(menuSelector(system.code)))}
          onOpen={onOpen}
        />
      )}

      {host.dialog !== null && <Dialog dialog={host.dialog} takenCodes={all.map((system) => system.code)} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}
