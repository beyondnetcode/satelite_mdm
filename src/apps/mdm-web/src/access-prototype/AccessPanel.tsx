import { Button, Icon, IconButton, SelectField, Switch, Tag, joinClasses } from '@suite/ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { DEMO_PEOPLE, DEMO_TENANT, MDM_FUNCTIONS, type DemoPerson } from './access-data.ts';
import { assignmentsOf, functionsOf, issuedRole, mdmBranchesOf, resolveRole, suspendedEverywhere, type ResolvedRole, type SimulatedToken } from './access-model.ts';
import { DEMO_BRANCHES_PATH } from './demo-records.ts';
import type { PrototypeChoice } from './prototype-session.ts';
import { ACCESS_TEXTS as T } from './texts.ts';

export interface AccessPanelProps {
  readonly person: DemoPerson;
  readonly token: SimulatedToken | null;
  readonly umsContracted: boolean;
  readonly onChoose: (choice: PrototypeChoice) => void;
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

/** Persona, sede (solo las de MDM en su nivel base) y el interruptor «UMS contratado». */
function Choice({ person, token, umsContracted, onChoose }: Pick<AccessPanelProps, 'person' | 'token' | 'umsContracted' | 'onChoose'>) {
  const branches = mdmBranchesOf(person.userId);
  const choosePerson = (userId: string) => {
    const next = DEMO_PEOPLE.find((item) => item.userId === userId);
    if (next !== undefined) onChoose({ person: next, branchId: null, umsContracted });
  };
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
        options={branches.map((branch) => ({ id: branch.branchId, name: branch.name }))}
        value={token?.branch_id ?? ''}
        disabled={branches.length === 0}
        help={branches.length === 0 ? T.noBranches : T.branchHelp}
        onChange={(event) => onChoose({ person, branchId: event.target.value === '' ? null : event.target.value, umsContracted })}
      />
      <Switch
        label={T.ums}
        description={umsContracted ? T.umsOn : T.umsOff}
        active={umsContracted}
        onChange={(active) => onChoose({ person, branchId: token?.branch_id ?? null, umsContracted: active })}
      />
    </Section>
  );
}

/** El token tal como lo recibe MDM: audiencia, tenant, persona, rol y sede. Sin permisos. */
function TokenView({ person, token, umsContracted }: Pick<AccessPanelProps, 'person' | 'token' | 'umsContracted'>) {
  return (
    <Section title={T.tokenHeading}>
      {token === null ? (
        <p className="text-body-medium text-on-surface-variant">{T.noToken(person.fullName, suspendedEverywhere(person.userId, umsContracted))}</p>
      ) : (
        <figure className="flex flex-col gap-2">
          <figcaption className="sr-only">{T.tokenCaption}</figcaption>
          <pre className="rounded-lg bg-inverse-surface p-4 text-body-small break-all whitespace-pre-wrap text-inverse-on-surface">
            <code>{JSON.stringify(token, null, 2)}</code>
          </pre>
        </figure>
      )}
      <p className="flex items-start gap-2 text-body-small text-on-surface-variant">
        <Icon name="lock" className="mt-0.5 size-4 shrink-0" />
        {T.tokenNote}
      </p>
    </Section>
  );
}

function roleKindOf(role: ResolvedRole): { readonly tag: string; readonly help: string } {
  if (role.kind === 'tenant') return { tag: T.tenantTag, help: T.roleTenant };
  return role.isDefault ? { tag: T.defaultTag, help: T.roleDefault } : { tag: T.builtInTag, help: T.roleBuiltIn };
}

function RoleHeading({ code }: { readonly code: string }) {
  const role = resolveRole(code);
  if (role === null) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-title-medium">{T.unknownRole(code)}</p>
        <p className="text-body-small text-on-surface-variant">{T.unknownRoleHelp}</p>
      </div>
    );
  }
  const kind = roleKindOf(role);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-title-medium">
          {role.name} <span className="text-on-surface-variant">({role.code})</span>
        </p>
        <Tag tone={role.kind === 'tenant' ? 'info' : 'outline'} size="compact">
          {kind.tag}
        </Tag>
      </div>
      <p className="text-body-small text-on-surface-variant">{kind.help}</p>
    </div>
  );
}

/** El rol del token resuelto por MDM y las seis funciones de su manifiesto: incluidas o no, y qué abren en MDM. */
function Grants({ token }: { readonly token: SimulatedToken }) {
  const granted = functionsOf(token.role);
  return (
    <Section title={T.grantsHeading}>
      <RoleHeading code={token.role} />
      {resolveRole(token.role)?.isDefault === true && <p className="text-body-medium">{T.everything}</p>}
      <ul aria-label={T.functionsCaption} className="flex flex-col divide-y divide-outline-variant rounded-lg border border-outline-variant">
        {MDM_FUNCTIONS.map((item) => {
          const on = granted.has(item.code);
          return (
            <li key={item.code} className="flex items-start gap-3 px-3 py-2">
              <Icon name={on ? 'check_circle' : 'cancel'} className={joinClasses('mt-0.5 size-5 shrink-0', on ? 'text-success' : 'text-on-surface-variant')} />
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

/** El rol que llevaría el token en cada sede de MDM de la persona; la del token, marcada. */
function PerBranch({ person, token, umsContracted }: Pick<AccessPanelProps, 'person' | 'token' | 'umsContracted'>) {
  const branches = mdmBranchesOf(person.userId);
  if (branches.length === 0) return null;
  return (
    <Section title={T.perBranchHeading}>
      <table className="w-full text-left text-body-medium">
        <thead className="text-label-medium text-on-surface-variant">
          <tr>
            <th scope="col" className="py-1 font-medium">
              {T.branchColumn}
            </th>
            <th scope="col" className="py-1 font-medium">
              {T.roleColumn}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {branches.map((branch) => {
            const code = issuedRole(person.userId, branch.branchId, umsContracted);
            const current = branch.branchId === token?.branch_id;
            return (
              <tr key={branch.branchId}>
                <th scope="row" className="py-2 pr-2 font-normal">
                  <span className="flex flex-wrap items-center gap-2">
                    {branch.name}
                    {current && (
                      <Tag tone="ready" size="compact">
                        {T.tokenBranchTag}
                      </Tag>
                    )}
                  </span>
                </th>
                <td className="py-2">
                  {code === null ? (
                    <span className="text-on-surface-variant">{T.noTokenHere}</span>
                  ) : (
                    <>
                      {resolveRole(code)?.name ?? code} <span className="whitespace-nowrap text-on-surface-variant">({code})</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

/** Las asignaciones del nivel granular: vigentes con UMS; sin UMS, suspendidas (no borradas), salvo las del rol predeterminado. */
function Assignments({ person, umsContracted }: Pick<AccessPanelProps, 'person' | 'umsContracted'>) {
  const assignments = assignmentsOf(person.userId, umsContracted);
  return (
    <Section title={T.assignmentsHeading}>
      {assignments.length === 0 ? (
        <p className="text-body-medium text-on-surface-variant">{T.noAssignments}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {assignments.map((assignment) => (
            <li key={`${assignment.branch}|${assignment.role}`} className="flex flex-wrap items-center gap-2 text-body-medium">
              <span className="min-w-0 flex-1">
                {assignment.branch} · {resolveRole(assignment.role)?.name ?? assignment.role}{' '}
                <span className="whitespace-nowrap text-on-surface-variant">({assignment.role})</span>
              </span>
              <Tag tone={assignment.suspended ? 'attention' : 'success'} size="compact">
                {assignment.suspended ? T.suspended : T.active}
              </Tag>
            </li>
          ))}
        </ul>
      )}
      {assignments.some((assignment) => assignment.suspended) && <p className="text-body-small text-on-surface-variant">{T.suspendedHelp}</p>}
    </Section>
  );
}

/**
 * PANEL «Mi acceso en MDM (simulado)» del prototipo de niveles de acceso (PADR-SSM-005, borrador). Solo existe en modo simulado:
 * se elige la persona, la sede y si el tenant contrató `UMS`, y se ve el token que recibe MDM y lo que MDM concede a su rol.
 */
export function AccessPanel(props: AccessPanelProps) {
  const { person, token, umsContracted, onClose, onSignOut, titleId, heading } = props;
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
      <TokenView person={person} token={token} umsContracted={umsContracted} />
      {token !== null && <Grants token={token} />}
      <PerBranch person={person} token={token} umsContracted={umsContracted} />
      <Assignments person={person} umsContracted={umsContracted} />
      <footer className="flex flex-wrap items-center gap-2 border-t border-outline-variant pt-4">
        {token !== null && (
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
