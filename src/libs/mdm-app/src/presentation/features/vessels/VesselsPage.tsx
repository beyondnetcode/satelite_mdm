import { normalizeVesselSearch, type Vessel, type VesselPage } from '@mdm/contracts';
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
  joinClasses,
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
import { useCallback, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useVesselProductCache, vesselProductQueries, type VesselProductCache } from '../../../application/vessel-product-queries.ts';
import { vesselAvailability, type PickedShippingLine } from '../../../domain/vessel-product-form.ts';
import { EMPTY_VESSEL_SEARCH, parseVesselSearch, textIssue, vesselOptionsCount, vesselSearchIssue, vesselSearchToParams, type VesselSearch } from '../../../domain/vessel-product-search.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { shippingLineLabel, useAppliedShippingLine } from './ShippingLinePicker.tsx';
import { ToggleVesselDialog } from './ToggleVesselDialog.tsx';
import { VesselSearchDialog } from './VesselSearchDialog.tsx';
import { CorrectVesselImoSheet } from './CorrectVesselImoSheet.tsx';
import { VesselDetailsSheet } from './VesselDetailsSheet.tsx';
import { EditVesselSheet, NewVesselSheet } from './VesselSheets.tsx';
import { VESSEL_COLUMNS as C, VESSEL_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { CursorListResults } from '../../common/CursorListResults.tsx';
const SECONDARY = 'block text-body-small text-on-surface-variant';

const statusOptions = (): readonly ChoiceOption[] => [
  { id: 'active', name: T.statusActive },
  { id: 'inactive', name: T.statusInactive },
];

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'view'; readonly item: Vessel }
  | { readonly kind: 'edit'; readonly item: Vessel }
  | { readonly kind: 'correct'; readonly item: Vessel }
  | { readonly kind: 'toggle'; readonly item: Vessel; readonly action: 'deactivate' | 'activate' };

type RowCommand = 'view' | 'edit' | 'correct' | 'deactivate' | 'activate';
type OnCommand = (command: RowCommand, item: Vessel) => void;

interface Grants {
  readonly maintain: boolean;
  readonly correct: boolean;
}

function menuSelector(vesselId: string): string {
  return `[data-vessel-menu="${vesselId}"] button[aria-haspopup="menu"]`;
}

function imoSelector(vesselId: string): string {
  return `[data-vessel-imo="${vesselId}"]`;
}

/** El IMO de la fila abre la ficha (VS-03). */
function ImoButton({ item, onCommand }: { readonly item: Vessel; readonly onCommand: OnCommand }) {
  return (
    <button type="button" translate="no" aria-haspopup="dialog" data-vessel-imo={item.vesselId} onClick={() => onCommand('view', item)} className={joinClasses(TABLE_STYLES.codeButton, 'tabular-nums')}>
      {item.imoNumber}
    </button>
  );
}

/** Estado de la fila (`vesselAvailability`): el aviso de al lado dice por qué una nave está «No disponible». */
function StatusOf({ item }: { readonly item: Vessel }) {
  const availability = vesselAvailability(item);
  return <ActiveStatus active={availability === 'active'} activeText={T.active} inactiveText={availability === 'unavailable' ? T.unavailable : T.inactive} />;
}

/** Aviso de la fila (ADR-0301 D3.7): la naviera perdió el rol o no está activa; la nave sigue, pero hay que reasignarla. */
function RowWarning({ item }: { readonly item: Vessel }) {
  if (item.shippingLine.isEligible) return null;
  return (
    <span title={T.notEligibleHelp}>
      <StatusTag tone="attention" icon="warning" text={T.notEligible} />
    </span>
  );
}

function flagOf(item: Vessel): string {
  return item.flag.name === '' ? item.flag.code : item.flag.name;
}

function RowMenu({ item, grants, onCommand }: { readonly item: Vessel; readonly grants: Grants; readonly onCommand: OnCommand }) {
  const items: MenuItem[] = [{ id: 'view', label: T.view, onSelect: () => onCommand('view', item) }];
  if (grants.maintain) {
    items.push({ id: 'edit', label: T.edit, onSelect: () => onCommand('edit', item) });
    items.push(
      item.status === 'Active'
        ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', item) }
        : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', item) },
    );
  }
  if (grants.correct) items.push({ id: 'correct', label: T.correctImo, onSelect: () => onCommand('correct', item) });
  return (
    <div data-vessel-menu={item.vesselId}>
      <ActionMenu label={T.moreActions(item.imoNumber)} items={items} />
    </div>
  );
}

interface RowsProps {
  readonly rows: readonly Vessel[];
  readonly grants: Grants;
  readonly onCommand: OnCommand;
}

/** Columnas que `medium` oculta por omisión (la persona puede mostrarlas). */
const VESSEL_MEDIUM_HIDDEN: readonly string[] = ['flag', 'shippingLine'];

/** Lista desde `medium` sobre `CollectionView`: tabla, galería o compacta y columnas elegibles por usuario (G-1577). */
function VesselTable({ rows, grants, onCommand, size, summary }: RowsProps & { readonly size: WindowSizeClass; readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<Vessel>> = [
    { id: 'imo', label: C.imo, required: true, cellClassName: 'whitespace-nowrap py-2', render: (item) => <ImoButton item={item} onCommand={onCommand} /> },
    { id: 'name', label: C.name, primary: true, cellClassName: 'py-2', render: (item) => item.name },
    { id: 'flag', label: C.flag, primary: true, cellClassName: 'py-2', render: flagOf },
    { id: 'shippingLine', label: C.shippingLine, primary: true, cellClassName: 'py-2', render: (item) => <span translate="no">{shippingLineLabel(item.shippingLine)}</span> },
    {
      id: 'status',
      label: C.status,
      primary: true,
      cellClassName: 'py-2',
      render: (item) => (
        <span className="flex flex-col items-start gap-1">
          <StatusOf item={item} />
          <RowWarning item={item} />
        </span>
      ),
    },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.naves', session.userId),
    columns,
    defaultHidden: size === 'medium' ? VESSEL_MEDIUM_HIDDEN : [],
  });
  return (
    <CollectionView
      label={T.caption}
      rows={rows}
      rowKey={(item) => item.vesselId}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowClassName={TABLE_STYLES.rowTwoLines}
      rowActions={{ label: T.rowActions, render: (item) => <RowMenu item={item} grants={grants} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function VesselCards({ rows, grants, onCommand }: RowsProps) {
  return (
    <ul aria-label={T.caption} className="flex flex-col gap-2">
      {rows.map((item) => (
        <li key={item.vesselId} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span>
              <ImoButton item={item} onCommand={onCommand} />
            </span>
            <span className="text-body-medium break-words">{item.name}</span>
            <span className={SECONDARY} translate="no">
              {flagOf(item)} · {shippingLineLabel(item.shippingLine)}
            </span>
            <span className="flex flex-wrap gap-2">
              <StatusOf item={item} />
              <RowWarning item={item} />
            </span>
          </div>
          <RowMenu item={item} grants={grants} onCommand={onCommand} />
        </li>
      ))}
    </ul>
  );
}

interface ResultsProps {
  readonly search: VesselSearch;
  readonly applied: boolean;
  readonly result: UseInfiniteQueryResult<InfiniteData<VesselPage>>;
  readonly size: WindowSizeClass;
  readonly grants: Grants;
  readonly onCommand: OnCommand;
  readonly onClear: () => void;
}

/** Exactamente uno de: vacío inicial, qué falta, error con reintento, cargando, sin resultados o la lista. */
function Results({ search, applied, result, size, grants, onCommand, onClear }: ResultsProps) {
  return (
    <CursorListResults
      needsFilter={vesselSearchIssue(search) !== null}
      applied={applied}
      result={result}
      compact={size === 'compact'}
      texts={T}
      onClear={onClear}
      cards={(rows) => <VesselCards rows={rows} grants={grants} onCommand={onCommand} />}
      table={(rows, summary) => <VesselTable rows={rows} grants={grants} onCommand={onCommand} size={size} summary={summary} />}
    />
  );
}

interface FilterLineProps {
  readonly search: VesselSearch;
  readonly applied: boolean;
  readonly line: PickedShippingLine | null;
  readonly flagName: string | null;
  readonly onChange: (next: Partial<VesselSearch>) => void;
  readonly onClear: () => void;
}

/**
 * Línea de chips bajo la barra (UI-MDM-001 §5.2): lo aplicado en «Opciones de búsqueda» (naviera y bandera) como chips que se
 * quitan, «Con naviera no elegible» y el estado como chips de acceso directo, y «Quitar filtros».
 */
function FilterLine({ search, applied, line, flagName, onChange, onClear }: FilterLineProps) {
  const lineText = line === null || line.code === '' ? null : shippingLineLabel(line);
  const flagText = search.flagCountryCode === null ? null : (flagName ?? search.flagCountryCode);
  return (
    <>
      {search.shippingLinePartyId !== null && (
        <InputChip icon="directions_boat" label={T.shippingLineChip(lineText ?? '…')} removeLabel={T.removeShippingLine(lineText ?? '')} onRemove={() => onChange({ shippingLinePartyId: null })} />
      )}
      {flagText !== null && <InputChip icon="public" label={T.flagChip(flagText)} removeLabel={T.removeFlag(flagText)} onRemove={() => onChange({ flagCountryCode: null })} />}
      <ToggleChip label={T.ineligible} title={T.ineligibleHelp} selected={search.ineligible} onChange={(selected) => onChange({ ineligible: selected })} />
      <ChoiceChip label={T.status} options={statusOptions()} value={search.status} anyText={T.statusAny} onChange={(value) => onChange({ status: value === 'active' || value === 'inactive' ? value : null })} />
      {applied && (
        <Button onClick={onClear} className="h-8">
          {T.clear}
        </Button>
      )}
    </>
  );
}

function Dialog({ dialog, cache, onClose, onShow }: { readonly dialog: OpenDialog; readonly cache: VesselProductCache; readonly onClose: () => void; readonly onShow: (imo: string) => void }) {
  switch (dialog.kind) {
    case 'create':
      return <NewVesselSheet cache={cache} onClose={onClose} onShow={onShow} />;
    case 'view':
      return (
        <VesselDetailsSheet item={dialog.item} onClose={onClose}>
          <RowWarning item={dialog.item} />
        </VesselDetailsSheet>
      );
    case 'edit':
      return <EditVesselSheet item={dialog.item} cache={cache} onClose={onClose} />;
    case 'correct':
      return <CorrectVesselImoSheet item={dialog.item} cache={cache} onClose={onClose} onShow={onShow} />;
    case 'toggle':
      return <ToggleVesselDialog item={dialog.item} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

function dialogOf(command: RowCommand, item: Vessel): OpenDialog {
  if (command === 'deactivate' || command === 'activate') return { kind: 'toggle', item, action: command };
  return { kind: command, item };
}

/**
 * «Naves» (API-MDM-005 0.8.0 §3.12, PROP-MDM-009 §9.1, grupo Comercio exterior; `vessel.read`): las naves con su IMO, bandera y
 * naviera. Abre vacía y solo consulta con un filtro (ADR-0283, skill `listados-vacios-y-rango-fechas-unilog`); con
 * `vessel.maintain`, alta, edición, desactivación y reactivación; con `vessel.correct_identifier`, la corrección del IMO. El
 * servidor decide igualmente (`403`).
 */
export function VesselsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const gateway = useMdmGateway();
  const size = useWindowSizeClass();
  const cache = useVesselProductCache();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = parseVesselSearch(searchParams);
  const applied = vesselSearchToParams(search).toString() !== '';
  const [remembered, setRemembered] = useState<PickedShippingLine | null>(null);
  const line = useAppliedShippingLine(search.shippingLinePartyId, remembered);
  const panel = useAdvancedSearch();
  const optionsApplied = vesselOptionsCount(search);
  const countries = useQuery({ ...mdmQueries.countries(gateway, session.role), enabled: search.flagCountryCode !== null });
  const flagName = countries.data?.items.find((country) => country.alpha2 === search.flagCountryCode)?.officialName ?? null;
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const grants: Grants = { maintain: session.can('vessel.maintain'), correct: session.can('vessel.correctIdentifier') };
  const result = useInfiniteQuery({ ...vesselProductQueries.vessels(gateway, session.role, search), enabled: vesselSearchIssue(search) === null });
  const host = useDialogHost<OpenDialog>(fallback, result.dataUpdatedAt);

  const change = (next: Partial<VesselSearch>): void => setSearchParams(vesselSearchToParams({ ...search, ...next }));
  const clear = (): void => {
    setSearchParams(vesselSearchToParams(EMPTY_VESSEL_SEARCH));
    heading.current?.focus();
  };
  /** Tras crear o corregir el IMO: la lista busca esa nave, sin más filtros. */
  const show = (imo: string): void => {
    setSearchParams(vesselSearchToParams({ ...EMPTY_VESSEL_SEARCH, text: imo }));
  };
  const onCommand: OnCommand = (command, item) => {
    const selector = command === 'view' ? imoSelector(item.vesselId) : menuSelector(item.vesselId);
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(selector);
    host.open(dialogOf(command, item), returnFocus);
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
          help={MDM_PAGE_HELP.vessels}
          titleRef={heading}
          actions={
            grants.maintain ? (
              <Button variant="tonal" onClick={openCreate}>
                {T.newVessel}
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
          recentKey="mdm.recientes.naves"
          validate={(text) => (textIssue(text) === null ? null : T.textTooShort)}
          onSearch={(text) => change({ text: text === '' ? null : normalizeVesselSearch(text) })}
          options={{ label: T.searchOptionsApplied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
        />
      }
      filters={<FilterLine search={search} applied={applied} line={line} flagName={flagName} onChange={change} onClear={clear} />}
    >
      <Results search={search} applied={applied} result={result} size={size} grants={grants} onCommand={onCommand} onClear={clear} />
      {host.dialog !== null && <Dialog dialog={host.dialog} cache={cache} onClose={host.close} onShow={show} />}
      <VesselSearchDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={size === 'compact'}
        search={search}
        line={line}
        onApply={(next, picked) => {
          setRemembered(picked);
          setSearchParams(vesselSearchToParams(next));
          panel.hide();
        }}
      />
    </ListPage>
  );
}
