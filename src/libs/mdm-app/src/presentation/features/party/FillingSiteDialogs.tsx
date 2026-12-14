import type { Establishment, FillingSite, FillingZone, MdmGateway, Party } from '@mdm/contracts';
import { DetailsSheet, type DetailsItem } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { PartyCache } from '../../../application/party-writes.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useActorLabel } from '../../../application/session-context.ts';
import { CloseFillingSiteDialog } from './dialogs/CloseFillingSiteDialog.tsx';
import { FillingSiteDialog } from './dialogs/FillingSiteDialog.tsx';
import { FillingZoneDialog } from './dialogs/FillingZoneDialog.tsx';
import { SiteStatus, Value, ZoneStatus, sitePairs } from './FillingSiteParts.tsx';
import { FILLING_SITE_TEXTS as T } from './filling-site-texts.ts';
import type { FillingDialog } from './filling-sites-model.ts';
import type { QuickActionRunner } from './QuickAction.tsx';

/* Diálogos de la pestaña «Lugares de llenado»: las hojas de solo lectura, los de edición y las acciones de un clic (G-1867). */

/** «Ver» de quien no edita el lugar: los datos de la fila y del detalle en una hoja de solo lectura, con sus formatos. */
function SiteDetails({ site, onClose }: { readonly site: FillingSite; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const actorName = useActorLabel();
  const kindsQuery = useQuery(mdmQueries.fillingSiteKinds(gateway));
  const kind = kindsQuery.data?.items.find((item) => item.code === site.kindCode)?.name ?? site.kindCode;
  const items: DetailsItem[] = [
    { label: T.columns.code, value: site.code },
    { label: T.columns.name, value: site.name },
    { label: T.columns.kind, value: kind },
    { label: T.columns.reefer, value: site.acceptsReefer ? T.yes : T.no },
    { label: T.columns.schedule, value: <Value value={site.scheduleNotes} /> },
    { label: T.columns.status, value: <SiteStatus site={site} /> },
    ...sitePairs(site, actorName).map(([label, value]) => ({ label, value })),
  ];
  return <DetailsSheet title={T.viewTitle(site.code)} items={items} onClose={onClose} />;
}

/** «Ver» de quien no edita la zona: sus datos en una hoja de solo lectura. */
function ZoneDetails({ site, zone, onClose }: { readonly site: FillingSite; readonly zone: FillingZone; readonly onClose: () => void }) {
  const items: DetailsItem[] = [
    { label: T.zones.columns.code, value: zone.code },
    { label: T.zones.columns.name, value: zone.name },
    { label: T.zones.site, value: `${site.code} · ${site.name}` },
    { label: T.zones.columns.capacity, value: T.zones.capacityText(zone.maxSimultaneousContainers) },
    { label: T.zones.columns.status, value: <ZoneStatus zone={zone} /> },
  ];
  return <DetailsSheet title={T.zones.viewTitle(zone.code)} items={items} onClose={onClose} />;
}

export function FillingDialogView({ dialog, party, establishment, cache, onClose }: { readonly dialog: FillingDialog; readonly party: Party; readonly establishment: Establishment; readonly cache: PartyCache; readonly onClose: () => void }) {
  const props = { party, cache, onClose, establishment };
  switch (dialog.kind) {
    case 'viewSite':
      return <SiteDetails site={dialog.site} onClose={onClose} />;
    case 'viewZone':
      return <ZoneDetails site={dialog.site} zone={dialog.zone} onClose={onClose} />;
    case 'openSite':
      return <FillingSiteDialog {...props} mode={{ kind: 'open' }} />;
    case 'editSite':
      return <FillingSiteDialog {...props} mode={{ kind: 'edit', site: dialog.site }} />;
    case 'closeSite':
      return <CloseFillingSiteDialog {...props} site={dialog.site} />;
    case 'addZone':
      return <FillingZoneDialog {...props} site={dialog.site} mode={{ kind: 'add' }} />;
    case 'editZone':
      return <FillingZoneDialog {...props} site={dialog.site} mode={{ kind: 'edit', zone: dialog.zone }} />;
  }
}

/** Desactivar y reactivar un lugar o una zona: acciones reversibles de un clic, sin diálogo (UX-MDM-001 §5.1). */
interface QuickTarget {
  readonly party: Party;
  readonly establishment: Establishment;
  readonly site: FillingSite;
  readonly zone?: FillingZone;
  readonly activate: boolean;
}

export function runQuick(runner: QuickActionRunner, gateway: MdmGateway, target: QuickTarget): void {
  const { party, establishment } = target;
  const ref = { partyId: party.id, establishmentId: establishment.id, fillingSiteId: target.site.id };
  const { zone, activate } = target;
  if (zone !== undefined) {
    const zoneRef = { ...ref, zoneId: zone.id };
    runner.run({
      operation: activate ? 'F-11' : 'F-10',
      write: () => (activate ? gateway.reactivateFillingZone(zoneRef, party.version) : gateway.deactivateFillingZone(zoneRef, party.version)),
      success: activate ? T.zones.reactivatedOk(zone.code) : T.zones.deactivatedOk(zone.code),
      context: { notFoundSubject: 'la zona de llenado' },
    });
    return;
  }
  runner.run({
    operation: activate ? 'F-06' : 'F-05',
    write: () => (activate ? gateway.reactivateFillingSite(ref, { reason: null }, party.version) : gateway.deactivateFillingSite(ref, { reason: null }, party.version)),
    success: activate ? T.reactivatedOk(target.site.code) : T.deactivatedOk(target.site.code),
    context: { notFoundSubject: 'el lugar de llenado' },
  });
}
