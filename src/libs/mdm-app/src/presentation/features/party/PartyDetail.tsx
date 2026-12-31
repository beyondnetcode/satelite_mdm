import type { Establishment, Party, PartyRole, PartyRoleType } from '@mdm/contracts';
import { Tabs, panelId, tabId } from '@suite/ui';
import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { usePartyCache } from '../../../application/party-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useToday } from '../../../application/tenant-region.ts';
import type { EstablishmentRowCommand } from '../../../domain/establishment-form.ts';
import { availableCommands, commandAvailability } from '../../../domain/party-policy.ts';
import type { RoleRowCommand } from '../../../domain/role-state.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import type { RoleNames } from '../../common/field-messages.ts';
import { SectionHelp } from '../../common/SectionHelp.tsx';
import { EstablishmentsPanel, establishmentMenuSelector } from './EstablishmentsPanel.tsx';
import { GeneralDataPanel } from './GeneralDataPanel.tsx';
import { HistoryPanel } from './HistoryPanel.tsx';
import { IdentifiersPanel, identifierMenuSelector } from './IdentifiersPanel.tsx';
import { PARTY_MENU_BUTTON, PartyHeader } from './PartyHeader.tsx';
import { PartyDialog } from './PartyDialogs.tsx';
import { PartyBusinessUnitsSection, PartyContactsSection, UnitsUnavailableNotice, fillingSitesOf } from './PartySections.tsx';
import { PartyStateNotice } from './PartyStateNotice.tsx';
import {
  DIALOG_COMMAND,
  SECTION_HEADINGS,
  businessUnitTabItem,
  businessUnitTabOf,
  canSeeContacts,
  contactTab,
  focusTrigger,
  menuItems,
  relationshipsTab,
  runEstablishmentQuickAction,
  runRoleQuickAction,
  sectionAction,
  sectionOf,
  shownSection,
  type OpenDialog,
} from './party-page-model.ts';
import { QuickActionNotice, useQuickAction } from './QuickAction.tsx';
import { RelationshipsPanel, relationshipMenuSelector } from './RelationshipsPanel.tsx';
import { RolesPanel, roleMenuSelector, scopedRoleLabel } from './RolesPanel.tsx';
import type { Availability } from './row-menu.ts';
import { ESTABLISHMENT_TEXTS as E, LOCATION_TEXTS, PARTY_TEXTS as T, RELATIONSHIP_TEXTS as L, ROLE_TEXTS as R, SECTION_TEXTS as S } from './texts.ts';
import { CLASSIFICATION_TEXTS } from './classification-texts.ts';
import { PARTY_SECTION_HELP } from './section-help.ts';

/**
 * La ficha cargada de la organización: cabecera con su menú, aviso de estado, pestañas y el diálogo abierto (P-MDM-02; G-1867).
 */
export function PartyDetail({ party, roleNames, roleTypes }: { readonly party: Party; readonly roleNames: RoleNames; readonly roleTypes: readonly PartyRoleType[] }) {
  const session = useMdmSession();
  const gateway = useMdmGateway();
  const cache = usePartyCache(party.id);
  const [params, setParams] = useSearchParams();
  const contactsVisible = canSeeContacts(party, session.can);
  // Lo que `mdm-api` aún no guarda no tiene pestaña ni aviso (G-741).
  const inPartyApi = useInPartyApiArea();
  const today = useToday();
  const unitsTab = businessUnitTabOf(party, roleTypes, { served: !inPartyApi, today });
  const requested = sectionOf(params.get('seccion'));
  const section = shownSection(requested, contactsVisible, unitsTab.kind !== 'hidden', !inPartyApi);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => sectionHeading.current, []);
  const host = useDialogHost<OpenDialog>(fallback, party.version);
  const activation = useQuickAction(cache);
  const rowAction = useQuickAction(cache);
  const commands = availableCommands(party.status, session.can);
  const availability: Availability = (command) => commandAvailability(command, party.status, session.can);
  const menuButton: FocusTarget = () => document.querySelector<HTMLElement>(PARTY_MENU_BUTTON);
  const activate = (): void =>
    activation.run({
      operation: 'P-06',
      write: () => gateway.activateParty(party.id, { reason: null }, party.version),
      success: T.activated(party.code),
      context: { partyStatus: 'Active' },
    });
  const items = menuItems(commands, (dialog) => host.open(dialog, menuButton), () => {
    focusTrigger(PARTY_MENU_BUTTON);
    activate();
  });
  // Si el estado cambió (p. ej. tras recargar) y la orden ya no está disponible, el diálogo se cierra.
  const allowed = host.dialog === null || commands.has(DIALOG_COMMAND[host.dialog.kind]);
  const { close } = host;
  useEffect(() => {
    if (!allowed) close();
  }, [allowed, close]);

  const onRoleCommand = (command: RoleRowCommand, role: PartyRole): void => {
    const name = scopedRoleLabel(role, roleNames);
    if (command === 'terminateRole') {
      host.open({ kind: 'terminateRole', role }, () => document.querySelector<HTMLElement>(roleMenuSelector(role.roleId)));
      return;
    }
    runRoleQuickAction({ runner: rowAction, gateway, party }, role, name, command === 'activateRole');
  };
  const onEstablishmentCommand = (command: EstablishmentRowCommand, establishment: Establishment, back?: FocusTarget): void => {
    const trigger = back ?? (() => document.querySelector<HTMLElement>(establishmentMenuSelector(establishment.id)));
    switch (command) {
      case 'editEstablishment':
        host.open({ kind: 'editEstablishment', establishment }, trigger);
        return;
      case 'closeEstablishment':
        host.open({ kind: 'closeEstablishment', establishment }, trigger);
        return;
      case 'deactivateEstablishment':
      case 'reactivateEstablishment':
        runEstablishmentQuickAction({ runner: rowAction, gateway, party }, establishment, command === 'reactivateEstablishment');
    }
  };

  const baseId = `mdm-ficha-${party.id}`;
  return (
    <>
      <PartyHeader party={party} roleNames={roleNames} actions={items} />
      <PartyStateNotice party={party} onActivate={commands.has('activate') ? activate : null} activating={activation.pending} />
      <QuickActionNotice
        state={activation.state}
        onReload={() => {
          activation.dismiss();
          void cache.reload();
        }}
      />
      <div className="flex flex-col gap-4">
        <Tabs
          label={T.sections}
          baseId={baseId}
          value={section}
          onChange={(id) => {
            rowAction.dismiss();
            setParams({ seccion: sectionOf(id) }, { replace: true });
          }}
          items={[
            { id: 'datos', label: S.general },
            { id: 'identificadores', label: S.identifiers, count: party.identifiers.length },
            { id: 'roles', label: S.roles, count: party.roles.filter((role) => role.isCurrent).length },
            ...businessUnitTabItem(unitsTab, party),
            { id: 'establecimientos', label: S.establishments, count: party.establishments.length },
            // Contactos se cargan al abrir su pestaña (P-26, permiso propio): sin contador.
            ...contactTab(contactsVisible),
            // Relaciones se cargan al abrir su pestaña (UX-MDM-001 §5.4): sin contador. Referencias externas ya no (G-1799).
            ...relationshipsTab(!inPartyApi),
            { id: 'historial', label: S.history },
          ]}
        />
        <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, section)} className="flex flex-col gap-4">
          <h2 ref={sectionHeading} tabIndex={-1} className="sr-only">
            {SECTION_HEADINGS[section](party.code)}
          </h2>
          <QuickActionNotice
            state={rowAction.state}
            onReload={() => {
              rowAction.dismiss();
              void cache.reload();
            }}
          />
          <SectionHelp help={PARTY_SECTION_HELP[section]} />
          <UnitsUnavailableNotice requested={requested} shown={section} catalogLoaded={roleTypes.length > 0} />
          {section === 'datos' && (
            <GeneralDataPanel
              party={party}
              editLocation={sectionAction('rename', LOCATION_TEXTS.edit, availability, (trigger) => host.open({ kind: 'editLocation' }, () => trigger))}
              classify={sectionAction('classify', CLASSIFICATION_TEXTS.classify, availability, (trigger) => host.open({ kind: 'classify' }, () => trigger))}
              onEndClassification={
                commands.has('endClassification') ? (classification, trigger) => host.open({ kind: 'endClassification', classification }, () => trigger) : null
              }
            />
          )}
          {section === 'identificadores' && (
            <IdentifiersPanel
              code={party.code}
              identifiers={party.identifiers}
              today={today}
              onAdd={commands.has('addIdentifier') ? (trigger) => host.open({ kind: 'addIdentifier' }, () => trigger) : null}
              onExpire={
                commands.has('expireIdentifier')
                  ? (identifier) =>
                      host.open({ kind: 'expireIdentifier', identifier }, () =>
                        document.querySelector<HTMLElement>(identifierMenuSelector(identifier.identifierId)),
                      )
                  : null
              }
            />
          )}
          {section === 'roles' && (
            <RolesPanel
              code={party.code}
              roles={party.roles}
              roleNames={roleNames}
              today={today}
              assign={sectionAction('assignRole', R.assign, availability, (trigger) => host.open({ kind: 'assignRole' }, () => trigger))}
              availability={availability}
              onCommand={onRoleCommand}
            />
          )}
          <PartyBusinessUnitsSection section={section} party={party} tab={unitsTab} roleNames={roleNames} can={session.can} open={host.open} />
          {section === 'establecimientos' && (
            <EstablishmentsPanel
              partyId={party.id}
              code={party.code}
              open={sectionAction('openEstablishment', E.open, availability, (trigger) => host.open({ kind: 'openEstablishment' }, () => trigger))}
              availability={availability}
              onCommand={onEstablishmentCommand}
              focusFallback={fallback}
              {...fillingSitesOf(party, !inPartyApi)}
            />
          )}
          {section === 'contactos' && <PartyContactsSection party={party} commands={commands} availability={availability} open={host.open} />}
          {section === 'relaciones' && (
            <RelationshipsPanel
              partyId={party.id}
              code={party.code}
              today={today}
              start={sectionAction('startRelationship', L.start, availability, (trigger) => host.open({ kind: 'startRelationship' }, () => trigger))}
              canEnd={commands.has('endRelationship')}
              onEnd={(relationship) =>
                host.open({ kind: 'endRelationship', relationship }, () => document.querySelector<HTMLElement>(relationshipMenuSelector(relationship.id)))
              }
            />
          )}
          {section === 'historial' && <HistoryPanel party={party} roleNames={roleNames} today={today} />}
        </div>
      </div>
      {host.dialog !== null && allowed && <PartyDialog dialog={host.dialog} party={party} cache={cache} roleNames={roleNames} tab={unitsTab} onClose={host.close} />}
    </>
  );
}
