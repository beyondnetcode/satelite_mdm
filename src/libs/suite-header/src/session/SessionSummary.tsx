import { Button } from '@suite/ui';
import { useId, type ReactNode } from 'react';
import type { SessionOverview, SystemSessionGroup } from './session-overview.ts';
import { SESSION_TEXTS } from './session-texts.ts';

/** Con más sistemas que estos, cada grupo se pliega (`details`) y solo el del sistema actual queda abierto (§3.2). */
const MAX_OPEN_GROUPS = 5;

interface Props {
  readonly overview: SessionOverview;
  /** Sigla del sistema montado, si lo hay: su grupo queda abierto cuando se pliegan. */
  readonly currentSystem?: string | undefined;
  /** El título «Tu sesión» lo pone ya la hoja de `compact`: dentro de ella no se repite. */
  readonly withTitle: boolean;
  /** Los grupos se pliegan siempre (la hoja de `compact`, §3.4). */
  readonly collapseGroups?: boolean;
  readonly onChangeSite: () => void;
  readonly onChangeProfile: (group: SystemSessionGroup) => void;
}

/**
 * Una fila término–valor; los nombres largos se parten en líneas, nunca se truncan (WCAG 1.4.10). La acción de la fila
 * («Cambiar» de la sede) va DENTRO del `dd`, tras el valor: el `div` que agrupa un par de un `dl` solo admite `dt` y `dd`
 * (HTML, regla `definition-list` de axe). Se ve igual y el lector la sigue leyendo tras el valor.
 */
function Row({ term, children, action }: { readonly term: string; readonly children: ReactNode; readonly action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1">
      <dt>{term}</dt>
      {action === undefined || action === false ? (
        <dd className="min-w-0 break-words">{children}</dd>
      ) : (
        <dd className="flex min-w-0 flex-wrap items-center gap-x-1">
          <span className="min-w-0 break-words">{children}</span>
          {action}
        </dd>
      )}
    </div>
  );
}

function GroupRows({ group }: { readonly group: SystemSessionGroup }) {
  return (
    <dl className="flex flex-col gap-1">
      <Row term={SESSION_TEXTS.profile}>{group.role}</Row>
      <Row term={SESSION_TEXTS.sites}>{group.sites}</Row>
      <Row term={SESSION_TEXTS.businessUnit}>{group.businessUnit}</Row>
    </dl>
  );
}

function ChangeProfile({ group, onChangeProfile }: { readonly group: SystemSessionGroup; readonly onChangeProfile: Props['onChangeProfile'] }) {
  if (group.options.length < 2) return null;
  return (
    <Button className="self-start" onClick={() => onChangeProfile(group)}>
      {SESSION_TEXTS.changeProfile(group.code)}
    </Button>
  );
}

/**
 * Bloque «Tu sesión» del menú de cuenta (UX-SIL-001-A2 §3.2): empresa, organización si la hay, sede de trabajo y, por cada
 * sistema concedido, el rol, las sedes y la unidad del perfil vigente, con «Cambiar perfil de {sigla}» si tiene más de uno.
 * Es una lista de descripción (`dl`) por grupo, con encabezado por sistema (WCAG 1.3.1). Solo pinta: no decide acceso.
 */
export function SessionSummary({ overview, currentSystem, withTitle, collapseGroups = false, onChangeSite, onChangeProfile }: Props) {
  const titleId = useId();
  const single = overview.systems.length === 1;
  const folded = collapseGroups || overview.systems.length > MAX_OPEN_GROUPS;
  return (
    <section aria-labelledby={withTitle ? titleId : undefined} aria-label={withTitle ? undefined : SESSION_TEXTS.title} className="flex flex-col gap-3 px-4 py-2 text-body-small text-on-surface-variant">
      {withTitle && (
        <h2 id={titleId} className="text-title-small text-on-surface">
          {SESSION_TEXTS.title}
        </h2>
      )}
      <dl className="flex flex-col gap-1">
        <Row term={SESSION_TEXTS.company}>{overview.company}</Row>
        {overview.organization !== null && <Row term={SESSION_TEXTS.organization}>{overview.organization}</Row>}
        <Row
          term={SESSION_TEXTS.workSite}
          action={
            overview.canChangeSite && (
              <Button aria-label={SESSION_TEXTS.changeWorkSite} onClick={onChangeSite}>
                {SESSION_TEXTS.change}
              </Button>
            )
          }
        >
          {overview.workSite}
        </Row>
      </dl>
      {overview.systems.map((group) =>
        single ? (
          <div key={group.code} className="flex flex-col gap-1">
            <GroupRows group={group} />
            <ChangeProfile group={group} onChangeProfile={onChangeProfile} />
          </div>
        ) : folded ? (
          <details key={group.code} open={group.code === currentSystem} className="flex flex-col gap-1">
            <summary className="state-layer flex min-h-12 cursor-pointer items-center rounded-xs text-title-small text-on-surface">
              <h3>{group.heading}</h3>
            </summary>
            <div className="flex flex-col gap-1 pb-2">
              <GroupRows group={group} />
              <ChangeProfile group={group} onChangeProfile={onChangeProfile} />
            </div>
          </details>
        ) : (
          <div key={group.code} className="flex flex-col gap-1">
            <h3 className="text-title-small text-on-surface">{group.heading}</h3>
            <GroupRows group={group} />
            <ChangeProfile group={group} onChangeProfile={onChangeProfile} />
          </div>
        ),
      )}
      <p>{overview.validity}</p>
    </section>
  );
}
