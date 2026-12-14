import type { FillingSite, FillingSiteStatusFilter, FillingZone } from '@mdm/contracts';
import type { CommandAvailability } from '../../../domain/party-policy.ts';
import type { FillingSiteCommand, FillingSiteRowCommand, FillingZoneRowCommand } from '../../../domain/filling-site-policy.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import type { SectionAction } from '../../common/SectionToolbar.tsx';
import { FILLING_SITE_TEXTS as T } from './filling-site-texts.ts';
import { BLOCKED_TEXTS } from './texts.ts';

/* Modelo de la pestaña «Lugares de llenado»: filtros, órdenes, diálogos y lo que cada fila necesita (G-1867). */

export type FilterId = 'active' | 'inactive' | 'closed' | 'all';

export const FILTERS: ReadonlyArray<{ readonly id: FilterId; readonly label: string; readonly status: FillingSiteStatusFilter | null; readonly empty: string }> = [
  { id: 'active', label: T.filters.active, status: 'active', empty: T.noneActive },
  { id: 'inactive', label: T.filters.inactive, status: 'inactive', empty: T.noneInactive },
  { id: 'closed', label: T.filters.closed, status: 'closed', empty: T.noneClosed },
  { id: 'all', label: T.filters.all, status: null, empty: T.noneAll },
];

export const SITE_LABELS: Readonly<Record<FillingSiteRowCommand, string>> = {
  editFillingSite: T.edit,
  deactivateFillingSite: T.deactivate,
  reactivateFillingSite: T.reactivate,
  closeFillingSite: T.close,
};

export const ZONE_LABELS: Readonly<Record<FillingZoneRowCommand, string>> = {
  editFillingZone: T.edit,
  deactivateFillingZone: T.deactivate,
  reactivateFillingZone: T.reactivate,
};

/** Hojas de detalles de solo lectura: el código del lugar o de la zona las abre a quien no puede editarlos. */
type ViewDialog = { readonly kind: 'viewSite'; readonly site: FillingSite } | { readonly kind: 'viewZone'; readonly site: FillingSite; readonly zone: FillingZone };

/** Diálogos con una orden detrás: se cierran si la orden deja de estar disponible. */
type CommandDialog =
  | { readonly kind: 'openSite' }
  | { readonly kind: 'editSite'; readonly site: FillingSite }
  | { readonly kind: 'closeSite'; readonly site: FillingSite }
  | { readonly kind: 'addZone'; readonly site: FillingSite }
  | { readonly kind: 'editZone'; readonly site: FillingSite; readonly zone: FillingZone };

/** Diálogos de la pestaña: uno a la vez, con retorno del foco a su disparador. */
export type FillingDialog = CommandDialog | ViewDialog;

export function isViewDialog(dialog: FillingDialog): dialog is ViewDialog {
  return dialog.kind === 'viewSite' || dialog.kind === 'viewZone';
}

export const DIALOG_COMMAND: Readonly<Record<CommandDialog['kind'], FillingSiteCommand>> = {
  openSite: 'openFillingSite',
  editSite: 'editFillingSite',
  closeSite: 'closeFillingSite',
  addZone: 'addFillingZone',
  editZone: 'editFillingZone',
};

/** Selectores de los botones de menú: el foco vuelve a ellos al cerrar un diálogo o tras una acción de un clic. */
export function fillingSiteMenuSelector(siteId: string): string {
  return `[data-filling-site-menu="${siteId}"] button[aria-haspopup="menu"]`;
}

export function fillingZoneMenuSelector(zoneId: string): string {
  return `[data-filling-zone-menu="${zoneId}"] button[aria-haspopup="menu"]`;
}

/** Atributos de los códigos del lugar y de la zona: el foco vuelve a ellos al cerrar su hoja. */
export const SITE_CODE = 'filling-site-code';
export const ZONE_CODE = 'filling-zone-code';

export const focusOn =
  (selector: string): FocusTarget =>
  () =>
    document.querySelector<HTMLElement>(selector);

export type HeadingLevel = 3 | 4;
export type KindNames = Readonly<Record<string, string>>;
export type Availability = (command: FillingSiteCommand) => CommandAvailability;

/** Lo que cada fila necesita para ofrecer y ejecutar sus órdenes. */
export interface RowActions {
  readonly availability: Availability;
  readonly onSiteCommand: (command: FillingSiteRowCommand, site: FillingSite) => void;
  readonly onZoneCommand: (command: FillingZoneRowCommand, site: FillingSite, zone: FillingZone) => void;
  readonly onAddZone: (site: FillingSite, trigger: HTMLElement) => void;
  /** El código del lugar abre su hoja: la de edición para quien puede editarlo; la de detalles para quien no. */
  readonly onOpenSite: (site: FillingSite) => void;
  /** Lo mismo con el código de una zona. */
  readonly onOpenZone: (site: FillingSite, zone: FillingZone) => void;
}

export function sectionAction(state: CommandAvailability, label: string, onSelect: (trigger: HTMLElement) => void): SectionAction | null {
  switch (state.kind) {
    case 'hidden':
      return null;
    case 'blocked':
      return { kind: 'blocked', label, reason: BLOCKED_TEXTS[state.reason] };
    case 'available':
      return { kind: 'available', label, onSelect };
  }
}
