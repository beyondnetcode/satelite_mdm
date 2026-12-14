import type { PartySummary } from '@mdm/contracts';
import {
  CollectionView,
  ResultCount,
  SortableHeaderCell,
  DateTime,
  TABLE_STYLES,
  joinClasses,
  useCollectionViewPreference,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { Link } from 'react-router';
import { useMdmSession } from '../../../application/session-context.ts';
import type { OrganizationSort, OrganizationSortField } from '../../../domain/organization-search.ts';
import { PartyStatusTag } from '../../common/PartyStatusTag.tsx';
import { organizationPath } from '../../mdm-roots.ts';
import { primaryIdentifierText, rolesText, type RoleNames } from './organization-display.ts';
import { COLUMN_TEXTS as C, ORGANIZATIONS_TEXTS as T } from './texts.ts';

interface Props {
  readonly items: readonly PartySummary[];
  readonly totalCount: number;
  /** `reduced` en `medium`: por omisión, solo código, razón social, identificador y estado. */
  readonly variant: 'reduced' | 'full';
  readonly sort: OrganizationSort;
  readonly onSort: (field: OrganizationSortField) => void;
  readonly roleNames: RoleNames;
  /** El contador de la barra de resultados (UI-SUITE-001 §4.2): a la izquierda del selector de vista. */
  readonly summary: string;
}

/** Cabecera de la tabla de sección de MDM (UI-MDM-001 §3.7): las mismas clases que el resto de listas. */
const HEADER_CELL = TABLE_STYLES.headerCell;

function SortableHeading({ field, label, sort, onSort }: { readonly field: OrganizationSortField; readonly label: string; readonly sort: OrganizationSort; readonly onSort: (field: OrganizationSortField) => void }) {
  return (
    <SortableHeaderCell
      column={field}
      label={label}
      sort={{ column: sort.field, direction: sort.order }}
      onSort={onSort}
      headerClassName={HEADER_CELL}
      buttonClassName="state-layer -mx-2 inline-flex h-12 cursor-pointer items-center gap-1 rounded-xs px-2"
      labelledForSort={false}
    />
  );
}

/** Columnas que `medium` oculta por omisión (la persona puede mostrarlas): la tabla reducida de UI-MDM-001 §3.2. */
const MEDIUM_HIDDEN: readonly string[] = ['tradeName', 'roles', 'updatedAt'];

function columnsOf(sort: OrganizationSort, onSort: (field: OrganizationSortField) => void, roleNames: RoleNames): ReadonlyArray<CollectionColumn<PartySummary>> {
  const sortable = (field: OrganizationSortField, label: string) => () => <SortableHeading field={field} label={label} sort={sort} onSort={onSort} />;
  return [
    {
      id: 'code',
      label: C.code,
      required: true,
      cellClassName: 'whitespace-nowrap',
      headerCell: sortable('code', C.code),
      render: (party) => (
        <Link to={organizationPath(party.id)} className={TABLE_STYLES.rowLink}>
          {party.code}
        </Link>
      ),
    },
    { id: 'legalName', label: C.legalName, primary: true, headerCell: sortable('legalName', C.legalName), render: (party) => party.legalName },
    { id: 'tradeName', label: C.tradeName, render: (party) => party.tradeName ?? <span className="text-on-surface-variant">—</span> },
    {
      id: 'identifier',
      label: C.identifier,
      primary: true,
      cellClassName: 'whitespace-nowrap tabular-nums',
      render: (party) => <span className={joinClasses(party.primaryIdentifier === null && 'text-on-surface-variant')}>{primaryIdentifierText(party)}</span>,
    },
    {
      id: 'roles',
      label: C.roles,
      render: (party) => <span className={joinClasses(party.currentRoleTypeCodes.length === 0 && 'text-on-surface-variant')}>{rolesText(party, roleNames)}</span>,
    },
    { id: 'status', label: C.status, primary: true, render: (party) => <PartyStatusTag status={party.status} /> },
    {
      id: 'updatedAt',
      label: C.updatedAt,
      cellClassName: 'whitespace-nowrap tabular-nums',
      headerCell: sortable('updatedAt', C.updatedAt),
      render: (party) => (party.updatedAt === null ? '—' : <DateTime instant={party.updatedAt} precision="minutes" />),
    },
  ];
}

/**
 * Lista de P-MDM-01 (UI-MDM-001 §3.2 y §5.1) sobre `CollectionView`: tabla, galería o compacta, y columnas que se
 * muestran u ocultan, guardadas por usuario (G-1577). El código es el único enlace y cubre la fila (AC-04); la columna
 * ordenada lleva `aria-sort` (AC-03). En `medium` se ocultan por omisión nombre comercial, roles y fecha.
 */
export function OrganizationsTable({ items, totalCount, variant, sort, onSort, roleNames, summary }: Props) {
  const session = useMdmSession();
  const columns = columnsOf(sort, onSort, roleNames);
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.organizaciones', session.userId),
    columns,
    defaultHidden: variant === 'full' ? [] : MEDIUM_HIDDEN,
  });
  return (
    <CollectionView
      label={T.caption(totalCount)}
      rows={items}
      rowKey={(party) => party.id}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
    />
  );
}
