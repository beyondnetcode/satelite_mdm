import { type PortInstitution, type PortInstitutionPage } from '@mdm/contracts';
import { ActiveStatus, ActionMenu, CollectionView, ResultCount, TABLE_STYLES, joinClasses, useCollectionViewPreference, viewPreferenceKey, type CollectionColumn, type MenuItem } from '@suite/ui';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { useMdmSession } from '../../../application/session-context.ts';
import { hasPortInstitutionFilters, portInstitutionSearchIssue, type PortInstitutionSearch } from '../../../domain/port-institution-search.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { institutionLabel, portLabel } from './PortInstitutionPickers.tsx';
import { PORT_INSTITUTION_COLUMNS as C, PORT_INSTITUTION_TEXTS as T } from './texts.ts';
import { CursorListResults } from '../../common/CursorListResults.tsx';
/* Resultados de «Asociaciones portuarias»: filas con su menú, tabla o tarjetas y su espera, error o vacío (G-1867). */

const SECONDARY = 'block text-body-small text-on-surface-variant';

export type RowCommand = 'edit' | 'deactivate' | 'activate';
export type OnCommand = (command: RowCommand, item: PortInstitution) => void;
/** El código de la fila abre su hoja: editar para quien puede mantener, ver (solo lectura) para quien no. */
export type OnOpen = (item: PortInstitution) => void;

export function menuSelector(code: string): string {
  return `[data-port-institution-menu="${code}"] button[aria-haspopup="menu"]`;
}

export function codeSelector(code: string): string {
  return `[data-port-institution-code="${code}"]`;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ item, onOpen }: { readonly item: PortInstitution; readonly onOpen: OnOpen }) {
  return (
    <button type="button" translate="no" aria-haspopup="dialog" data-port-institution-code={item.code} onClick={() => onOpen(item)} className={joinClasses(TABLE_STYLES.codeButton, 'tabular-nums')}>
      {item.code}
    </button>
  );
}

function StatusOf({ item }: { readonly item: PortInstitution }) {
  return <ActiveStatus active={item.status === 'Active'} activeText={T.active} inactiveText={T.inactive} />;
}

/** Avisos de la fila (§3.3, §6): la asociación sigue, pero no se podría crear ni reactivar así. */
export function RowWarnings({ item }: { readonly item: PortInstitution }) {
  if (item.port.isActive && item.institution.isEligible) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {!item.port.isActive && <StatusTag tone="attention" icon="warning" text={T.portInactive} />}
      {!item.institution.isEligible && (
        <span title={T.institutionNotEligibleHelp}>
          <StatusTag tone="attention" icon="warning" text={T.institutionNotEligible} />
        </span>
      )}
    </span>
  );
}

function Gisis({ value }: { readonly value: string | null }) {
  if (value !== null) return <span translate="no" className="tabular-nums">{value}</span>;
  return (
    <span className="text-on-surface-variant">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{T.noGisis}</span>
    </span>
  );
}

function RowMenu({ item, onCommand }: { readonly item: PortInstitution; readonly onCommand: OnCommand }) {
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', item) },
    item.status === 'Active'
      ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', item) }
      : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', item) },
  ];
  return (
    <div data-port-institution-menu={item.code}>
      <ActionMenu label={T.moreActions(item.code)} items={items} />
    </div>
  );
}

interface RowsProps {
  readonly rows: readonly PortInstitution[];
  /** Sin `logistics.maintain` no hay menú por fila: el servidor decide igualmente (`403`). */
  readonly onCommand: OnCommand | null;
  readonly onOpen: OnOpen;
}

/** Columnas que `medium` oculta por omisión: allí puerto e institución van bajo la descripción. */
const PORT_INSTITUTION_MEDIUM_HIDDEN: readonly string[] = ['port', 'institution'];

/** Lista de instituciones portuarias sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles. */
function PortInstitutionTable({ rows, onCommand, onOpen, size, summary }: RowsProps & { readonly size: WindowSizeClass; readonly summary: string }) {
  const session = useMdmSession();
  const full = size !== 'medium';
  const columns: ReadonlyArray<CollectionColumn<(typeof rows)[number]>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'py-2 whitespace-nowrap', render: (item) => <CodeButton item={item} onOpen={onOpen} /> },
    {
      id: 'description',
      label: C.description,
      primary: true,
      cellClassName: 'py-2',
      render: (item) => (
        <>
          {item.description}
          {!full && (
            <span className={SECONDARY} translate="no">
              {portLabel(item.port)} · {institutionLabel(item.institution)}
            </span>
          )}
        </>
      ),
    },
    { id: 'port', label: C.port, primary: true, cellClassName: 'py-2', render: (item) => <span translate="no">{portLabel(item.port)}</span> },
    { id: 'institution', label: C.institution, primary: true, cellClassName: 'py-2', render: (item) => <span translate="no">{institutionLabel(item.institution)}</span> },
    { id: 'gisis', label: C.gisis, cellClassName: 'py-2', render: (item) => <Gisis value={item.gisisNumber} /> },
    {
      id: 'status',
      label: C.status,
      primary: true,
      cellClassName: 'py-2',
      render: (item) => (
        <span className="flex flex-col items-start gap-1">
          <StatusOf item={item} />
          <RowWarnings item={item} />
        </span>
      ),
    },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.instituciones-portuarias', session.userId),
    columns,
    defaultHidden: full ? [] : PORT_INSTITUTION_MEDIUM_HIDDEN,
  });
  return (
    <CollectionView
      label={T.caption}
      rows={rows}
      rowKey={(item) => item.code}
      columns={columns}
      preference={preference}
      rowHeader
      rowClassName={TABLE_STYLES.rowTwoLines}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={onCommand === null ? undefined : { label: T.rowActions, render: (item) => <RowMenu item={item} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function PortInstitutionCards({ rows, onCommand, onOpen }: RowsProps) {
  return (
    <ul aria-label={T.caption} className="flex flex-col gap-2">
      {rows.map((item) => (
        <li key={item.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="break-all">
              <CodeButton item={item} onOpen={onOpen} />
            </span>
            <span className="text-body-medium break-words">{item.description}</span>
            <span className={SECONDARY} translate="no">
              {portLabel(item.port)} · {institutionLabel(item.institution)}
            </span>
            <span className="text-body-small">
              {C.gisis}: <Gisis value={item.gisisNumber} />
            </span>
            <span className="flex flex-wrap gap-2">
              <StatusOf item={item} />
              <RowWarnings item={item} />
            </span>
          </div>
          {onCommand !== null && <RowMenu item={item} onCommand={onCommand} />}
        </li>
      ))}
    </ul>
  );
}

type ResultsQuery = UseInfiniteQueryResult<InfiniteData<PortInstitutionPage>>;

interface ResultsProps {
  readonly search: PortInstitutionSearch;
  readonly result: ResultsQuery;
  readonly size: WindowSizeClass;
  readonly onCommand: OnCommand | null;
  readonly onOpen: OnOpen;
  readonly onClear: () => void;
}

/** Exactamente uno de: vacío inicial, qué falta, error con reintento, cargando, sin resultados o la lista. */
export function Results({ search, result, size, onCommand, onOpen, onClear }: ResultsProps) {
  // Sin nada aplicado: el estado vacío inicial (ADR-0283). Con un texto corto en la dirección: qué falta.
  return (
    <CursorListResults
      needsFilter={portInstitutionSearchIssue(search) !== null}
      applied={hasPortInstitutionFilters(search)}
      result={result}
      compact={size === 'compact'}
      texts={T}
      onClear={onClear}
      cards={(rows) => <PortInstitutionCards rows={rows} onCommand={onCommand} onOpen={onOpen} />}
      table={(rows, summary) => <PortInstitutionTable rows={rows} onCommand={onCommand} onOpen={onOpen} size={size} summary={summary} />}
    />
  );
}
