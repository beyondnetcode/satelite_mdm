import { problemFrom, type Party } from '@mdm/contracts';
import { roleCheckDay, roleStandingOn, type RelationshipDraft } from '../../../../domain/relationship-form.ts';
import type { RelationshipRolesContext } from '../../../common/problem-text.ts';
import type { PickedParty } from './PartyPicker.tsx';

/** Lo cargado en el formulario que hace falta para nombrar a quién y qué rol se refiere un 422 de roles. */
export interface RoleErrorScene {
  readonly party: Pick<Party, 'legalName' | 'roles'>;
  readonly picked: PickedParty | null;
  readonly draft: Pick<RelationshipDraft, 'side' | 'validFrom'>;
  /** Código de rol → nombre (C-02). Un código sin nombre cargado se muestra tal cual. */
  readonly roleNames: Readonly<Record<string, string>>;
  readonly today: string;
}

export interface RoleErrorView {
  /** `true`: el que falla es el extremo de «Otra organización»; `false`: el de la ficha (aviso del formulario). */
  readonly onOtherParty: boolean;
  /** `undefined` si el Problem Details no trae el extremo o no hay de dónde sacar el nombre: texto genérico. */
  readonly context: RelationshipRolesContext | undefined;
}

const ROLE_RULE_CODES: readonly string[] = ['party_relationship.role_required', 'party_relationship.role_not_current'];

/** El rol que la organización de la ficha tiene pero no vale en la fecha de inicio, con el porqué; `undefined` si no aplica. */
function heldRole(code: string, scene: RoleErrorScene, requiredCodes: readonly string[]): RelationshipRolesContext['held'] {
  if (code !== 'party_relationship.role_not_current') return undefined;
  const standing = roleStandingOn(scene.party.roles, requiredCodes, roleCheckDay(scene.draft, scene.today));
  return standing.kind === 'not_current' ? { name: scene.roleNames[standing.role.roleTypeCode] ?? standing.role.roleTypeCode, lapse: standing.lapse } : undefined;
}

/**
 * `party_relationship.role_required` y `role_not_current` (0.8.0, G-790) → dónde se muestran y con qué nombres. El
 * nombre de la organización y el de los roles salen de lo cargado (la ficha, el buscador y el catálogo), nunca de los
 * códigos del servidor. `null` si el error es de otra clase.
 */
export function roleErrorView(error: unknown, scene: RoleErrorScene): RoleErrorView | null {
  const problem = problemFrom(error);
  if (problem === null || !ROLE_RULE_CODES.includes(problem.code)) return null;
  const rule = problem.roleRule;
  if (rule === undefined) return { onOtherParty: false, context: undefined };
  const onOtherParty = rule.end !== scene.draft.side;
  const partyName = onOtherParty ? scene.picked?.name : scene.party.legalName;
  if (partyName === undefined) return { onOtherParty, context: undefined };
  // El rol que tiene pero no vale solo se conoce para la organización de la ficha (sus roles están cargados).
  const held = onOtherParty ? undefined : heldRole(problem.code, scene, rule.requiredRoleTypeCodes);
  const roleNames = rule.requiredRoleTypeCodes.map((code) => scene.roleNames[code] ?? code);
  return { onOtherParty, context: { partyName, roleNames, ...(held === undefined ? {} : { held }) } };
}
