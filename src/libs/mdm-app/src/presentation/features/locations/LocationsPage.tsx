import type { SiteLocation, SiteLocationIdentifier } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
  ActionMenu,
  Button,
  ChoiceChip,
  CollectionView,
  ListPage,
  ListSearchBar,
  ResultCount,
  TABLE_STYLES,
  useCollectionViewPreference,
  useDocumentTitle,
  useWindowSizeClass,
  viewPreferenceKey,
  type ChoiceOption,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { siteLocationQueries, useSiteLocationCache, type SiteLocationCache } from '../../../application/site-location-queries.ts';
import { EMPTY_LOCATION_SEARCH, LOCATION_TEXT_MAX, isLocationTextTooShort, locationSearchToParams, needsLocationFilter, parseLocationSearch, type LocationSearch } from '../../../domain/site-location-search.ts';
import { CursorListResults } from '../../common/CursorListResults.tsx';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { LocationDetailsSheet } from './LocationDetailsSheet.tsx';
import { AddLocationIdentifierSheet, EndLocationIdentifierDialog } from './LocationIdentifierDialogs.tsx';
import { LocationSheet } from './LocationSheet.tsx';
import { LocationStatus } from './LocationStatus.tsx';
import { LOCATION_TEXTS as T, LOCATION_TOGGLE_TEXTS } from './texts.ts';

type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'view' | 'edit' | 'addIdentifier' | 'deactivate' | 'activate'; readonly item: SiteLocation }
  | { readonly kind: 'endIdentifier'; readonly item: SiteLocation; readonly identifier: SiteLocationIdentifier };

type RowCommand = 'view' | 'edit' | 'addIdentifier' | 'deactivate' | 'activate';
type OnCommand = (command: RowCommand, item: SiteLocation) => void;

const codeSelector = (id: string): string => `[data-site-code="${id}"]`;
const menuSelector = (id: string): string => `[data-site-menu="${id}"] button[aria-haspopup="menu"]`;

const statusOptions = (): readonly ChoiceOption[] => [
  { id: 'active', name: T.statusActive },
  { id: 'inactive', name: T.statusInactive },
];

function whereOf(item: SiteLocation): string {
  return [item.address?.line1, item.geoPlace?.officialName ?? item.address?.localityText, item.countryCode].filter((part) => part !== undefined && part !== null && part !== '').join(', ');
}

function CodeButton({ item, onCommand }: { readonly item: SiteLocation; readonly onCommand: OnCommand }) {
  return (
    <button type="button" translate="no" aria-haspopup="dialog" data-site-code={item.id} onClick={() => onCommand('view', item)} className={TABLE_STYLES.codeButton}>
      {item.code}
    </button>
  );
}

function RowMenu({ item, canMaintain, onCommand }: { readonly item: SiteLocation; readonly canMaintain: boolean; readonly onCommand: OnCommand }) {
  const toggle: RowCommand = item.status === 'Active' ? 'deactivate' : 'activate';
  const commands: readonly RowCommand[] = canMaintain ? ['view', 'edit', 'addIdentifier', toggle] : ['view'];
  const items = commands.map((id): MenuItem => ({ id, label: T[id], onSelect: () => onCommand(id, item) }));
  return (
    <div data-site-menu={item.id}>
      <ActionMenu label={T.moreActions(item.code)} items={items} />
    </div>
  );
}

interface RowsProps {
  readonly rows: readonly SiteLocation[];
  readonly canMaintain: boolean;
  readonly typeNameOf: (code: string) => string;
  readonly onCommand: OnCommand;
}

function SiteTable({ rows, canMaintain, typeNameOf, onCommand, summary }: RowsProps & { readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<SiteLocation>> = [
    { id: 'code', label: T.code, required: true, cellClassName: 'whitespace-nowrap py-2', render: (item) => <CodeButton item={item} onCommand={onCommand} /> },
    { id: 'name', label: T.name, primary: true, cellClassName: 'py-2', render: (item) => item.name },
    { id: 'type', label: T.type, primary: true, cellClassName: 'py-2', render: (item) => typeNameOf(item.locationTypeCode) },
    { id: 'place', label: T.place, primary: true, cellClassName: 'py-2', render: whereOf },
    { id: 'status', label: T.status, primary: true, cellClassName: 'py-2', render: (item) => <LocationStatus item={item} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.sitios', session.userId), columns, defaultHidden: [] });
  return (
    <CollectionView
      label={T.caption}
      rows={rows}
      rowKey={(item) => item.id}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowClassName={TABLE_STYLES.rowTwoLines}
      rowActions={{ label: T.rowActions, render: (item) => <RowMenu item={item} canMaintain={canMaintain} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function SiteCards({ rows, canMaintain, typeNameOf, onCommand }: RowsProps) {
  return (
    <ul aria-label={T.caption} className="flex flex-col gap-2">
      {rows.map((item) => (
        <li key={item.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <CodeButton item={item} onCommand={onCommand} />
            <span className="text-body-medium break-words">{item.name}</span>
            <span className="text-body-small text-on-surface-variant">{`${typeNameOf(item.locationTypeCode)} · ${whereOf(item)}`}</span>
            <LocationStatus item={item} />
          </div>
          <RowMenu item={item} canMaintain={canMaintain} onCommand={onCommand} />
        </li>
      ))}
    </ul>
  );
}

interface DialogProps {
  readonly dialog: OpenDialog;
  readonly cache: SiteLocationCache;
  readonly canMaintain: boolean;
  readonly typeNameOf: (code: string) => string;
  readonly onClose: () => void;
  readonly onOpen: (dialog: OpenDialog, returnFocus: FocusTarget) => void;
  readonly onShow: (code: string) => void;
}

function ToggleDialog({ item, action, cache, onClose }: { readonly item: SiteLocation; readonly action: 'deactivate' | 'activate'; readonly cache: SiteLocationCache; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const request = { reason: null };
  return (
    <ToggleStatusDialog
      action={action}
      subject={item.code}
      identity={<p className="text-body-large text-on-surface">{item.name}</p>}
      version={item.version}
      texts={LOCATION_TOGGLE_TEXTS}
      conflictText={LOCATION_TOGGLE_TEXTS.conflict}
      notFoundSubject="el sitio"
      operations={{ deactivate: 'LO-05', activate: 'LO-06' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateSiteLocation(item.id, request, version) : gateway.activateSiteLocation(item.id, request, version))}
      reload={() => cache.reload(item.id)}
      afterWrite={cache.afterWrite}
      onClose={onClose}
    />
  );
}

function Dialog({ dialog, cache, canMaintain, typeNameOf, onClose, onOpen, onShow }: DialogProps) {
  switch (dialog.kind) {
    case 'create':
      return <LocationSheet item={null} cache={cache} onClose={onClose} onShow={onShow} />;
    case 'edit':
      return <LocationSheet item={dialog.item} cache={cache} onClose={onClose} onShow={onShow} />;
    case 'view': {
      const end = (item: SiteLocation, identifier: SiteLocationIdentifier): void => onOpen({ kind: 'endIdentifier', item, identifier }, () => document.querySelector<HTMLElement>(codeSelector(item.id)));
      return <LocationDetailsSheet locationId={dialog.item.id} code={dialog.item.code} typeNameOf={typeNameOf} onEnd={canMaintain ? end : null} onClose={onClose} />;
    }
    case 'addIdentifier':
      return <AddLocationIdentifierSheet location={dialog.item} cache={cache} onClose={onClose} />;
    case 'endIdentifier':
      return <EndLocationIdentifierDialog location={dialog.item} identifier={dialog.identifier} cache={cache} onClose={onClose} />;
    case 'deactivate':
    case 'activate':
      return <ToggleDialog item={dialog.item} action={dialog.kind} cache={cache} onClose={onClose} />;
  }
}

/**
 * «Sitios» (API-MDM-007; grupo Ubicaciones): almacenes, plantas, patios… que se registran una vez y usan varios socios. Abre vacía y
 * solo consulta con un filtro (ADR-0283). Los permisos son los de los establecimientos; el servidor decide igualmente.
 */
export function LocationsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const gateway = useMdmGateway();
  const compact = useWindowSizeClass() === 'compact';
  const cache = useSiteLocationCache();
  const [params, setParams] = useSearchParams();
  const search = parseLocationSearch(params);
  const applied = locationSearchToParams(search).toString() !== '';
  const needsFilter = needsLocationFilter(search);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const canMaintain = session.can('establishment.maintain');
  const types = useQuery(siteLocationQueries.types(gateway, session.role));
  const result = useInfiniteQuery({ ...siteLocationQueries.list(gateway, session.role, search), enabled: !needsFilter });
  const host = useDialogHost<OpenDialog>(fallback, result.dataUpdatedAt);
  const typeOptions = (types.data?.items ?? []).map((type) => ({ id: type.code, name: type.name }));
  const typeNameOf = (code: string): string => typeOptions.find((type) => type.id === code)?.name ?? code;

  const change = (next: Partial<LocationSearch>): void => setParams(locationSearchToParams({ ...search, ...next }));
  const clear = (): void => {
    setParams(new URLSearchParams());
    heading.current?.focus();
  };
  const onCommand: OnCommand = (command, item) => {
    const selector = command === 'view' ? codeSelector(item.id) : menuSelector(item.id);
    host.open({ kind: command, item }, () => document.querySelector<HTMLElement>(selector));
  };
  const openCreate = (event: { readonly currentTarget: HTMLElement }): void => {
    const trigger = event.currentTarget;
    host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null));
  };
  const rows = { canMaintain, typeNameOf, onCommand };

  return (
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.siteLocations}
          titleRef={heading}
          actions={
            canMaintain ? (
              <Button variant="tonal" onClick={openCreate}>
                {T.newLocation}
              </Button>
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={T.text}
          value={search.text ?? ''}
          maxLength={LOCATION_TEXT_MAX}
          recentKey="mdm.recientes.sitios"
          validate={(text) => (isLocationTextTooShort(text) ? T.textTooShort : null)}
          onSearch={(text) => change({ text: text.trim() === '' ? null : text.trim() })}
        />
      }
      filters={
        <>
          <ChoiceChip label={T.type} options={typeOptions} value={search.typeCode} anyText={T.typeAny} onChange={(typeCode) => change({ typeCode })} />
          <ChoiceChip label={T.status} options={statusOptions()} value={search.status} anyText={T.statusAny} onChange={(value) => change({ status: value === 'active' || value === 'inactive' ? value : null })} />
          {applied && (
            <Button onClick={clear} className="h-8">
              {T.clear}
            </Button>
          )}
        </>
      }
    >
      <CursorListResults
        needsFilter={needsFilter}
        applied={applied}
        result={result}
        compact={compact}
        texts={T}
        onClear={clear}
        cards={(items) => <SiteCards rows={items} {...rows} />}
        table={(items, summary) => <SiteTable rows={items} {...rows} summary={summary} />}
      />
      {host.dialog !== null && (
        <Dialog dialog={host.dialog} cache={cache} canMaintain={canMaintain} typeNameOf={typeNameOf} onClose={host.close} onOpen={host.open} onShow={(code) => setParams(locationSearchToParams({ ...EMPTY_LOCATION_SEARCH, text: code }))} />
      )}
    </ListPage>
  );
}
