import type { FillingSite, FillingZone } from '@mdm/contracts';
import { ActiveStatus, ActionMenu, CollectionView, joinClasses, type CollectionColumn } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries } from '../../../application/logistics-queries.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useActorLabel } from '../../../application/session-context.ts';
import { canAddZoneTo, fillingSiteRowCommands, fillingZoneRowCommands } from '../../../domain/filling-site-policy.ts';
import { RowCodeButton } from '../../common/RowCodeButton.tsx';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { useListView } from '../../common/use-list-view.ts';
import { FILLING_SITE_TEXTS as T } from './filling-site-texts.ts';
import { SITE_CODE, SITE_LABELS, ZONE_CODE, ZONE_LABELS, sectionAction, type HeadingLevel, type RowActions } from './filling-sites-model.ts';
import { hasEnabledItem, rowMenuItems } from './row-menu.ts';

/* Piezas de cada lugar de llenado: estado, menú, código, zonas y el detalle desplegado (G-1867). */

/** Estado del lugar: activo, activo fuera de vigencia, inactivo o cerrado el {fecha}. El color no es lo único: lleva texto. */
export function SiteStatus({ site }: { readonly site: FillingSite }) {
  switch (site.status) {
    case 'Closed':
      return <StatusTag tone="outline" icon="cancel" text={T.closedOn(site.closedAt)} />;
    case 'Inactive':
      return <StatusTag tone="quiet" icon="pause" text={T.inactive} />;
    case 'Active':
      return site.isCurrent ? <StatusTag tone="ready" icon="check_circle" text={T.active} /> : <StatusTag tone="attention" icon="schedule" text={T.notCurrent} />;
  }
}

export function ZoneStatus({ zone }: { readonly zone: FillingZone }) {
  return <ActiveStatus active={zone.status === 'Active'} activeText={T.active} inactiveText={T.inactive} />;
}

export function Value({ value }: { readonly value: string | null }) {
  if (value !== null && value !== '') return <>{value}</>;
  return (
    <span className="text-on-surface-variant">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{T.none}</span>
    </span>
  );
}

export function SiteMenu({ site, availability, onSiteCommand }: { readonly site: FillingSite } & Pick<RowActions, 'availability' | 'onSiteCommand'>) {
  const items = rowMenuItems(fillingSiteRowCommands(site), availability, SITE_LABELS, (command) => onSiteCommand(command, site));
  // Cerrado: sin menú (terminal, `INV-PTY-23`).
  if (!hasEnabledItem(items)) return null;
  return (
    <div data-filling-site-menu={site.id}>
      <ActionMenu scrollable label={T.moreActions(site.code)} items={items} />
    </div>
  );
}

function ZoneMenu({ site, zone, availability, onZoneCommand }: { readonly site: FillingSite; readonly zone: FillingZone } & Pick<RowActions, 'availability' | 'onZoneCommand'>) {
  const items = rowMenuItems(fillingZoneRowCommands(site, zone), availability, ZONE_LABELS, (command) => onZoneCommand(command, site, zone));
  if (!hasEnabledItem(items)) return null;
  return (
    <div data-filling-zone-menu={zone.id}>
      <ActionMenu scrollable label={T.zones.moreActions(zone.code)} items={items} />
    </div>
  );
}

function Heading({ level, children, id }: { readonly level: HeadingLevel | 5; readonly children: ReactNode; readonly id?: string }) {
  const className = level === 5 ? 'text-title-small' : 'text-title-medium';
  if (level === 3) return <h3 id={id} className={className}>{children}</h3>;
  if (level === 4) return <h4 id={id} className={className}>{children}</h4>;
  return <h5 id={id} className={className}>{children}</h5>;
}

export function SiteCode({ site, onOpenSite }: { readonly site: FillingSite } & Pick<RowActions, 'onOpenSite'>) {
  return (
    <RowCodeButton attribute={SITE_CODE} id={site.id} onOpen={() => onOpenSite(site)}>
      {site.code}
    </RowCodeButton>
  );
}

function ZoneCode({ site, zone, onOpenZone }: { readonly site: FillingSite; readonly zone: FillingZone } & Pick<RowActions, 'onOpenZone'>) {
  return (
    <RowCodeButton attribute={ZONE_CODE} id={zone.id} onOpen={() => onOpenZone(site, zone)}>
      {zone.code}
    </RowCodeButton>
  );
}

/** Zonas del lugar sobre `CollectionView` (G-1578): el código identifica la fila; el nombre es su encabezado. */
function ZonesTable({ site, withActions, ...actions }: { readonly site: FillingSite; readonly withActions: boolean } & RowActions) {
  const columns: ReadonlyArray<CollectionColumn<FillingZone>> = [
    { id: 'code', label: T.zones.columns.code, required: true, cellClassName: 'whitespace-nowrap tabular-nums', render: (zone) => <ZoneCode site={site} zone={zone} onOpenZone={actions.onOpenZone} /> },
    { id: 'name', label: T.zones.columns.name, primary: true, render: (zone) => zone.name },
    { id: 'capacity', label: T.zones.columns.capacity, primary: true, cellClassName: 'tabular-nums', render: (zone) => T.zones.capacityText(zone.maxSimultaneousContainers) },
    { id: 'status', label: T.zones.columns.status, primary: true, render: (zone) => <ZoneStatus zone={zone} /> },
  ];
  const preference = useListView('ficha.zonas-llenado', columns);
  return (
    <CollectionView
      label={T.zones.caption(site.code, site.zones.length)}
      rows={site.zones}
      rowKey={(zone) => zone.id}
      columns={columns}
      preference={preference}
      rowHeader="name"
      rowActions={withActions ? { label: T.rowActions, render: (zone) => <ZoneMenu site={site} zone={zone} {...actions} /> } : undefined}
    />
  );
}

/** Zonas de un lugar: «Añadir zona» y, por zona, editar, desactivar y reactivar. Tabla desde `medium`, lista por debajo. */
function Zones({ site, level, compact, ...actions }: { readonly site: FillingSite; readonly level: 4 | 5; readonly compact: boolean } & RowActions) {
  const headingId = useId();
  const add = canAddZoneTo(site) ? sectionAction(actions.availability('addFillingZone'), T.zones.add, (trigger) => actions.onAddZone(site, trigger)) : null;
  const withActions = site.status !== 'Closed' && actions.availability('editFillingZone').kind !== 'hidden';
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading level={level} id={headingId}>
          {T.zones.heading(site.code)}
        </Heading>
        <SectionToolbar action={add} />
      </div>
      {site.status === 'Closed' && <p className="text-body-small text-on-surface-variant">{T.zones.closedSite}</p>}
      {site.zones.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.zones.none}</p>}
      {site.zones.length > 0 && compact && (
        <ul aria-labelledby={headingId} className="flex flex-col gap-1">
          {site.zones.map((zone) => (
            <li key={zone.id} className="flex items-start gap-2 rounded-sm border border-outline-variant px-3 py-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-body-large break-words">
                  <ZoneCode site={site} zone={zone} onOpenZone={actions.onOpenZone} />
                  {` · ${zone.name}`}
                </span>
                <span className="text-body-medium text-on-surface-variant">{`${T.zones.columns.capacity}: ${T.zones.capacityText(zone.maxSimultaneousContainers)}`}</span>
                <span>
                  <ZoneStatus zone={zone} />
                </span>
              </div>
              <ZoneMenu site={site} zone={zone} {...actions} />
            </li>
          ))}
        </ul>
      )}
      {site.zones.length > 0 && !compact && <ZonesTable site={site} withActions={withActions} {...actions} />}
    </section>
  );
}

/** Lo que la fila no muestra: vigencia, capacidad, ubicación, acceso y observaciones; y sus zonas. */
/**
 * IMO admitidos del lugar (API-MDM-002 0.26.0 §5.10): «No» sin carga peligrosa, «Cualquier IMO» con la lista vacía y,
 * si no, los códigos; uno que el catálogo ya no ofrece se marca «inactivo» con texto, no solo con color. `full` añade
 * el nombre (detalle); sin él, solo el código (columna de la tabla).
 */
export function DangerousGoodsValue({ site, full }: { readonly site: FillingSite; readonly full: boolean }) {
  const inPartyApi = useInPartyApiArea();
  const gateway = useMdmGateway();
  const divisions = useQuery({ ...logisticsQueries.dangerousGoodsDivisions(gateway), enabled: site.acceptedDangerousGoodsCodes.length > 0 }).data?.items;
  if (!site.acceptsDangerousGoods) return <>{T.no}</>;
  // `mdm-api` no guarda los IMO (G-801): una lista vacía suya no quiere decir que los admita todos.
  if (site.acceptedDangerousGoodsCodes.length === 0) return <>{inPartyApi ? T.dangerousGoodsUnspecified : T.anyDangerousGoods}</>;
  return (
    <ul className="flex flex-wrap gap-x-2 gap-y-1">
      {site.acceptedDangerousGoodsCodes.map((code) => {
        const division = divisions?.find((item) => item.code === code);
        const inactive = division !== undefined && division.status !== 'Active';
        return (
          <li key={code} className={joinClasses('whitespace-nowrap', inactive && 'text-on-surface-variant')}>
            <span translate="no">{code}</span>
            {full && division !== undefined && ` · ${division.name}`}
            {inactive && ` (${T.inactiveDangerousGoods})`}
          </li>
        );
      })}
    </ul>
  );
}

/** Lo que la fila no muestra: lo pinta el detalle desplegado y la hoja de detalles. */
export function sitePairs(site: FillingSite, actorName: (actor: string | null | undefined) => string): ReadonlyArray<readonly [string, ReactNode]> {
  const { location } = site;
  return [
    [T.validity, T.validityText(site.validFrom, site.validTo)],
    [T.acceptedDangerousGoods, <DangerousGoodsValue key="dangerous" site={site} full />],
    [T.capacity, <Value key="capacity" value={site.maxSimultaneousContainers === null ? null : String(site.maxSimultaneousContainers)} />],
    [T.location, location === null ? T.noLocation : T.locationText(location.latitude, location.longitude, location.geofenceRadiusMeters)],
    [T.accessReference, <Value key="access" value={site.accessReference} />],
    [T.address, T.addressInherited],
    [T.observations, <Value key="observations" value={site.observations} />],
    ...(site.closedBy === null ? [] : [[T.closedBy, actorName(site.closedBy)] as const]),
  ];
}

export function SiteDetail({ site, level, compact, ...actions }: { readonly site: FillingSite; readonly level: 4 | 5; readonly compact: boolean } & RowActions) {
  const actorName = useActorLabel();
  const pairs = sitePairs(site, actorName);
  return (
    <div className="flex flex-col gap-4 py-3">
      <dl aria-label={T.detail(site.code)} className="grid gap-x-6 gap-y-2 medium:grid-cols-2">
        {pairs.map(([term, value]) => (
          <div key={term} className="flex flex-col gap-1">
            <dt className="text-body-small text-on-surface-variant">{term}</dt>
            <dd className="text-body-medium break-words tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Zones site={site} level={level} compact={compact} {...actions} />
    </div>
  );
}
