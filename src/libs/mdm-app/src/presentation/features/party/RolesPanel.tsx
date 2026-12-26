import type { PartyRole } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  Switch,
  formatCivilDate,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useState } from 'react';
import { compareRoles, isHistoricalRole, roleRowCommands, type RoleRowCommand } from '../../../domain/role-state.ts';
import type { RoleNames } from '../../common/field-messages.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { RoleStatusTag } from './RoleStatusTag.tsx';
import { hasEnabledItem, rowMenuItems, type Availability } from './row-menu.ts';
import { ROLE_TEXTS as T, SECTION_TEXTS } from './texts.ts';
import { useMdmSession } from '../../../application/session-context.ts';

interface Props {
  readonly code: string;
  readonly roles: readonly PartyRole[];
  readonly roleNames: RoleNames;
  readonly today: string;
  /** «Asignar rol»: `null` si no se ofrece (sin permiso o solo lectura). */
  readonly assign: SectionAction | null;
  readonly availability: Availability;
  readonly onCommand: (command: RoleRowCommand, role: PartyRole) => void;
}

/** Selector del botón del menú de una fila: el foco vuelve a él al cerrar un diálogo o tras una acción de un clic. */
export function roleMenuSelector(roleId: string): string {
  return `[data-role-menu="${roleId}"] button[aria-haspopup="menu"]`;
}

const LABELS: Readonly<Record<RoleRowCommand, string>> = { suspendRole: T.suspend, activateRole: T.activate, terminateRole: T.terminate };

/** «Cliente»: nombre del catálogo; sin catálogo, el código. */
export function roleTypeLabel(role: Pick<PartyRole, 'roleTypeCode'>, roleNames: RoleNames): string {
  return T.typeName(roleNames[role.roleTypeCode] ?? role.roleTypeCode);
}

/** Para quién vale el rol (D-074): el código de la empresa del grupo, o todas. */
function scopeText(role: PartyRole): string {
  return role.companyPartyId === null ? T.allCompanies : (role.companyParty?.code ?? role.companyPartyId);
}

/** «Cliente · UNILOG»: distingue dos roles del mismo tipo para empresas distintas. */
export function scopedRoleLabel(role: PartyRole, roleNames: RoleNames): string {
  const name = roleTypeLabel(role, roleNames);
  return role.companyPartyId === null ? name : `${name} · ${scopeText(role)}`;
}

/** Solo hay columna «Para» si algún rol es de una empresa: con todos para todas no dice nada. */
const hasScopedRole = (roles: readonly PartyRole[]): boolean => roles.some((role) => role.companyPartyId !== null);

function RowMenu({ role, roleNames, availability, onCommand }: { readonly role: PartyRole } & Pick<Props, 'roleNames' | 'availability' | 'onCommand'>) {
  const items = rowMenuItems(roleRowCommands(role), availability, LABELS, (command) => onCommand(command, role));
  // Un rol terminado no tiene menú (terminal); tampoco uno cuyas órdenes están todas bloqueadas u ocultas.
  if (!hasEnabledItem(items)) return null;
  return (
    <div data-role-menu={role.roleId}>
      <ActionMenu scrollable label={T.moreActions(scopedRoleLabel(role, roleNames))} items={items} />
    </div>
  );
}

/** Atributo del tipo del rol: el foco vuelve a él al cerrar su hoja. */
const CODE_ATTRIBUTE = 'role-code';

/** El tipo del rol abre su hoja de detalles: un rol no se edita (se suspende, reactiva o termina). */
type OpenRole = (role: PartyRole) => void;

function TypeButton({ role, roleNames, onOpen }: { readonly role: PartyRole; readonly roleNames: RoleNames; readonly onOpen: OpenRole }) {
  return (
    <RowCodeButton attribute={CODE_ATTRIBUTE} id={role.roleId} onOpen={() => onOpen(role)}>
      {roleTypeLabel(role, roleNames)}
    </RowCodeButton>
  );
}

function validity(role: PartyRole): { readonly from: string; readonly to: string } {
  return { from: formatCivilDate(role.validFrom), to: role.validTo === null ? T.open : formatCivilDate(role.validTo) };
}

/** Roles de la ficha sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function RolesTable({ code, items, onOpen, ...row }: { readonly items: readonly PartyRole[]; readonly onOpen: OpenRole } & Pick<Props, 'code' | 'roleNames' | 'today' | 'availability' | 'onCommand'>) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<PartyRole>> = [
    { id: 'type', label: T.type, required: true, render: (role) => <TypeButton role={role} roleNames={row.roleNames} onOpen={onOpen} /> },
    ...(hasScopedRole(items) ? [{ id: 'company', label: T.company, primary: true, render: scopeText }] : []),
    { id: 'status', label: T.status, primary: true, render: (role) => <RoleStatusTag role={role} today={row.today} /> },
    { id: 'from', label: T.from, primary: true, cellClassName: 'tabular-nums', render: (role) => validity(role).from },
    { id: 'to', label: T.to, primary: true, cellClassName: 'tabular-nums', render: (role) => validity(role).to },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.ficha.roles', session.userId), columns });
  return (
    <CollectionView
      label={SECTION_TEXTS.rolesHeading(code)}
      rows={items}
      rowKey={(role) => role.roleId}
      columns={columns}
      preference={preference}
      rowActions={{ label: T.rowActions, render: (role) => <RowMenu role={role} roleNames={row.roleNames} availability={row.availability} onCommand={row.onCommand} /> }}
    />
  );
}

function RoleCards({ items, onOpen, ...row }: { readonly items: readonly PartyRole[]; readonly onOpen: OpenRole } & Pick<Props, 'roleNames' | 'today' | 'availability' | 'onCommand'>) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((role) => {
        const dates = validity(role);
        return (
          <li key={role.roleId} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-title-medium">
                <TypeButton role={role} roleNames={row.roleNames} onOpen={onOpen} />
              </span>
              <RoleStatusTag role={role} today={row.today} />
              {role.companyPartyId !== null && <span className="text-body-medium">{`${T.company}: ${scopeText(role)}`}</span>}
              <span className="text-body-medium text-on-surface-variant tabular-nums">{`${T.from} ${dates.from} – ${dates.to}`}</span>
            </div>
            <RowMenu role={role} roleNames={row.roleNames} availability={row.availability} onCommand={row.onCommand} />
          </li>
        );
      })}
    </ul>
  );
}

/** Los datos del rol en una hoja de detalles de solo lectura, con los formatos de la fila. */
function RoleDetails({ role, roleNames, today, onClose }: { readonly role: PartyRole; readonly roleNames: RoleNames; readonly today: string; readonly onClose: () => void }) {
  const dates = validity(role);
  const items = [
    { label: T.type, value: roleTypeLabel(role, roleNames) },
    { label: T.company, value: role.companyParty === null ? scopeText(role) : `${role.companyParty.legalName} (${role.companyParty.code})` },
    { label: T.status, value: <RoleStatusTag role={role} today={today} /> },
    { label: T.from, value: dates.from },
    { label: T.to, value: dates.to },
  ];
  return <DetailsSheet title={T.viewTitle(scopedRoleLabel(role, roleNames))} items={items} onClose={onClose} />;
}

/**
 * Sección «Roles» (US-MDM-007 y 008; UX-MDM-001 §5.4; UI-MDM-001 §2.2 y §3.3): tabla desde `medium`, tarjetas en
 * `compact`. Estado derivado de la vigencia. Por defecto oculta los históricos —terminados y vencidos— con
 * «Mostrar históricos» (apagado). «Asignar rol» (D-MDM-04) y, por fila, suspender, reactivar y «Terminar» (D-MDM-10).
 */
export function RolesPanel({ code, roles, roleNames, today, assign, availability, onCommand }: Props) {
  const compact = useWindowSizeClass() === 'compact';
  const [showHistorical, setShowHistorical] = useState(false);
  const items = roles.filter((role) => showHistorical || !isHistoricalRole(role, today)).toSorted(compareRoles(today));
  const hasHistorical = roles.some((role) => isHistoricalRole(role, today));
  const details = useRowDetails<PartyRole>();
  // El tipo abre la hoja de detalles del rol (ninguno se edita); al cerrar, el foco vuelve al tipo.
  const onOpen: OpenRole = (role) => details.open(role, rowCodeTarget(CODE_ATTRIBUTE, role.roleId));
  const row = { roleNames, today, availability, onCommand, onOpen };
  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar
        action={assign}
        filter={<Switch label={T.showHistorical} description={T.showHistoricalHelp} active={showHistorical} onChange={setShowHistorical} />}
      />
      {items.length > 0 && (compact ? <RoleCards items={items} {...row} /> : <RolesTable code={code} items={items} {...row} />)}
      {roles.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.none}</p>}
      {roles.length > 0 && items.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.noneVisible}</p>}
      {showHistorical && !hasHistorical && roles.length > 0 && (
        <p role="status" className="text-body-medium text-on-surface-variant">
          {T.noHistorical}
        </p>
      )}
      {details.dialog !== null && <RoleDetails role={details.dialog} roleNames={roleNames} today={today} onClose={details.close} />}
    </div>
  );
}
