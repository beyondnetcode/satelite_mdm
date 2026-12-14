import type { BusinessUnit, Service, ServiceUsageAssignment, UsageKind } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  EmptyState,
  LoadError,
  LoadingBar,
  Skeleton,
  TABLE_STYLES,
  formatCivilDate,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { serviceQueries, useServiceGateway } from '../../../application/service-queries.ts';
import { assignmentView, canEndAssignment, type AssignmentView } from '../../../domain/usage-assignment.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SecondaryTabs, secondaryTabId } from '../../common/SecondaryTabs.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import type { OpenServiceDialog } from './dialogs/service-dialog.ts';
import { ASSIGNMENT_TEXTS as T, USAGE_LABEL, sitesText } from './texts.ts';

interface Props {
  readonly service: Service;
  /** «Asociar empresa y unidad» del uso elegido: `null` si no se ofrece; bloqueada con su motivo si la solicitud congela el servicio. */
  readonly add: ((usageKind: UsageKind) => SectionAction) | null;
  readonly canEnd: boolean;
  /** Con permiso de asociar: sin él, el vacío lo dice. */
  readonly canAdd: boolean;
  readonly open: OpenServiceDialog;
}

/** Selector del botón del menú de una asociación: el foco vuelve a él al cerrar un diálogo. */
export function assignmentMenuSelector(assignmentId: string): string {
  return `[data-assignment-menu="${assignmentId}"] button[aria-haspopup="menu"]`;
}

function StatusOf({ view }: { readonly view: AssignmentView }): ReactNode {
  switch (view) {
    case 'current':
      return <StatusTag tone="ready" icon="check_circle" text={T.status.current} />;
    case 'not_effective':
      return <StatusTag tone="attention" icon="warning" text={T.status.not_effective} />;
    case 'scheduled':
      return <StatusTag tone="progress" icon="schedule" text={T.status.scheduled} />;
    case 'expired':
      return <StatusTag tone="quiet" icon="history" text={T.status.expired} />;
    case 'ended':
      return <StatusTag tone="outline" icon="block" text={T.status.ended} />;
    case 'annulled':
      return <StatusTag tone="outline" icon="block" text={T.status.annulled} />;
  }
}

function validityText(item: ServiceUsageAssignment): string {
  if (item.validTo !== null && item.validTo < item.validFrom) return `${T.status.annulled} (${formatCivilDate(item.validFrom)})`;
  return item.validTo === null ? `Desde ${formatCivilDate(item.validFrom)}` : `${formatCivilDate(item.validFrom)} – ${formatCivilDate(item.validTo)}`;
}

/** Nombre de la unidad del catálogo C-27 (con las desactivadas); sin catálogo, el código. */
function unitName(units: ReadonlyMap<string, BusinessUnit>, code: string): string {
  return units.get(code)?.name ?? code;
}

interface RowProps {
  readonly item: ServiceUsageAssignment;
  readonly units: ReadonlyMap<string, BusinessUnit>;
  readonly canEnd: boolean;
  readonly open: OpenServiceDialog;
}

function RowMenu({ item, units, canEnd, open }: RowProps) {
  if (!canEnd || !canEndAssignment(item)) return null;
  const name = unitName(units, item.businessUnitCode);
  return (
    <div data-assignment-menu={item.id}>
      <ActionMenu
        label={T.moreActions(item.partyCode, name)}
        items={[{ id: 'end', label: T.end, onSelect: () => open({ kind: 'endAssignment', assignment: item, unitName: name }, document.querySelector<HTMLElement>(assignmentMenuSelector(item.id))) }]}
      />
    </div>
  );
}

function UnitCell({ item, units }: Pick<RowProps, 'item' | 'units'>) {
  const unit = units.get(item.businessUnitCode);
  return (
    <>
      <span className="block">{unitName(units, item.businessUnitCode)}</span>
      <span className={TABLE_STYLES.secondaryLine}>{unit?.isActive === false ? `${item.businessUnitCode} · desactivada en el catálogo` : item.businessUnitCode}</span>
    </>
  );
}

function StatusCell({ item }: { readonly item: ServiceUsageAssignment }) {
  const actorName = useActorLabel();
  const view = assignmentView(item);
  return (
    <span className="flex flex-col gap-1">
      <StatusOf view={view} />
      {view === 'not_effective' && <span className="text-body-small text-on-surface-variant">{T.notEffectiveHelp}</span>}
      {item.endedBy !== null && <span className="text-body-small text-on-surface-variant">{T.endedBy(actorName(item.endedBy))}</span>}
    </span>
  );
}

/** Atributo de la empresa de la asociación: el foco vuelve a ella al cerrar su hoja. */
const CODE_ATTRIBUTE = 'assignment-code';

/** La empresa abre la hoja de detalles de la asociación: no se edita (se termina y se vuelve a asociar). */
type OpenAssignment = (item: ServiceUsageAssignment) => void;

function CompanyButton({ item, onOpen }: { readonly item: ServiceUsageAssignment; readonly onOpen: OpenAssignment }) {
  return (
    <RowCodeButton attribute={CODE_ATTRIBUTE} id={item.id} onOpen={() => onOpen(item)}>
      {item.partyCode}
    </RowCodeButton>
  );
}

/** Los datos de la asociación en una hoja de detalles de solo lectura, con los formatos de la fila. */
function AssignmentDetails({ item, usage, units, onClose }: { readonly item: ServiceUsageAssignment; readonly usage: string; readonly units: ReadonlyMap<string, BusinessUnit>; readonly onClose: () => void }) {
  const items = [
    { label: T.columns.usage, value: usage },
    { label: T.columns.company, value: item.partyCode },
    { label: T.columns.unit, value: <UnitCell item={item} units={units} /> },
    { label: T.columns.sites, value: sitesText(item.establishments, T.noSites) },
    { label: T.columns.validity, value: validityText(item) },
    { label: T.columns.status, value: <StatusCell item={item} /> },
  ];
  return <DetailsSheet title={T.viewTitle(item.partyCode, unitName(units, item.businessUnitCode))} items={items} onClose={onClose} />;
}

interface ListProps extends Omit<RowProps, 'item'> {
  readonly usage: string;
  readonly items: readonly ServiceUsageAssignment[];
  readonly onOpen: OpenAssignment;
}

/** Asociaciones sobre `CollectionView` (G-1578): empresa, unidad, sedes, vigencia, estado y «Terminar»; columnas elegibles. */
function AssignmentsTable({ usage, items, units, canEnd, open, onOpen }: ListProps) {
  const session = useMdmSession();
  const withActions = canEnd && items.some(canEndAssignment);
  type Item = (typeof items)[number];
  const columns: ReadonlyArray<CollectionColumn<Item>> = [
    { id: 'company', label: T.columns.company, required: true, cellClassName: 'text-body-medium-emphasized', render: (item) => <CompanyButton item={item} onOpen={onOpen} /> },
    { id: 'unit', label: T.columns.unit, primary: true, render: (item) => <UnitCell item={item} units={units} /> },
    { id: 'sites', label: T.columns.sites, primary: true, render: (item) => sitesText(item.establishments, T.noSites) },
    { id: 'validity', label: T.columns.validity, primary: true, cellClassName: 'whitespace-nowrap tabular-nums', render: validityText },
    { id: 'status', label: T.columns.status, primary: true, render: (item) => <StatusCell item={item} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.servicio.asociaciones', session.userId), columns });
  return (
    <CollectionView
      label={T.caption(usage, items.length)}
      rows={items}
      rowKey={(item) => item.id}
      columns={columns}
      preference={preference}
      rowHeader
      rowClassName={TABLE_STYLES.rowTwoLines}
      rowActions={withActions ? { label: T.rowActions, render: (item) => <RowMenu item={item} units={units} canEnd={canEnd} open={open} /> } : undefined}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function AssignmentCards({ usage, items, units, canEnd, open, onOpen }: ListProps) {
  return (
    <ul aria-label={T.caption(usage, items.length)} className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-body-medium-emphasized">
              <CompanyButton item={item} onOpen={onOpen} />
            </span>
            <span>
              <UnitCell item={item} units={units} />
            </span>
            <span className="text-body-medium">{sitesText(item.establishments, T.noSites)}</span>
            <span className="text-body-medium tabular-nums">{validityText(item)}</span>
            <StatusCell item={item} />
          </div>
          <RowMenu item={item} units={units} canEnd={canEnd} open={open} />
        </li>
      ))}
    </ul>
  );
}

interface BodyProps extends Omit<ListProps, 'items' | 'units' | 'onOpen'> {
  readonly service: Service;
  readonly usageKind: UsageKind;
  readonly canAdd: boolean;
}

/** Cargando, error (solo en esta pestaña), vacío o la lista del uso: tabla desde `medium`, tarjetas por debajo. */
function UsageAssignments({ service, usageKind, usage, canAdd, canEnd, open }: BodyProps) {
  const { gateway, role } = useServiceGateway();
  const compact = useWindowSizeClass() === 'compact';
  const list = useQuery(serviceQueries.assignments(gateway, role, service.id, usageKind));
  const catalog = useQuery(mdmQueries.businessUnits(gateway));
  const units = new Map((catalog.data?.items ?? []).map((unit) => [unit.code, unit]));
  const details = useRowDetails<ServiceUsageAssignment>();
  // La empresa abre la hoja de detalles de la asociación (ninguna se edita); al cerrar, el foco vuelve a la empresa.
  const onOpen: OpenAssignment = (item) => details.open(item, rowCodeTarget(CODE_ATTRIBUTE, item.id));
  if (list.isError) return <LoadError subject={T.loading} error={list.error} onRetry={() => void list.refetch()} />;
  if (list.data === undefined) {
    return (
      <>
        <LoadingBar subject={T.loading} />
        <Skeleton className="h-14 w-full" />
      </>
    );
  }
  const { items } = list.data;
  if (items.length === 0) {
    return (
      <EmptyState placement="sheet" icon="list_alt" title={T.empty(usage)}>
        {canAdd ? T.emptyCanAdd : T.readOnly}
      </EmptyState>
    );
  }
  const props = { usage, items, units, canEnd, open, onOpen };
  return (
    <>
      {compact ? <AssignmentCards {...props} /> : <AssignmentsTable {...props} />}
      {details.dialog !== null && <AssignmentDetails item={details.dialog} usage={usage} units={units} onClose={details.close} />}
    </>
  );
}

/**
 * Pestaña «Empresas y unidades» de la ficha (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1.3, D-976): por uso, las
 * asociaciones con empresa del grupo y unidad de negocio, también las terminadas, con «Asociar» y «Terminar» solo para quien
 * aprueba servicios. Ficha acotada: S-25 se carga al abrir la pestaña (excepción de fichas, G-167); un error se queda aquí.
 */
export function ServiceAssignmentsPanel({ service, add, canEnd, canAdd, open }: Props) {
  const kinds = service.usages.map((usage) => usage.kind);
  const [chosen, setChosen] = useState<UsageKind | null>(null);
  const usageKind = chosen !== null && kinds.includes(chosen) ? chosen : (kinds[0] ?? null);
  if (usageKind === null) return <EmptyState placement="sheet" icon="list_alt" title={T.noUsages} />;
  const baseId = `mdm-asociaciones-${service.id}`;
  const panelId = `${baseId}-panel`;
  const several = kinds.length > 1;
  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar
        action={add === null ? null : add(usageKind)}
        filter={
          several ? (
            <SecondaryTabs label={T.usageFilter} baseId={baseId} panelId={panelId} items={kinds.map((kind) => ({ id: kind, label: USAGE_LABEL[kind] }))} value={usageKind} onChange={setChosen} />
          ) : undefined
        }
      />
      <div {...(several ? { role: 'tabpanel', id: panelId, 'aria-labelledby': secondaryTabId(baseId, usageKind) } : {})} className="flex flex-col gap-4">
        <UsageAssignments service={service} usageKind={usageKind} usage={USAGE_LABEL[usageKind]} canAdd={canAdd} canEnd={canEnd} open={open} />
      </div>
    </div>
  );
}
