import { Button, Icon, IconButton, SelectField, Switch, Tag, joinClasses } from '@suite/ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { DEMO_BRANCHES, DEMO_PEOPLE, DEMO_TENANT, MDM_FUNCTIONS, type DemoPerson } from './access-data.ts';
import {
  grantIn,
  grantScopeName,
  grantsOf,
  opensMdm,
  resolveRole,
  rolesLabelIn,
  scopeName,
  tokenFor,
  type MdmEntry,
  type OpenEntry,
  type TenantUmsGrant,
} from './access-model.ts';
import { DEMO_BRANCHES_PATH } from './demo-records.ts';
import { ALL_BRANCHES_CODE, type PrototypeChoice, type PrototypeSettings } from './prototype-session.ts';
import { TENANT_UMS_URL, type TenantUmsData } from './tenant-ums-feed.ts';
import { ACCESS_TEXTS as T } from './texts.ts';

export interface AccessPanelProps {
  readonly person: DemoPerson;
  readonly entry: MdmEntry;
  /** El filtro de sede vigente (`null`: «Todas las sedes»). */
  readonly branchId: string | null;
  /** Los ajustes vigentes: con la consola de UMS de SSM conectada, «UMS contratado» es el que decidió SSM. */
  readonly settings: PrototypeSettings;
  /** Lo que guarda el UMS del tenant: lo publicado por la consola de UMS de SSM o los datos de partida. */
  readonly ums: TenantUmsData;
  readonly onChoose: (choice: PrototypeChoice) => void;
  readonly onSettings: (patch: Partial<PrototypeSettings>) => void;
  readonly onClose: () => void;
  readonly onSignOut: () => void;
  /** Id del título, para nombrar la región que lo contiene. */
  readonly titleId: string;
  /** Con su propia cabecera (título y cerrar); sin ella dentro de un diálogo que ya la pinta. */
  readonly heading: boolean;
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-outline-variant pt-4">
      <h3 className="text-title-small text-on-surface">{title}</h3>
      {children}
    </section>
  );
}

/** Persona, filtro de sede (opcional: una o «Todas las sedes»), «UMS contratado» y, con UMS, su caída simulada. */
function Choice({ person, entry, branchId, settings, ums, onChoose, onSettings }: Pick<AccessPanelProps, 'person' | 'entry' | 'branchId' | 'settings' | 'ums' | 'onChoose' | 'onSettings'>) {
  const choosePerson = (userId: string) => {
    const next = DEMO_PEOPLE.find((item) => item.userId === userId);
    if (next !== undefined) onChoose({ person: next, branchId });
  };
  const noMdm = entry.kind === 'noLaunch';
  return (
    <Section title={T.who}>
      <SelectField
        label={T.person}
        options={DEMO_PEOPLE.map((item) => ({ id: item.userId, name: item.note === null ? item.fullName : `${item.fullName} · ${item.note}` }))}
        value={person.userId}
        onChange={(event) => choosePerson(event.target.value)}
      />
      <SelectField
        label={T.branch}
        options={[{ id: ALL_BRANCHES_CODE, name: T.allBranches }, ...DEMO_BRANCHES.map((branch) => ({ id: branch.branchId, name: branch.name }))]}
        value={branchId ?? ALL_BRANCHES_CODE}
        disabled={noMdm}
        help={noMdm ? T.noBranches : T.branchHelp}
        onChange={(event) => onChoose({ person, branchId: event.target.value === ALL_BRANCHES_CODE ? null : event.target.value })}
      />
      <Switch
        label={T.ums}
        description={`${settings.umsContracted ? T.umsOn : T.umsOff}${ums.source === 'ssm' ? ` ${T.umsFromSsm}` : ''}`}
        active={settings.umsContracted}
        disabled={ums.source === 'ssm'}
        onChange={(active) => onSettings({ umsContracted: active })}
      />
      {settings.umsContracted && <Switch label={T.umsDown} description={T.umsDownHelp} active={settings.umsDown} onChange={(active) => onSettings({ umsDown: active })} />}
    </Section>
  );
}

/** El token tal como lo recibe MDM: audiencia, tenant y persona. Sin rol, sede ni permisos. */
function TokenView({ person }: Pick<AccessPanelProps, 'person'>) {
  const token = tokenFor(person);
  return (
    <Section title={T.tokenHeading}>
      {token === null ? (
        <p className="text-body-medium text-on-surface-variant">{T.noToken(person.fullName)}</p>
      ) : (
        <figure className="flex flex-col gap-2">
          <figcaption className="sr-only">{T.tokenCaption}</figcaption>
          <pre className="rounded-lg bg-inverse-surface p-4 text-body-small break-all whitespace-pre-wrap text-inverse-on-surface">
            <code>{JSON.stringify(token, null, 2)}</code>
          </pre>
        </figure>
      )}
      <p className="flex items-start gap-2 text-body-small text-on-surface-variant">
        <Icon name="lock" className="mt-1 size-4 shrink-0" />
        {T.tokenNote}
      </p>
    </Section>
  );
}

/** De dónde salen los roles propios y las asignaciones: la consola de UMS de SSM o, si no responde, los datos de partida. */
function Source({ ums }: { readonly ums: TenantUmsData }) {
  return (
    <p className="flex items-start gap-2 text-body-small text-on-surface-variant">
      <Icon name={ums.source === 'ssm' ? 'refresh' : 'warning'} className="mt-1 size-4 shrink-0" />
      {ums.source === 'ssm' && ums.publishedAt !== null ? T.sourceSsm(new Date(ums.publishedAt).toLocaleTimeString('es-PE')) : T.sourceSeed(TENANT_UMS_URL)}
    </p>
  );
}

function kindTag(code: string, roles: TenantUmsData['roles']): string {
  const role = resolveRole(code, roles);
  if (role === null) return T.unknownRole(code);
  if (role.kind === 'tenant') return T.roleTenant;
  return role.isDefault ? T.roleDefault : T.roleBuiltIn;
}

/** Las asignaciones como lista: rol, código, alcance y tipo. */
function GrantList({ grants, suspended, roles }: { readonly grants: readonly TenantUmsGrant[]; readonly suspended: boolean; readonly roles: TenantUmsData['roles'] }) {
  return (
    <ul className="flex flex-col gap-2">
      {grants.map((grant) => (
        <li key={`${grant.role}|${grant.branchId ?? ''}`} className="flex flex-wrap items-center gap-2 text-body-medium">
          <span className="min-w-0 flex-1">
            {resolveRole(grant.role, roles)?.name ?? grant.role} <span className="whitespace-nowrap text-on-surface-variant">({grant.role})</span> · {grantScopeName(grant.branchId)}
          </span>
          <Tag tone={suspended ? 'attention' : resolveRole(grant.role, roles)?.kind === 'tenant' ? 'info' : 'outline'} size="compact">
            {suspended ? T.suspended : kindTag(grant.role, roles)}
          </Tag>
        </li>
      ))}
    </ul>
  );
}

/** La consulta de MDM al UMS del tenant y su respuesta; sin UMS, no hay consulta y se ven las asignaciones conservadas. */
function Query({ person, entry, settings, ums }: Pick<AccessPanelProps, 'person' | 'entry' | 'settings' | 'ums'>) {
  if (entry.kind === 'noLaunch') return null;
  if (!settings.umsContracted) {
    return (
      <>
        <Section title={T.queryHeading}>
          <p className="text-body-medium text-on-surface-variant">{T.queryNone}</p>
        </Section>
        {entry.kind === 'suspended' && (
          <Section title={T.heldHeading}>
            <GrantList grants={entry.held} suspended roles={ums.roles} />
            <p className="text-body-small text-on-surface-variant">{T.heldHelp}</p>
          </Section>
        )}
      </>
    );
  }
  return (
    <Section title={T.queryHeading}>
      <p className="text-body-small text-on-surface-variant">{T.queryCall(person.userId)}</p>
      <Source ums={ums} />
      {entry.kind === 'umsDown' && <p className="text-body-medium text-error">{T.queryDown}</p>}
      {entry.kind === 'open' && <p className="text-body-medium">{T.queryEmpty}</p>}
      {entry.kind === 'roles' && (
        <>
          <GrantList grants={entry.grants} suspended={false} roles={ums.roles} />
          <p className="text-body-small text-on-surface-variant">{T.querySum}</p>
        </>
      )}
    </Section>
  );
}

/** Lo que concede la suma de roles con el filtro de sede: las seis funciones del manifiesto, incluidas o no, y qué abren. */
function Grants({ entry, branchId, roles }: { readonly entry: OpenEntry; readonly branchId: string | null; readonly roles: TenantUmsData['roles'] }) {
  const grants = grantsOf(entry);
  const scope = grantIn(grants, branchId, roles);
  return (
    <Section title={T.grantsHeading(scopeName(branchId))}>
      <p className="text-title-medium">{rolesLabelIn(grants, branchId, roles)}</p>
      {scope.everything ? <p className="text-body-medium">{T.everything}</p> : branchId === null && <p className="text-body-small text-on-surface-variant">{T.allBranchesRule}</p>}
      <ul aria-label={T.functionsCaption} className="flex flex-col divide-y divide-outline-variant rounded-lg border border-outline-variant">
        {MDM_FUNCTIONS.map((item) => {
          const on = scope.everything || scope.functions.has(item.code);
          return (
            <li key={item.code} className="flex items-start gap-3 px-3 py-2">
              <Icon name={on ? 'check_circle' : 'cancel'} className={joinClasses('mt-1 size-5 shrink-0', on ? 'text-success' : 'text-on-surface-variant')} />
              <div className="min-w-0 flex-1">
                <p className={joinClasses('text-body-medium', !on && 'text-on-surface-variant')}>
                  {item.label} <span className="text-on-surface-variant">· {item.code}</span>
                </p>
                <p className="text-body-small text-on-surface-variant">
                  <span className="sr-only">{on ? T.granted : T.notGranted}. </span>
                  {T.appliesTo[item.code]}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Los roles que valen en cada sede (los de esa sede más los de todo el tenant); la del filtro, marcada. */
function PerBranch({ entry, branchId, roles }: { readonly entry: OpenEntry; readonly branchId: string | null; readonly roles: TenantUmsData['roles'] }) {
  const grants = grantsOf(entry);
  return (
    <Section title={T.perBranchHeading}>
      <table className="w-full text-left text-body-medium">
        <thead className="text-label-medium text-on-surface-variant">
          <tr>
            <th scope="col" className="py-1 text-label-medium">
              {T.branchColumn}
            </th>
            <th scope="col" className="py-1 text-label-medium">
              {T.rolesColumn}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {DEMO_BRANCHES.map((branch) => (
            <tr key={branch.branchId}>
              <th scope="row" className="py-2 pr-2 font-normal">
                <span className="flex flex-wrap items-center gap-2">
                  {branch.name}
                  {branch.branchId === branchId && (
                    <Tag tone="ready" size="compact">
                      {T.filterTag}
                    </Tag>
                  )}
                </span>
              </th>
              <td className="py-2">{rolesLabelIn(grants, branch.branchId, roles)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/**
 * PANEL «Mi acceso en MDM (simulado)» del prototipo de niveles de acceso (AA-SSM-004 v1.0.0). Solo existe en modo simulado: se
 * elige la persona, el filtro de sede y si el tenant contrató `UMS`, y se ve el token, la consulta al UMS del tenant y lo que MDM
 * concede con la suma de sus roles.
 */
export function AccessPanel(props: AccessPanelProps) {
  const { person, entry, branchId, settings, ums, onClose, onSignOut, titleId, heading } = props;
  return (
    <div className={heading ? 'flex flex-col gap-4 p-4' : 'flex flex-col gap-4'}>
      {heading ? (
        <header className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-title-large">
              {T.panelTitle}
            </h2>
            <p className="text-body-medium text-on-surface-variant">{T.panelSubtitle(DEMO_TENANT.displayName)}</p>
          </div>
          <IconButton aria-label={T.close} onClick={onClose}>
            <Icon name="close" />
          </IconButton>
        </header>
      ) : (
        <p className="text-body-medium text-on-surface-variant">{T.panelSubtitle(DEMO_TENANT.displayName)}</p>
      )}
      <Choice {...props} />
      <TokenView person={person} />
      <Query person={person} entry={entry} settings={settings} ums={ums} />
      {opensMdm(entry) && <Grants entry={entry} branchId={branchId} roles={ums.roles} />}
      {entry.kind === 'roles' && <PerBranch entry={entry} branchId={branchId} roles={ums.roles} />}
      <footer className="flex flex-wrap items-center gap-2 border-t border-outline-variant pt-4">
        {opensMdm(entry) && (
          <Link to={DEMO_BRANCHES_PATH} className="text-label-large text-primary underline-offset-4 hover:underline">
            {T.goToBranches}
          </Link>
        )}
        <Button variant="text" className="ml-auto" onClick={onSignOut}>
          {T.signOut}
        </Button>
      </footer>
    </div>
  );
}
