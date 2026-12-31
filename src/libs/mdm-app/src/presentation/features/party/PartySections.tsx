import type { Establishment, Party, PartyBusinessUnit, PartyContact } from '@mdm/contracts';
import { InlineNotice } from '@suite/ui';
import type { ReactNode } from 'react';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { assignAvailability, canChangeAssignment, reassignableUnits, reassignmentDraft, type BusinessUnitTab } from '../../../domain/business-unit-assignment.ts';
import type { PartyCommand } from '../../../domain/party-policy.ts';
import type { MdmAction } from '../../../domain/permissions.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import type { RoleNames } from '../../common/field-messages.ts';
import type { SectionAction } from '../../common/SectionToolbar.tsx';
import { BUSINESS_UNIT_TAB_TEXTS as B } from './business-unit-texts.ts';
import { BusinessUnitsPanel, businessUnitMenuSelector } from './BusinessUnitsPanel.tsx';
import { ContactsPanel, contactMenuSelector } from './ContactsPanel.tsx';
import { CONTACT_TEXTS as C } from './contact-texts.ts';
import { FillingSitesPanel } from './FillingSitesPanel.tsx';
import { businessUnitNotice, sectionAction, type OpenDialog, type Section } from './party-page-model.ts';
import type { Availability } from './row-menu.ts';
import { PARTY_TEXTS as T } from './texts.ts';

/* Pestañas de la ficha con lógica propia: unidades de negocio, contactos y lugares de llenado (G-1867). */

/**
 * Un enlace a `?seccion=unidades-negocio` de una organización sin la pestaña cae en «Datos» con un aviso (§9.1). Mientras llega
 * C-02, la bandera del tipo de rol aún no se conoce: no se avisa.
 */
export function UnitsUnavailableNotice({ requested, shown, catalogLoaded }: { readonly requested: Section; readonly shown: Section; readonly catalogLoaded: boolean }) {
  // Con `mdm-api` la pestaña falta porque aún no se sirve, no por los roles de la empresa: el aviso no aplica.
  const inPartyApi = useInPartyApiArea();
  if (inPartyApi || requested !== 'unidades-negocio' || shown !== 'datos' || !catalogLoaded) return null;
  return <InlineNotice severity="info">{T.businessUnitsUnavailable}</InlineNotice>;
}

/** Pestaña «Unidades de negocio» (PROP-MDM-006 §9.1): BU-01 al abrirla y D-MDM-20 a D-MDM-22 según rol, estado y permiso. */
export function PartyBusinessUnitsSection({
  section,
  party,
  tab,
  roleNames,
  can,
  open,
}: {
  /** Solo se pinta en su pestaña. */
  readonly section: Section;
  readonly party: Party;
  readonly tab: BusinessUnitTab;
  readonly roleNames: RoleNames;
  readonly can: (action: MdmAction) => boolean;
  readonly open: (dialog: OpenDialog, returnFocusTo: FocusTarget) => void;
}) {
  const today = useToday();
  if (section !== 'unidades-negocio') return null;
  const canAssign = can('businessUnit.assign');
  const availability = assignAvailability(party, tab, canAssign);
  const trigger = (unit: PartyBusinessUnit): FocusTarget => () => document.querySelector<HTMLElement>(businessUnitMenuSelector(unit.id));
  const assign: SectionAction | null =
    availability.kind === 'hidden'
      ? null
      : availability.kind === 'blocked'
        ? { kind: 'blocked', label: B.assign, reason: B.blocked[availability.reason] }
        : { kind: 'available', label: B.assign, onSelect: (button) => open({ kind: 'assignBusinessUnit', initial: null }, () => button) };
  const reassignable = availability.kind === 'available' ? reassignableUnits(party, availability.role.roleId) : [];
  return (
    <BusinessUnitsPanel
      partyId={party.id}
      code={party.code}
      notice={businessUnitNotice(tab, party, roleNames)}
      assign={assign}
      canAssign={canAssign}
      reassignable={reassignable}
      onReassign={
        availability.kind === 'available'
          ? (previous, button) => open({ kind: 'assignBusinessUnit', initial: reassignmentDraft(previous, availability.role, today) }, () => button)
          : null
      }
      onEdit={
        tab.kind === 'open' && canChangeAssignment(party, { status: 'Active' }, canAssign) ? (unit, back) => open({ kind: 'editBusinessUnit', assignment: unit }, back ?? trigger(unit)) : null
      }
      onEnd={canChangeAssignment(party, { status: 'Active' }, canAssign) ? (unit) => open({ kind: 'endBusinessUnit', assignment: unit }, trigger(unit)) : null}
    />
  );
}

/** Pestaña «Contactos» de la ficha: P-26 al abrirla y los diálogos D-MDM-15 y D-MDM-16 según rol y estado. */
export function PartyContactsSection({
  party,
  commands,
  availability,
  open,
}: {
  readonly party: Party;
  readonly commands: ReadonlySet<PartyCommand>;
  readonly availability: Availability;
  readonly open: (dialog: OpenDialog, returnFocusTo: FocusTarget) => void;
}) {
  const trigger = (contact: PartyContact): FocusTarget => () => document.querySelector<HTMLElement>(contactMenuSelector(contact.id));
  return (
    <ContactsPanel
      partyId={party.id}
      code={party.code}
      establishments={party.establishments}
      add={sectionAction('addContact', C.add, availability, (button) => open({ kind: 'addContact' }, () => button))}
      onEdit={commands.has('editContact') ? (contact, back) => open({ kind: 'editContact', contact }, back ?? trigger(contact)) : null}
      onDeactivate={commands.has('deactivateContact') ? (contact) => open({ kind: 'deactivateContact', contact }, trigger(contact)) : null}
    />
  );
}

/** Lugares y zonas de llenado del establecimiento (PROP-MDM-005 §7): solo organizaciones, y si el servidor los sirve; los leen todos (`party.read`). */
export function fillingSitesOf(party: Party, served: boolean): { readonly fillingSites?: (establishment: Establishment, level: 3 | 4) => ReactNode } {
  if (!served || party.type !== 'ORGANIZATION') return {};
  return { fillingSites: (establishment, level) => <FillingSitesPanel party={party} establishment={establishment} headingLevel={level} /> };
}
