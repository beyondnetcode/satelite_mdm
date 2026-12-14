import type { Establishment, Party } from '@mdm/contracts';
import { InlineNotice } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { usePartyCache } from '../../../application/party-writes.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { fillingSiteAvailability, fillingSiteRowCommands, fillingSitesReadOnly, fillingZoneRowCommands } from '../../../domain/filling-site-policy.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { rowCodeTarget } from '../../common/RowCodeButton.tsx';
import { SecondaryTabs, secondaryTabId } from '../../common/SecondaryTabs.tsx';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { useFocusRescue } from '../../common/use-focus-rescue.ts';
import { FillingDialogView, runQuick } from './FillingSiteDialogs.tsx';
import { ListBody } from './FillingSitesList.tsx';
import { FILLING_SITE_TEXTS as T } from './filling-site-texts.ts';
import {
  DIALOG_COMMAND,
  FILTERS,
  SITE_CODE,
  ZONE_CODE,
  fillingSiteMenuSelector,
  fillingZoneMenuSelector,
  focusOn,
  isViewDialog,
  sectionAction,
  type Availability,
  type FillingDialog,
  type FilterId,
  type HeadingLevel,
  type RowActions,
} from './filling-sites-model.ts';
import { QuickActionNotice, useQuickAction } from './QuickAction.tsx';

interface Props {
  readonly party: Party;
  readonly establishment: Establishment;
  /** Nivel del encabezado de la pestaña: 4 dentro del detalle (que tiene su `h3`), 3 en las tarjetas. */
  readonly headingLevel: HeadingLevel;
}

/**
 * Pestaña «Lugares de llenado» del establecimiento (PROP-MDM-005 §7, D-961): filtro «Activos · Inactivos · Cerrados ·
 * Todos» sobre F-01, tabla desde `medium` y tarjetas por debajo; por lugar, editar, desactivar, reactivar y cerrar con
 * confirmación, y sus zonas con añadir, editar, desactivar y reactivar. Escribir exige `party.maintain` y envía el
 * `If-Match` de la Party. Con el establecimiento cerrado (o la organización archivada) todo es de solo lectura con su
 * motivo; con la organización suspendida, abrir, reactivar y añadir zona se ofrecen deshabilitados con su motivo. Un
 * error al leer se queda en esta pestaña.
 */
export function FillingSitesPanel({ party, establishment, headingLevel }: Props) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const cache = usePartyCache(party.id);
  const [filterId, setFilterId] = useState<FilterId>(establishment.isClosed ? 'all' : 'active');
  const filter = FILTERS.find((item) => item.id === filterId) ?? FILTERS[0];
  const list = useQuery(mdmQueries.fillingSites(gateway, session.role, { partyId: party.id, establishmentId: establishment.id }, filter === undefined ? 'active' : filter.status));
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<FillingDialog>(fallback, party.version);
  const quick = useQuickAction(cache);
  const rescueFocus = useFocusRescue(fallback, list.dataUpdatedAt);
  const readOnly = fillingSitesReadOnly(party.status, establishment, session.can);
  const availability: Availability = (command) => fillingSiteAvailability(command, party.status, establishment, session.can);
  // Si el estado cambió (p. ej. tras recargar) y la orden ya no está disponible, el diálogo se cierra.
  const allowed = host.dialog === null || isViewDialog(host.dialog) || availability(DIALOG_COMMAND[host.dialog.kind]).kind === 'available';
  const { close } = host;
  useEffect(() => {
    if (!allowed) close();
  }, [allowed, close]);

  const actions: RowActions = {
    availability,
    onSiteCommand: (command, site) => {
      const trigger = focusOn(fillingSiteMenuSelector(site.id));
      switch (command) {
        case 'editFillingSite':
          host.open({ kind: 'editSite', site }, trigger);
          return;
        case 'closeFillingSite':
          host.open({ kind: 'closeSite', site }, trigger);
          return;
        case 'deactivateFillingSite':
        case 'reactivateFillingSite':
          trigger()?.focus();
          rescueFocus();
          runQuick(quick, gateway, { party, establishment, site, activate: command === 'reactivateFillingSite' });
      }
    },
    onZoneCommand: (command, site, zone) => {
      const trigger = focusOn(fillingZoneMenuSelector(zone.id));
      if (command === 'editFillingZone') {
        host.open({ kind: 'editZone', site, zone }, trigger);
        return;
      }
      trigger()?.focus();
      rescueFocus();
      runQuick(quick, gateway, { party, establishment, site, zone, activate: command === 'reactivateFillingZone' });
    },
    onAddZone: (site, trigger) => host.open({ kind: 'addZone', site }, () => trigger),
    // El código abre la hoja: la de edición si el menú de la fila ofrece «Editar»; si no, la de detalles. Al cerrar, el
    // foco vuelve al código.
    onOpenSite: (site) => {
      const editable = fillingSiteRowCommands(site).includes('editFillingSite') && availability('editFillingSite').kind === 'available';
      host.open(editable ? { kind: 'editSite', site } : { kind: 'viewSite', site }, rowCodeTarget(SITE_CODE, site.id));
    },
    onOpenZone: (site, zone) => {
      const editable = fillingZoneRowCommands(site, zone).includes('editFillingZone') && availability('editFillingZone').kind === 'available';
      host.open(editable ? { kind: 'editZone', site, zone } : { kind: 'viewZone', site, zone }, rowCodeTarget(ZONE_CODE, zone.id));
    },
  };

  const baseId = `mdm-lugares-${establishment.id}`;
  const panelId = `${baseId}-panel`;
  const readOnlyText = readOnly === null ? null : T.readOnly[readOnly];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {headingLevel === 3 ? (
          <h3 ref={heading} tabIndex={-1} className="text-title-medium">
            {T.heading(establishment.code)}
          </h3>
        ) : (
          <h4 ref={heading} tabIndex={-1} className="text-title-medium">
            {T.heading(establishment.code)}
          </h4>
        )}
        <p className="max-w-prose text-body-small text-on-surface-variant">{T.intro}</p>
      </div>
      {readOnlyText !== null && <InlineNotice severity="neutral">{readOnlyText}</InlineNotice>}
      <QuickActionNotice
        state={quick.state}
        onReload={() => {
          quick.dismiss();
          void cache.reload();
        }}
      />
      <SectionToolbar
        action={sectionAction(availability('openFillingSite'), T.open, (trigger) => host.open({ kind: 'openSite' }, () => trigger))}
        filter={<SecondaryTabs label={T.filter} baseId={baseId} panelId={panelId} items={FILTERS} value={filterId} onChange={(id) => setFilterId(id)} />}
      />
      <div role="tabpanel" id={panelId} aria-labelledby={secondaryTabId(baseId, filterId)} className="flex flex-col gap-4">
        <ListBody
          code={establishment.code}
          list={list.data}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
          empty={filter?.empty ?? T.noneAll}
          level={headingLevel}
          {...actions}
        />
      </div>
      {host.dialog !== null && allowed && <FillingDialogView dialog={host.dialog} party={party} establishment={establishment} cache={cache} onClose={host.close} />}
    </div>
  );
}
