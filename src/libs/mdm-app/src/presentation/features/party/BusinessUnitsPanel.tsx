import type { BusinessUnitStatusFilter, PartyBusinessUnit, PartyBusinessUnitSystem } from '@mdm/contracts';
import {
  ActionMenu,
  Button,
  CollectionView,
  DetailsSheet,
  EmptyState,
  InlineNotice,
  LoadError,
  LoadingBar,
  Skeleton,
  TABLE_STYLES,
  useWindowSizeClass,
  type CollectionColumn,
  type MenuItem,
  SecondaryTabs,
  secondaryTabId,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { isKeptWithWarning } from '../../../domain/business-unit-assignment.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { MdmIcon } from '../../common/MdmIcon.tsx';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { BUSINESS_UNIT_TAB_TEXTS as T, UNIT_SERVICES_TEXTS as S } from './business-unit-texts.ts';
import { UnitServices } from './UnitServices.tsx';
import { useListView } from '../../common/use-list-view.ts';

type FilterId = 'current' | 'scheduled' | 'history' | 'all';

const FILTERS: ReadonlyArray<{ readonly id: FilterId; readonly label: string; readonly status: BusinessUnitStatusFilter }> = [
  { id: 'current', label: T.filters.current, status: 'current' },
  { id: 'scheduled', label: T.filters.scheduled, status: 'scheduled' },
  { id: 'history', label: T.filters.history, status: 'history' },
  { id: 'all', label: T.filters.all, status: 'all' },
];

/** Selector del botón del menú de una asignación: el foco vuelve a él al cerrar un diálogo. */
export function businessUnitMenuSelector(assignmentId: string): string {
  return `[data-business-unit-menu="${assignmentId}"] button[aria-haspopup="menu"]`;
}

/** Aviso del estado de la pestaña (DA-11): rol o Party suspendidos, o solo historia. */
export type BusinessUnitNotice = { readonly kind: 'none' } | { readonly kind: 'role_suspended'; readonly roleName: string } | { readonly kind: 'party_suspended' } | { readonly kind: 'history' };

export interface BusinessUnitRowActions {
  /**
   * `null`: no se ofrece (sin permiso o la organización es de solo lectura). `returnFocusTo`: adónde vuelve el foco al
   * cerrar la hoja si no la abrió el menú de la fila (el código de la unidad).
   */
  readonly onEdit: ((unit: PartyBusinessUnit, returnFocusTo?: FocusTarget) => void) | null;
  readonly onEnd: ((unit: PartyBusinessUnit) => void) | null;
}

interface Props extends BusinessUnitRowActions {
  readonly partyId: string;
  readonly code: string;
  readonly notice: BusinessUnitNotice;
  /** «Asignar unidad de negocio»: `null` si no se ofrece; bloqueada, con su motivo. */
  readonly assign: SectionAction | null;
  /** Con permiso de asignar: sin él, el vacío lo dice. */
  readonly canAssign: boolean;
  /** BU-UC-10: unidades del rol anterior que se ofrecen para volver a asignar. */
  readonly reassignable: readonly PartyBusinessUnit[];
  readonly onReassign: ((previous: PartyBusinessUnit, trigger: HTMLElement) => void) | null;
}

/** Sistemas que se pintan en la fila: los en uso; en una terminada, los que estaban en uso al terminar. */
function shownSystems(unit: PartyBusinessUnit): readonly PartyBusinessUnitSystem[] {
  if (unit.status === 'Ended') return unit.systems.filter((system) => unit.validTo === null || system.removedOn === null || system.removedOn > unit.validTo);
  return unit.systems.filter((system) => system.status === 'InUse');
}

function SystemTags({ unit }: { readonly unit: PartyBusinessUnit }) {
  const systems = shownSystems(unit);
  if (systems.length === 0) return <span className="text-on-surface-variant">{T.noSystems}</span>;
  return (
    <ul className="flex flex-wrap gap-1">
      {systems.map((system) => {
        const label = system.systemInstanceCode === null ? system.systemCode : `${system.systemCode} · ${system.systemInstanceCode}`;
        const warn = isKeptWithWarning({ isActive: system.systemIsActive, origin: system.systemOrigin });
        return (
          <li key={system.id} className="inline-flex h-6 items-center gap-1 rounded-sm border border-outline-variant px-2 text-label-medium whitespace-nowrap">
            {warn && <MdmIcon name="warning" className="size-4 text-warning" />}
            <span>{label}</span>
            {warn && <span className="sr-only">{`, ${T.systemWarning(system.systemName)}`}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function UnitStatus({ unit }: { readonly unit: PartyBusinessUnit }) {
  switch (unit.displayStatus) {
    case 'Current':
      return unit.isEffective ? <StatusTag tone="ready" icon="check_circle" text={T.status.Current} /> : <StatusTag tone="attention" icon="warning" text={T.status.NotEffective} />;
    case 'Scheduled':
      return <StatusTag tone="progress" icon="schedule" text={T.status.Scheduled} />;
    case 'Expired':
      return <StatusTag tone="quiet" icon="history" text={T.status.Expired} />;
    case 'Ended':
      return <StatusTag tone="outline" icon="block" text={T.status.Ended} />;
  }
}

function validityText(unit: PartyBusinessUnit): string {
  return unit.validTo !== null && unit.validTo < unit.validFrom ? T.annulled(unit.validFrom) : T.validity(unit.validFrom, unit.validTo);
}

/** Atributo del código de la unidad: el foco vuelve a él al cerrar su hoja. */
const CODE_ATTRIBUTE = 'business-unit-code';

/** El código de la unidad abre su hoja: la de edición para quien puede editar la asignación; la de detalles para quien no. */
type OpenUnit = (unit: PartyBusinessUnit) => void;

function UnitName({ unit, onOpen }: { readonly unit: PartyBusinessUnit; readonly onOpen: OpenUnit }) {
  return (
    <>
      <span className="block text-body-medium-emphasized">{unit.businessUnitName}</span>
      <span className={TABLE_STYLES.secondaryLine}>
        <RowCodeButton attribute={CODE_ATTRIBUTE} id={unit.id} onOpen={() => onOpen(unit)}>
          {unit.businessUnitCode}
        </RowCodeButton>
        {!unit.businessUnitIsActive && ` · ${T.unitInactive}`}
      </span>
    </>
  );
}

/** «Ver» de quien no edita la asignación: sus datos en una hoja de detalles de solo lectura, con los formatos de la fila. */
function UnitDetails({ unit, onClose }: { readonly unit: PartyBusinessUnit; readonly onClose: () => void }) {
  const actorName = useActorLabel();
  const items = [
    { label: T.columns.unit, value: unit.businessUnitName },
    { label: T.code, value: unit.businessUnitIsActive ? unit.businessUnitCode : `${unit.businessUnitCode} · ${T.unitInactive}` },
    { label: T.columns.systems, value: <SystemTags unit={unit} /> },
    { label: T.columns.validity, value: validityText(unit) },
    { label: T.columns.status, value: <UnitStatus unit={unit} /> },
    { label: T.observations, value: unit.observations ?? T.noObservations },
    ...(unit.endedBy === null ? [] : [{ label: T.endedBy, value: actorName(unit.endedBy) }]),
  ];
  return <DetailsSheet title={T.viewTitle(unit.businessUnitName)} items={items} onClose={onClose} />;
}

function RowMenu({ unit, onEdit, onEnd }: { readonly unit: PartyBusinessUnit } & BusinessUnitRowActions) {
  if (unit.status !== 'Active') return null;
  const items: MenuItem[] = [
    ...(onEdit === null ? [] : [{ id: 'edit', label: T.edit, onSelect: () => onEdit(unit) }]),
    ...(onEnd === null ? [] : [{ id: 'end', label: T.end, onSelect: () => onEnd(unit) }]),
  ];
  if (items.length === 0) return null;
  return (
    <div data-business-unit-menu={unit.id}>
      <ActionMenu scrollable label={T.moreActions(unit.businessUnitName)} items={items} />
    </div>
  );
}

/** Unidades con sus servicios abiertos (S-28 se consulta al abrir, ADR-0283). */
interface ServicesDisclosure {
  /** `false` con `mdm-api` para quien no puede ver servicios: la consulta (S-28) pide ese permiso (D-120). */
  readonly withServices: boolean;
  readonly partyId: string;
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (unitId: string) => void;
}

interface ListProps extends BusinessUnitRowActions, ServicesDisclosure {
  readonly code: string;
  readonly items: readonly PartyBusinessUnit[];
  readonly onOpen: OpenUnit;
}

const servicesId = (unit: PartyBusinessUnit) => `mdm-servicios-unidad-${unit.id}`;

/** «Ver servicios» de una unidad: botón de revelación con `aria-expanded` que controla la lista. */
function ServicesToggle({ unit, expanded, onToggle }: { readonly unit: PartyBusinessUnit } & Pick<ServicesDisclosure, 'expanded' | 'onToggle'>) {
  const open = expanded.has(unit.id);
  return (
    <Button aria-expanded={open} aria-controls={open ? servicesId(unit) : undefined} aria-label={open ? S.hide(unit.businessUnitName) : S.show(unit.businessUnitName)} onClick={() => onToggle(unit.id)}>
      {open ? S.hideShort : S.showShort}
    </Button>
  );
}

const servicesColumn = (disclosure: Pick<ServicesDisclosure, 'expanded' | 'onToggle'>): CollectionColumn<PartyBusinessUnit> => ({
  id: 'services',
  label: S.column,
  required: true,
  primary: true,
  render: (unit) => <ServicesToggle unit={unit} {...disclosure} />,
});

/**
 * Unidades de negocio de la ficha sobre `CollectionView` (G-1578): unidad, sistemas, vigencia, estado y «Ver servicios»
 * (siempre visible), con la lista de servicios desplegada debajo de la fila.
 */
function UnitsTable({ code, items, partyId, withServices, expanded, onToggle, onOpen, ...actions }: ListProps) {
  const withActions = actions.onEdit !== null || actions.onEnd !== null;
  const columns: ReadonlyArray<CollectionColumn<PartyBusinessUnit>> = [
    { id: 'unit', label: T.columns.unit, required: true, render: (unit) => <UnitName unit={unit} onOpen={onOpen} /> },
    { id: 'systems', label: T.columns.systems, primary: true, render: (unit) => <SystemTags unit={unit} /> },
    { id: 'validity', label: T.columns.validity, primary: true, cellClassName: 'whitespace-nowrap tabular-nums', render: validityText },
    { id: 'status', label: T.columns.status, primary: true, render: (unit) => <UnitStatus unit={unit} /> },
    ...(withServices ? [servicesColumn({ expanded, onToggle })] : []),
  ];
  const preference = useListView('ficha.unidades-negocio', columns);
  return (
    <CollectionView
      label={T.caption(code, items.length)}
      rows={items}
      rowKey={(unit) => unit.id}
      columns={columns}
      preference={preference}
      rowHeader
      rowClassName={TABLE_STYLES.rowTwoLines}
      rowActions={withActions ? { label: T.rowActions, render: (unit) => <RowMenu unit={unit} {...actions} /> } : undefined}
      rowDetail={{
        render: (unit) =>
          expanded.has(unit.id) ? <UnitServices partyId={partyId} businessUnitCode={unit.businessUnitCode} unitName={unit.businessUnitName} id={servicesId(unit)} /> : null,
      }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function UnitCards({ code, items, partyId, withServices, expanded, onToggle, onOpen, ...actions }: ListProps) {
  return (
    <ul aria-label={T.caption(code, items.length)} className="flex flex-col gap-2">
      {items.map((unit) => (
        <li key={unit.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <UnitName unit={unit} onOpen={onOpen} />
            <span className="text-body-medium tabular-nums">{validityText(unit)}</span>
            <SystemTags unit={unit} />
            <span>
              <UnitStatus unit={unit} />
            </span>
            {withServices && (
              <span>
                <ServicesToggle unit={unit} expanded={expanded} onToggle={onToggle} />
              </span>
            )}
            {expanded.has(unit.id) && <UnitServices partyId={partyId} businessUnitCode={unit.businessUnitCode} unitName={unit.businessUnitName} id={servicesId(unit)} />}
          </div>
          <RowMenu unit={unit} {...actions} />
        </li>
      ))}
    </ul>
  );
}

function StateNotice({ notice }: { readonly notice: BusinessUnitNotice }): ReactNode {
  switch (notice.kind) {
    case 'none':
      return null;
    case 'role_suspended':
      return <InlineNotice severity="warning">{T.roleSuspended(notice.roleName)}</InlineNotice>;
    case 'party_suspended':
      return <InlineNotice severity="warning">{T.partySuspended}</InlineNotice>;
    case 'history':
      return <InlineNotice severity="neutral">{T.historyOnly}</InlineNotice>;
  }
}

interface BodyProps extends Omit<ListProps, 'items'> {
  readonly list: readonly PartyBusinessUnit[] | undefined;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly filterId: FilterId;
  readonly onViewAll: () => void;
  readonly empty: ReactNode;
}

/** Cargando, error (solo en esta sección), vacío o la lista: tabla desde `medium`, tarjetas por debajo. */
function ListBody({ list, error, onRetry, filterId, onViewAll, empty, ...props }: BodyProps) {
  const compact = useWindowSizeClass() === 'compact';
  if (error !== null) return <LoadError subject={T.loadingSubject} error={error} onRetry={onRetry} />;
  if (list === undefined) {
    return (
      <>
        <LoadingBar subject={T.loadingSubject} />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </>
    );
  }
  if (list.length === 0) {
    if (filterId === 'all') return empty;
    return (
      <EmptyState placement="sheet" icon="list_alt" title={T.noneIn[filterId]} announce action={<Button onClick={onViewAll}>{T.viewAll}</Button>} />
    );
  }
  return compact ? <UnitCards {...props} items={list} /> : <UnitsTable {...props} items={list} />;
}

/** BU-UC-10: tras renovar el rol, las unidades del anterior se ofrecen para volver a asignarlas, una a una. */
function ReassignNotice({ units, onReassign }: { readonly units: readonly PartyBusinessUnit[]; readonly onReassign: (previous: PartyBusinessUnit, trigger: HTMLElement) => void }) {
  return (
    <InlineNotice
      severity="info"
      title={T.reassignTitle}
      actions={units.map((unit) => (
        <Button key={unit.id} onClick={(event) => onReassign(unit, event.currentTarget)}>
          {T.reassign(unit.businessUnitName)}
        </Button>
      ))}
    >
      {T.reassignBody}
    </InlineNotice>
  );
}

/**
 * Pestaña «Unidades de negocio» de la ficha (PROP-MDM-006 §9.1, DA-11): filtro «Vigentes · Programadas · Historia · Todas»,
 * «Asignar unidad de negocio» y, por fila no terminada, «Editar» y «Terminar». BU-01 se carga al abrir la pestaña; un error al
 * leer se queda aquí y el resto de la ficha sigue.
 */
export function BusinessUnitsPanel({ partyId, code, notice, assign, canAssign, reassignable, onReassign, onEdit, onEnd }: Props) {
  const gateway = useMdmGateway();
  const { role, can } = useMdmSession();
  const inApi = useInPartyApiArea();
  const withServices = !inApi || can('service.read');
  const details = useRowDetails<PartyBusinessUnit>();
  // El código abre la hoja de la unidad: la de edición si su menú ofrece «Editar» (asignación no terminada y permiso);
  // si no, la de detalles. Al cerrar, el foco vuelve al código.
  const onOpen: OpenUnit = (unit) => {
    const back = rowCodeTarget(CODE_ATTRIBUTE, unit.id);
    if (onEdit !== null && unit.status === 'Active') onEdit(unit, back);
    else details.open(unit, back);
  };
  const [filterId, setFilterId] = useState<FilterId>('current');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (unitId: string): void =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (!next.delete(unitId)) next.add(unitId);
      return next;
    });
  const filter = FILTERS.find((item) => item.id === filterId) ?? FILTERS[0];
  const list = useQuery(mdmQueries.partyBusinessUnits(gateway, role, partyId, filter?.status ?? 'current'));
  const all = useQuery({ ...mdmQueries.partyBusinessUnits(gateway, role, partyId, 'all'), enabled: list.data?.length === 0 });
  const baseId = `mdm-unidades-${partyId}`;
  const panelId = `${baseId}-panel`;
  const noneAtAll = all.data?.length === 0;
  const empty =
    noneAtAll || filterId === 'all' ? (
      <EmptyState placement="sheet" icon="list_alt" title={canAssign ? T.noneAtAll : T.readOnly} announce />
    ) : (
      <EmptyState placement="sheet" icon="list_alt" title={T.noneIn.all} announce />
    );
  return (
    <div className="flex flex-col gap-4">
      <StateNotice notice={notice} />
      {onReassign !== null && reassignable.length > 0 && <ReassignNotice units={reassignable} onReassign={onReassign} />}
      <SectionToolbar
        action={assign}
        filter={<SecondaryTabs label={T.filter} baseId={baseId} panelId={panelId} items={FILTERS} value={filterId} onChange={(id) => setFilterId(id)} />}
      />
      <div role="tabpanel" id={panelId} aria-labelledby={secondaryTabId(baseId, filterId)} className="flex flex-col gap-4">
        <ListBody
          code={code}
          list={list.data}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
          filterId={noneAtAll ? 'all' : filterId}
          onViewAll={() => setFilterId('all')}
          empty={empty}
          partyId={partyId}
          withServices={withServices}
          expanded={expanded}
          onToggle={toggle}
          onEdit={onEdit}
          onEnd={onEnd}
          onOpen={onOpen}
        />
      </div>
      {details.dialog !== null && <UnitDetails unit={details.dialog} onClose={details.close} />}
    </div>
  );
}
