import type { RelationshipEnd, RelationshipKind, RelationshipKindRoleRulesInput } from '@mdm/contracts';

/**
 * Borrador de la regla de roles de un tipo de relación (P-MDM-07, API-MDM-002 0.21.0 §3.9.1, D-971): los roles admitidos
 * en cada extremo. Vacío = cualquier organización. La interfaz solo anticipa lo que el servidor decide igualmente (C-24).
 */
export interface RoleRuleDraft {
  readonly from: readonly string[];
  readonly to: readonly string[];
}

/** Lo que quita el borrador de cada extremo respecto de la regla guardada. */
export interface RoleRuleRemoval {
  readonly from: readonly string[];
  readonly to: readonly string[];
}

/** Por qué un extremo no se puede guardar así: exige al menos un rol (`relationship_kind.end_rule_required`). */
export type RoleRuleIssues = Partial<Record<RelationshipEnd, 'required'>>;

const ordinal = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function canonical(codes: readonly string[]): readonly string[] {
  return [...new Set(codes)].toSorted(ordinal);
}

export function draftFromKind(kind: RelationshipKind): RoleRuleDraft {
  return { from: canonical(kind.fromRoleTypeCodes), to: canonical(kind.toRoleTypeCodes) };
}

/** Marca o desmarca un rol en un extremo, sin repetidos y en orden. */
export function toggleRole(draft: RoleRuleDraft, end: RelationshipEnd, code: string, checked: boolean): RoleRuleDraft {
  const current = draft[end];
  const next = checked ? canonical([...current, code]) : current.filter((item) => item !== code);
  return { ...draft, [end]: next };
}

function same(a: readonly string[], b: readonly string[]): boolean {
  const left = canonical(a);
  const right = canonical(b);
  return left.length === right.length && left.every((code, index) => code === right[index]);
}

export function isRoleRuleDraftDirty(kind: RelationshipKind, draft: RoleRuleDraft): boolean {
  return !same(kind.fromRoleTypeCodes, draft.from) || !same(kind.toRoleTypeCodes, draft.to);
}

/** Un extremo que exige regla no puede quedar vacío (como el origen de «Agente de»). */
export function validateRoleRuleDraft(kind: RelationshipKind, draft: RoleRuleDraft): RoleRuleIssues {
  return {
    ...(kind.fromRoleRequired && draft.from.length === 0 ? { from: 'required' as const } : {}),
    ...(kind.toRoleRequired && draft.to.length === 0 ? { to: 'required' as const } : {}),
  };
}

/**
 * Roles que el borrador quita de cada extremo. Solo cuentan los de un extremo que sigue teniendo regla: un extremo que
 * queda vacío admite cualquier organización y nadie depende de él.
 */
export function removedRoles(kind: RelationshipKind, draft: RoleRuleDraft): RoleRuleRemoval {
  const removed = (stored: readonly string[], kept: readonly string[]) => (kept.length === 0 ? [] : stored.filter((code) => !kept.includes(code)));
  return { from: removed(kind.fromRoleTypeCodes, draft.from), to: removed(kind.toRoleTypeCodes, draft.to) };
}

/** ¿Hace falta contrastar el borrador con las relaciones vigentes (C-25) antes de guardar? */
export function needsImpactCheck(kind: RelationshipKind, draft: RoleRuleDraft): boolean {
  const removal = removedRoles(kind, draft);
  return removal.from.length > 0 || removal.to.length > 0;
}

export function toRoleRulesInput(draft: RoleRuleDraft): RelationshipKindRoleRulesInput {
  return { fromRoleTypeCodes: canonical(draft.from), toRoleTypeCodes: canonical(draft.to) };
}
