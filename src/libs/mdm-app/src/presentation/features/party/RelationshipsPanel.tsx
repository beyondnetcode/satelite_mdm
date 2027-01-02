import type { PartyRelationship, RelationshipKind } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  EmptyState,
  LoadError,
  LoadingBar,
  Skeleton,
  Switch,
  formatCivilDate,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { annulmentDate, canEndRelationship, compareRelationships, isAnnulled, relationshipDisplayState, sideLabel, viewFrom } from '../../../domain/relationship-state.ts';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { organizationPath } from '../../mdm-roots.ts';
import { RELATIONSHIP_TEXTS as T } from './texts.ts';

/** Catálogo de tipos de relación (C-04) por código. */
export type RelationshipKinds = ReadonlyMap<string, RelationshipKind>;

export function useRelationshipKinds(): RelationshipKinds {
  const gateway = useMdmGateway();
  const kinds = useQuery(mdmQueries.relationshipKinds(gateway));
  return new Map((kinds.data?.items ?? []).map((kind) => [kind.code, kind]));
}

/** «Es matriz de»: el papel de la organización de la ficha; sin catálogo, el código y el extremo. */
export function relationshipSentence(relationship: PartyRelationship, partyId: string, kinds: RelationshipKinds): string {
  const { side } = viewFrom(relationship, partyId);
  const label = sideLabel(kinds.get(relationship.kindCode), side);
  return label === null ? T.sentenceFallback(relationship.kindCode, side) : T.sentence(label);
}

/**
 * «Matriz de», «Filial de»: el tipo de la relación con su sentido para la organización de la ficha, en una sola columna
 * (O12). Sin catálogo, el código y el extremo.
 */
export function relationshipTypeWithSense(relationship: PartyRelationship, partyId: string, kinds: RelationshipKinds): string {
  const { side } = viewFrom(relationship, partyId);
  const label = sideLabel(kinds.get(relationship.kindCode), side);
  return label === null ? T.sentenceFallback(relationship.kindCode, side) : T.typeWithSense(label);
}

/**
 * «NAVIERA-PACIFICO · NAVIERA DEL PACÍFICO S.A.C.»: la otra organización de la relación, con el código y la razón social
 * que ya trae la lectura (0.13.0, G-566). Antes se resolvía con una lectura por relación.
 */
export function otherPartyText(relationship: PartyRelationship, partyId: string): string {
  const other = viewFrom(relationship, partyId).side === 'from' ? relationship.toParty : relationship.fromParty;
  return `${other.code} · ${other.legalName}`;
}

/** Selector del botón del menú de una relación: el foco vuelve a él al cerrar un diálogo. */
export function relationshipMenuSelector(relationshipId: string): string {
  return `[data-relationship-menu="${relationshipId}"] button[aria-haspopup="menu"]`;
}

interface Props {
  readonly partyId: string;
  readonly code: string;
  readonly today: string;
  /** «Nueva relación»: `null` si no se ofrece. */
  readonly start: SectionAction | null;
  /** Terminar se ofrece (permiso y organización no terminal). */
  readonly canEnd: boolean;
  readonly onEnd: (relationship: PartyRelationship) => void;
}

function RelationshipStatusTag({ relationship, today }: { readonly relationship: PartyRelationship; readonly today: string }) {
  const state = relationshipDisplayState(relationship, today);
  switch (state.kind) {
    case 'current':
      return <StatusTag tone="ready" icon="check_circle" text={T.current} />;
    case 'future':
      return <StatusTag tone="quiet" icon="schedule" text={T.future(state.startsOn)} />;
    case 'expired':
      return <StatusTag tone="quiet" icon="schedule" text={T.expired(state.endedOn)} />;
    case 'ended':
      return <StatusTag tone="outline" icon="cancel" text={T.ended} />;
    case 'annulled':
      return <StatusTag tone="outline" icon="block" text={T.annulled} />;
  }
}

interface RowData {
  readonly relationship: PartyRelationship;
  /** El tipo con su sentido: «Matriz de». */
  readonly kind: string;
  readonly otherId: string;
  readonly other: string;
  readonly from: string;
  readonly to: string;
}

interface RowProps {
  readonly row: RowData;
  readonly today: string;
  readonly canEnd: boolean;
  readonly onEnd: (relationship: PartyRelationship) => void;
}

function RowMenu({ row, today, canEnd, onEnd }: RowProps) {
  // Terminada o anulada: sin menú (terminal, UX-MDM-001 §5.4).
  if (!canEnd || !canEndRelationship(row.relationship)) return null;
  const label = annulmentDate(row.relationship, today) === null ? T.end : T.annul;
  return (
    <div data-relationship-menu={row.relationship.id}>
      <ActionMenu scrollable label={T.moreActions(row.other)} items={[{ id: 'end', label, onSelect: () => onEnd(row.relationship) }]} />
    </div>
  );
}

function OtherLink({ row }: { readonly row: RowData }) {
  return (
    <Link to={organizationPath(row.otherId)} className="text-primary underline underline-offset-2 break-words">
      {row.other}
    </Link>
  );
}

/** Relaciones de la ficha sobre `CollectionView` (G-1578): la otra parte identifica la fila y no se oculta. */
function RelationshipsTable({ code, rows, ...rest }: { readonly code: string; readonly rows: readonly RowData[] } & Omit<RowProps, 'row'>) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<RowData>> = [
    { id: 'kind', label: T.kind, primary: true, render: (row) => row.kind },
    { id: 'other', label: T.other, required: true, render: (row) => <OtherLink row={row} /> },
    { id: 'from', label: T.from, primary: true, cellClassName: 'tabular-nums', render: (row) => row.from },
    { id: 'to', label: T.to, cellClassName: 'tabular-nums', render: (row) => row.to },
    { id: 'status', label: T.status, primary: true, render: (row) => <RelationshipStatusTag relationship={row.relationship} today={rest.today} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.ficha.relaciones', session.userId), columns });
  return (
    <CollectionView
      label={T.table(code)}
      rows={rows}
      rowKey={(row) => row.relationship.id}
      columns={columns}
      preference={preference}
      rowActions={{ label: T.rowActions, render: (row) => <RowMenu row={row} {...rest} /> }}
    />
  );
}

function RelationshipCards({ rows, ...rest }: { readonly rows: readonly RowData[] } & Omit<RowProps, 'row'>) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.relationship.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-body-medium text-on-surface-variant">{row.kind}</span>
            <span className="text-title-medium">
              <OtherLink row={row} />
            </span>
            <RelationshipStatusTag relationship={row.relationship} today={rest.today} />
            <span className="text-body-medium text-on-surface-variant tabular-nums">{isAnnulled(row.relationship) ? `${T.from} ${row.from}` : `${T.from} ${row.from} – ${row.to}`}</span>
          </div>
          <RowMenu row={row} {...rest} />
        </li>
      ))}
    </ul>
  );
}

/** Hasta cuándo vale: una anulada no llegó a valer, y su «hasta» anterior al «desde» no se enseña. */
function endText(relationship: PartyRelationship): string {
  if (isAnnulled(relationship)) return T.never;
  return relationship.validTo === null ? T.open : formatCivilDate(relationship.validTo);
}

function useRows(partyId: string, items: readonly PartyRelationship[], today: string): readonly RowData[] {
  const kinds = useRelationshipKinds();
  return items.toSorted(compareRelationships(today)).map((relationship) => {
    const { otherPartyId } = viewFrom(relationship, partyId);
    return {
      relationship,
      kind: relationshipTypeWithSense(relationship, partyId, kinds),
      otherId: otherPartyId,
      other: otherPartyText(relationship, partyId),
      from: formatCivilDate(relationship.validFrom),
      to: endText(relationship),
    };
  });
}

function RelationshipList({ partyId, code, items, ...rest }: { readonly items: readonly PartyRelationship[] } & Omit<Props, 'start'>) {
  const compact = useWindowSizeClass() === 'compact';
  const rows = useRows(partyId, items, rest.today);
  return compact ? <RelationshipCards rows={rows} {...rest} /> : <RelationshipsTable code={code} rows={rows} {...rest} />;
}

/**
 * Sección «Relaciones» (US-MDM-011; UX-MDM-001 §5.4; UI-MDM-001 §2.5 y §3.3): R-01 con la organización en cualquiera
 * de los dos extremos, cargada al abrir la pestaña. Tipo con su sentido en una sola columna («Matriz de»), la otra organización como
 * enlace a su ficha (código y razón social vienen en la lectura, 0.13.0, G-566), tipo, vigencia y estado. «Solo vigentes»
 * (encendido) filtra en el servidor (`currentOnly`). «Nueva relación» (D-MDM-06) y «Terminar» por fila, o «Anular» si aún no empezó (D-MDM-11).
 * Un error al leer se queda en esta sección.
 */
export function RelationshipsPanel({ partyId, code, today, start, canEnd, onEnd }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [currentOnly, setCurrentOnly] = useState(true);
  const list = useQuery(mdmQueries.relationships(gateway, role, partyId, currentOnly));
  const page = list.data;
  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar action={start} filter={<Switch label={T.currentOnly} description={T.currentOnlyHelp} active={currentOnly} onChange={setCurrentOnly} />} />
      {list.isError && <LoadError subject={T.loadingSubject} error={list.error} onRetry={() => void list.refetch()} />}
      {list.isPending && (
        <>
          <LoadingBar subject={T.loadingSubject} />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </>
      )}
      {page?.items.length === 0 && <EmptyState placement="sheet" icon="group" title={currentOnly ? T.noneCurrent : T.none} announce />}
      {page !== undefined && page.items.length > 0 && <RelationshipList partyId={partyId} code={code} items={page.items} today={today} canEnd={canEnd} onEnd={onEnd} />}
      {page !== undefined && page.totalCount > page.items.length && <p className="text-body-medium text-on-surface-variant">{T.truncated(page.items.length, page.totalCount)}</p>}
    </div>
  );
}
