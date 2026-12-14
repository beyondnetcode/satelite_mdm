import { isTerminalPartyStatus, type Establishment, type FillingSite, type FillingZone, type PartyStatus } from '@mdm/contracts';
import type { CommandAvailability } from './party-policy.ts';
import type { MdmAction } from './permissions.ts';

/**
 * Qué se ofrece en la pestaña «Lugares de llenado» del establecimiento (PROP-MDM-005 §7, D-961). Solo decide qué NO
 * ofrecer: el servidor decide igualmente y la interfaz pinta su `409` o su `403` (ADR-0165 P-SEC-01).
 */
export const FILLING_SITE_COMMANDS = [
  'openFillingSite',
  'editFillingSite',
  'deactivateFillingSite',
  'reactivateFillingSite',
  'closeFillingSite',
  'addFillingZone',
  'editFillingZone',
  'deactivateFillingZone',
  'reactivateFillingZone',
] as const;
export type FillingSiteCommand = (typeof FILLING_SITE_COMMANDS)[number];

/** Todas exigen `party.maintain` (DA-06): abrir, editar, desactivar, reactivar y cerrar van juntos. */
const PERMISSION: MdmAction = 'fillingSite.maintain';

/**
 * Política de estado de la Party (API-MDM-002 §6.2, extendida en PROP-MDM-005 §3.5): abrir o reactivar un lugar y añadir
 * una zona exigen la Party `Active`. Con la Party suspendida se ofrecen deshabilitadas con su motivo, no ocultas.
 */
const REQUIRES_ACTIVE_PARTY: ReadonlySet<FillingSiteCommand> = new Set(['openFillingSite', 'reactivateFillingSite', 'addFillingZone']);

/** Por qué la pestaña es de solo lectura, si lo es; `null` si se puede mantener. */
export type FillingSiteReadOnlyReason = 'party_closed' | 'establishment_closed' | 'no_permission';

export function fillingSitesReadOnly(partyStatus: PartyStatus, establishment: Pick<Establishment, 'isClosed'>, can: (action: MdmAction) => boolean): FillingSiteReadOnlyReason | null {
  if (isTerminalPartyStatus(partyStatus)) return 'party_closed';
  // `INV-PTY-22`: cerrar el establecimiento cerró sus lugares; nada se abre ni se reactiva en él.
  if (establishment.isClosed) return 'establishment_closed';
  return can(PERMISSION) ? null : 'no_permission';
}

/** Disponibilidad de una orden sobre los lugares de un establecimiento (sin mirar aún el lugar ni la zona). */
export function fillingSiteAvailability(
  command: FillingSiteCommand,
  partyStatus: PartyStatus,
  establishment: Pick<Establishment, 'isClosed'>,
  can: (action: MdmAction) => boolean,
): CommandAvailability {
  if (fillingSitesReadOnly(partyStatus, establishment, can) !== null) return { kind: 'hidden' };
  if (partyStatus === 'Suspended' && REQUIRES_ACTIVE_PARTY.has(command)) return { kind: 'blocked', reason: 'party_suspended' };
  return { kind: 'available' };
}

export type FillingSiteRowCommand = Extract<FillingSiteCommand, 'editFillingSite' | 'deactivateFillingSite' | 'reactivateFillingSite' | 'closeFillingSite'>;

/** Órdenes por lugar. Uno cerrado no admite ninguna (`INV-PTY-23`). */
export function fillingSiteRowCommands(site: Pick<FillingSite, 'status'>): readonly FillingSiteRowCommand[] {
  switch (site.status) {
    case 'Active':
      return ['editFillingSite', 'deactivateFillingSite', 'closeFillingSite'];
    case 'Inactive':
      return ['editFillingSite', 'reactivateFillingSite', 'closeFillingSite'];
    case 'Closed':
      return [];
  }
}

export type FillingZoneRowCommand = Extract<FillingSiteCommand, 'editFillingZone' | 'deactivateFillingZone' | 'reactivateFillingZone'>;

/** Órdenes por zona: ninguna si su lugar está cerrado (`INV-PTY-23`). */
export function fillingZoneRowCommands(site: Pick<FillingSite, 'status'>, zone: Pick<FillingZone, 'status'>): readonly FillingZoneRowCommand[] {
  if (site.status === 'Closed') return [];
  return zone.status === 'Active' ? ['editFillingZone', 'deactivateFillingZone'] : ['editFillingZone', 'reactivateFillingZone'];
}

/** ¿Se ofrece «Añadir zona» en este lugar? Solo si no está cerrado. */
export function canAddZoneTo(site: Pick<FillingSite, 'status'>): boolean {
  return site.status !== 'Closed';
}
