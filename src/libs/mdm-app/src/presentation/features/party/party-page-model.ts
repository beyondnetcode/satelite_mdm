import type { Establishment, ExternalReference, MdmGateway, Party, PartyBusinessUnit, PartyClassification, PartyContact, PartyIdentifier, PartyRelationship, PartyRole, PartyRoleType } from '@mdm/contracts';
import type { MenuItem } from '@suite/ui';
import { businessUnitTab, enablingRoleTypeCodes, type AssignmentDraft, type BusinessUnitTab } from '../../../domain/business-unit-assignment.ts';
import { limaToday } from '../../../domain/field-rules.ts';
import type { PartyCommand } from '../../../domain/party-policy.ts';
import type { MdmAction } from '../../../domain/permissions.ts';
import type { RoleNames } from '../../common/field-messages.ts';
import type { SectionAction } from '../../common/SectionToolbar.tsx';
import type { BusinessUnitNotice } from './BusinessUnitsPanel.tsx';
import type { QuickActionRunner } from './QuickAction.tsx';
import { roleMenuSelector } from './RolesPanel.tsx';
import type { Availability } from './row-menu.ts';
import { BLOCKED_TEXTS, ESTABLISHMENT_TEXTS as E, PARTY_TEXTS as T, ROLE_TEXTS as R, SECTION_TEXTS as S } from './texts.ts';
import { PARTY_SECTIONS, type PartySection } from './party-sections.ts';

/* Modelo de la ficha de la organización (P-MDM-02): secciones, diálogos, órdenes y acciones de un clic, sin JSX (G-1867). */

export type Section = PartySection;

export function sectionOf(value: string | null): Section {
  return PARTY_SECTIONS.find((section) => section === value) ?? 'datos';
}

export type OpenDialog =
  | { readonly kind: 'rename' }
  | { readonly kind: 'editLocation' }
  | { readonly kind: 'classify' }
  | { readonly kind: 'endClassification'; readonly classification: PartyClassification }
  | { readonly kind: 'suspend' }
  | { readonly kind: 'archive' }
  | { readonly kind: 'addIdentifier' }
  | { readonly kind: 'expireIdentifier'; readonly identifier: PartyIdentifier }
  | { readonly kind: 'assignRole' }
  | { readonly kind: 'terminateRole'; readonly role: PartyRole }
  | { readonly kind: 'openEstablishment' }
  | { readonly kind: 'editEstablishment'; readonly establishment: Establishment }
  | { readonly kind: 'closeEstablishment'; readonly establishment: Establishment }
  | { readonly kind: 'addContact' }
  | { readonly kind: 'editContact'; readonly contact: PartyContact }
  | { readonly kind: 'deactivateContact'; readonly contact: PartyContact }
  | { readonly kind: 'startRelationship' }
  | { readonly kind: 'endRelationship'; readonly relationship: PartyRelationship }
  | { readonly kind: 'linkReference' }
  | { readonly kind: 'unlinkReference'; readonly reference: ExternalReference }
  | { readonly kind: 'assignBusinessUnit'; readonly initial: AssignmentDraft | null }
  | { readonly kind: 'editBusinessUnit'; readonly assignment: PartyBusinessUnit }
  | { readonly kind: 'endBusinessUnit'; readonly assignment: PartyBusinessUnit };

export const DIALOG_COMMAND: Readonly<Record<OpenDialog['kind'], PartyCommand>> = {
  rename: 'rename',
  // D-1057: la ubicación viaja en el comando de datos generales (P-04): mismo permiso y estado que «Editar nombres».
  editLocation: 'rename',
  classify: 'classify',
  endClassification: 'endClassification',
  suspend: 'suspend',
  archive: 'archive',
  addIdentifier: 'addIdentifier',
  expireIdentifier: 'expireIdentifier',
  assignRole: 'assignRole',
  terminateRole: 'terminateRole',
  openEstablishment: 'openEstablishment',
  editEstablishment: 'editEstablishment',
  closeEstablishment: 'closeEstablishment',
  addContact: 'addContact',
  editContact: 'editContact',
  deactivateContact: 'deactivateContact',
  startRelationship: 'startRelationship',
  endRelationship: 'endRelationship',
  linkReference: 'linkReference',
  unlinkReference: 'unlinkReference',
  assignBusinessUnit: 'assignBusinessUnit',
  editBusinessUnit: 'editBusinessUnit',
  endBusinessUnit: 'endBusinessUnit',
};

export function menuItems(commands: ReadonlySet<PartyCommand>, open: (dialog: OpenDialog) => void, activate: () => void): MenuItem[] {
  const items: Array<MenuItem | null> = [
    commands.has('rename')
      ? {
          id: 'rename',
          label: T.rename,
          onSelect: () => open({ kind: 'rename' }),
        }
      : null,
    commands.has('suspend')
      ? {
          id: 'suspend',
          label: T.suspend,
          onSelect: () => open({ kind: 'suspend' }),
        }
      : null,
    commands.has('activate') ? { id: 'activate', label: T.activate, onSelect: activate } : null,
    commands.has('archive')
      ? {
          id: 'archive',
          label: T.archive,
          onSelect: () => open({ kind: 'archive' }),
        }
      : null,
  ];
  return items.filter((item): item is MenuItem => item !== null);
}

/** Acción primaria de una sección según su disponibilidad: oculta, disponible o bloqueada con su motivo. */
export function sectionAction(command: PartyCommand, label: string, availability: Availability, onSelect: (trigger: HTMLElement) => void): SectionAction | null {
  const state = availability(command);
  switch (state.kind) {
    case 'hidden':
      return null;
    case 'blocked':
      return { kind: 'blocked', label, reason: BLOCKED_TEXTS[state.reason] };
    case 'available':
      return { kind: 'available', label, onSelect };
  }
}

/** Antes de una acción de un clic lanzada desde un menú: el foco vuelve a su botón (el elemento del menú desaparece). */
export function focusTrigger(selector: string): void {
  document.querySelector<HTMLElement>(selector)?.focus();
}

/** Lo que necesita una acción de un clic sobre una parte de la ficha. */
interface QuickTarget {
  readonly runner: QuickActionRunner;
  readonly gateway: MdmGateway;
  readonly party: Party;
}

export function runRoleQuickAction({ runner, gateway, party }: QuickTarget, role: PartyRole, name: string, activate: boolean) {
  focusTrigger(roleMenuSelector(role.roleId));
  runner.run(
    activate
      ? {
          operation: 'P-14',
          write: () => gateway.activateRole(party.id, role.roleId, { reason: null }, party.version),
          success: R.activatedOk(name),
          context: { notFoundSubject: 'el rol' },
        }
      : {
          operation: 'P-13',
          write: () => gateway.suspendRole(party.id, role.roleId, { reason: null }, party.version),
          success: R.suspendedOk(name),
          context: { notFoundSubject: 'el rol' },
        },
  );
}

export function runEstablishmentQuickAction({ runner, gateway, party }: QuickTarget, establishment: Establishment, reactivate: boolean) {
  runner.run(
    reactivate
      ? {
          operation: 'P-21',
          write: () => gateway.reactivateEstablishment(party.id, establishment.id, { reason: null }, party.version),
          success: E.reactivatedOk(establishment.code),
          context: { notFoundSubject: 'el establecimiento' },
        }
      : {
          operation: 'P-20',
          write: () => gateway.deactivateEstablishment(party.id, establishment.id, { reason: null }, party.version),
          success: E.deactivatedOk(establishment.code),
          context: { notFoundSubject: 'el establecimiento' },
        },
  );
}

/**
 * Contactos: solo organizaciones y con su permiso (`party.read_contact`, API-MDM-002 0.20.0 §8.1). Sin él, la pestaña no
 * figura y `?seccion=contactos` cae a «Datos generales».
 */
export function canSeeContacts(party: Party, can: (action: MdmAction) => boolean): boolean {
  return party.type === 'ORGANIZATION' && can('contact.read');
}

/**
 * «Referencias externas» ya no figura (G-1799, 2026-12-03): el mapeo de códigos con terceros pasa a XMS. Un enlace antiguo a
 * `?seccion=referencias` cae en «Datos generales». La API no cambia hasta el ADR (expand/contract).
 */
export function shownSection(requested: Section, contactsVisible: boolean, unitsVisible: boolean, relationshipsVisible = true): Section {
  if (requested === 'relaciones' && !relationshipsVisible) return 'datos';
  if (requested === 'referencias') return 'datos';
  if (requested === 'contactos' && !contactsVisible) return 'datos';
  return requested === 'unidades-negocio' && !unitsVisible ? 'datos' : requested;
}

/** Estado de «Unidades de negocio»; `served: false`, sin pestaña: el servidor aún no las sirve (G-741). */
export function businessUnitTabOf(party: Party, roleTypes: readonly PartyRoleType[], served: boolean): BusinessUnitTab {
  return served ? businessUnitTab(party, enablingRoleTypeCodes(roleTypes), limaToday()) : { kind: 'hidden' };
}

/** «Unidades de negocio» tras «Roles» (§9.1), con el contador de las vigentes; solo si la pestaña existe (DA-11). */
export function businessUnitTabItem(tab: BusinessUnitTab, party: Party): ReadonlyArray<{ readonly id: Section; readonly label: string; readonly count?: number }> {
  if (tab.kind === 'hidden') return [];
  return [{ id: 'unidades-negocio', label: S.businessUnits, count: party.businessUnits.filter((unit) => unit.displayStatus === 'Current').length }];
}

/** Aviso del estado de la pestaña: rol o Party suspendidos (con la pestaña abierta) o solo historia. */
export function businessUnitNotice(tab: BusinessUnitTab, party: Party, roleNames: RoleNames): BusinessUnitNotice {
  if (tab.kind === 'history') return { kind: 'history' };
  if (tab.kind === 'hidden') return { kind: 'none' };
  if (tab.role.status === 'Suspended') return { kind: 'role_suspended', roleName: roleNames[tab.role.roleTypeCode] ?? tab.role.roleTypeCode };
  return party.status === 'Suspended' ? { kind: 'party_suspended' } : { kind: 'none' };
}

/** La pestaña «Contactos» si se ve (sin contador: se cargan al abrirla, P-26). */
export function contactTab(visible: boolean): ReadonlyArray<{ readonly id: Section; readonly label: string }> {
  return visible ? [{ id: 'contactos', label: S.contacts }] : [];
}

/** La pestaña «Relaciones» si el servidor las sirve (sin contador: se cargan al abrirla). */
export function relationshipsTab(visible: boolean): ReadonlyArray<{ readonly id: Section; readonly label: string }> {
  return visible ? [{ id: 'relaciones', label: S.relationships }] : [];
}

export const SECTION_HEADINGS: Readonly<Record<Section, (code: string) => string>> = {
  datos: S.generalHeading,
  identificadores: S.identifiersHeading,
  roles: S.rolesHeading,
  'unidades-negocio': S.businessUnitsHeading,
  establecimientos: S.establishmentsHeading,
  contactos: S.contactsHeading,
  relaciones: S.relationshipsHeading,
  referencias: S.referencesHeading,
  historial: S.historyHeading,
};
