import type { Party } from '@mdm/contracts';
import type { PartyCache } from '../../../application/party-writes.ts';
import type { BusinessUnitTab } from '../../../domain/business-unit-assignment.ts';
import type { RoleNames } from '../../common/field-messages.ts';
import { AddIdentifierDialog } from './dialogs/AddIdentifierDialog.tsx';
import { ArchiveDialog } from './dialogs/ArchiveDialog.tsx';
import { AssignRoleDialog } from './dialogs/AssignRoleDialog.tsx';
import { BusinessUnitAssignmentDialog } from './dialogs/BusinessUnitAssignmentDialog.tsx';
import { ClassifyDialog } from './dialogs/ClassifyDialog.tsx';
import { CloseEstablishmentDialog } from './dialogs/CloseEstablishmentDialog.tsx';
import { ContactDialog } from './dialogs/ContactDialog.tsx';
import { DeactivateContactDialog } from './dialogs/DeactivateContactDialog.tsx';
import { EndBusinessUnitDialog } from './dialogs/EndBusinessUnitDialog.tsx';
import { EndClassificationDialog } from './dialogs/EndClassificationDialog.tsx';
import { EndRelationshipDialog } from './dialogs/EndRelationshipDialog.tsx';
import { EstablishmentDialog } from './dialogs/EstablishmentDialog.tsx';
import { ExpireIdentifierDialog } from './dialogs/ExpireIdentifierDialog.tsx';
import { LinkReferenceDialog } from './dialogs/LinkReferenceDialog.tsx';
import { LocationDialog } from './dialogs/LocationDialog.tsx';
import { NewRelationshipDialog } from './dialogs/NewRelationshipDialog.tsx';
import { RenameDialog } from './dialogs/RenameDialog.tsx';
import { SuspendDialog } from './dialogs/SuspendDialog.tsx';
import { TerminateRoleDialog } from './dialogs/TerminateRoleDialog.tsx';
import { UnlinkReferenceDialog } from './dialogs/UnlinkReferenceDialog.tsx';
import type { OpenDialog } from './party-page-model.ts';

/* Qué diálogo abre cada orden de la ficha de la organización (G-1867). */

/** Diálogos de las partes con su propio formulario: establecimientos, contactos y clasificaciones. */
type PartPartDialog = Extract<OpenDialog, { readonly kind: 'openEstablishment' | 'editEstablishment' | 'closeEstablishment' | 'addContact' | 'editContact' | 'deactivateContact' | 'classify' | 'endClassification' }>;

const PART_DIALOG_KINDS: ReadonlySet<OpenDialog['kind']> = new Set(['openEstablishment', 'editEstablishment', 'closeEstablishment', 'addContact', 'editContact', 'deactivateContact', 'classify', 'endClassification']);

function isPartDialog(dialog: OpenDialog): dialog is PartPartDialog {
  return PART_DIALOG_KINDS.has(dialog.kind);
}

function PartyPartDialog({ dialog, ...props }: { readonly dialog: PartPartDialog; readonly party: Party; readonly cache: PartyCache; readonly onClose: () => void }) {
  switch (dialog.kind) {
    case 'openEstablishment':
      return <EstablishmentDialog {...props} mode={{ kind: 'open' }} />;
    case 'editEstablishment':
      return <EstablishmentDialog {...props} mode={{ kind: 'edit', establishment: dialog.establishment }} />;
    case 'closeEstablishment':
      return <CloseEstablishmentDialog {...props} establishment={dialog.establishment} />;
    case 'addContact':
      return <ContactDialog {...props} mode={{ kind: 'add' }} />;
    case 'editContact':
      return <ContactDialog {...props} mode={{ kind: 'edit', contact: dialog.contact }} />;
    case 'deactivateContact':
      return <DeactivateContactDialog {...props} contact={dialog.contact} />;
    case 'classify':
      return <ClassifyDialog {...props} />;
    case 'endClassification':
      return <EndClassificationDialog {...props} classification={dialog.classification} />;
  }
}

type BusinessUnitDialogKind = Extract<OpenDialog, { readonly kind: 'assignBusinessUnit' | 'editBusinessUnit' | 'endBusinessUnit' }>;

function isBusinessUnitDialog(dialog: OpenDialog): dialog is BusinessUnitDialogKind {
  return dialog.kind === 'assignBusinessUnit' || dialog.kind === 'editBusinessUnit' || dialog.kind === 'endBusinessUnit';
}

/** D-MDM-20 a D-MDM-22 (PROP-MDM-006 §9.2). Sin rol habilitante no terminado no se abren: la pestaña es solo historia. */
function BusinessUnitPartyDialog({ dialog, tab, ...props }: { readonly dialog: BusinessUnitDialogKind; readonly tab: BusinessUnitTab; readonly party: Party; readonly cache: PartyCache; readonly onClose: () => void }) {
  if (dialog.kind === 'endBusinessUnit') return <EndBusinessUnitDialog {...props} assignment={dialog.assignment} />;
  if (tab.kind !== 'open') return null;
  return dialog.kind === 'assignBusinessUnit' ? (
    <BusinessUnitAssignmentDialog {...props} mode={{ kind: 'assign', role: tab.role, initial: dialog.initial }} />
  ) : (
    <BusinessUnitAssignmentDialog {...props} mode={{ kind: 'edit', role: tab.role, assignment: dialog.assignment }} />
  );
}

export function PartyDialog({
  dialog,
  party,
  cache,
  roleNames,
  tab,
  onClose,
}: {
  readonly dialog: OpenDialog;
  readonly party: Party;
  readonly cache: PartyCache;
  readonly roleNames: RoleNames;
  readonly tab: BusinessUnitTab;
  readonly onClose: () => void;
}) {
  const props = { party, cache, onClose };
  if (isPartDialog(dialog)) return <PartyPartDialog {...props} dialog={dialog} />;
  if (isBusinessUnitDialog(dialog)) return <BusinessUnitPartyDialog {...props} dialog={dialog} tab={tab} />;
  switch (dialog.kind) {
    case 'rename':
      return <RenameDialog {...props} />;
    case 'editLocation':
      return <LocationDialog {...props} />;
    case 'suspend':
      return <SuspendDialog {...props} />;
    case 'archive':
      return <ArchiveDialog {...props} />;
    case 'addIdentifier':
      return <AddIdentifierDialog {...props} />;
    case 'expireIdentifier':
      return <ExpireIdentifierDialog {...props} identifier={dialog.identifier} />;
    case 'assignRole':
      return <AssignRoleDialog {...props} />;
    case 'terminateRole':
      return <TerminateRoleDialog {...props} role={dialog.role} roleNames={roleNames} />;
    case 'startRelationship':
      return <NewRelationshipDialog {...props} />;
    case 'endRelationship':
      return <EndRelationshipDialog {...props} relationship={dialog.relationship} />;
    case 'linkReference':
      return <LinkReferenceDialog {...props} />;
    case 'unlinkReference':
      return <UnlinkReferenceDialog {...props} reference={dialog.reference} />;
  }
}
