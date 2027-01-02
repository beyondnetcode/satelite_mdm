import {
  ROLE_RULE_MAX_CODES,
  type RelationshipEnd,
  type RelationshipKind,
  type RelationshipKindImpact,
  type RelationshipKindImpactItem,
  type RelationshipKindImpactQuery,
  type RelationshipKindRoleRulesInput,
  type WriteResult,
} from '@mdm/contracts';
import { found, type MockContext } from './context.ts';
import { badRequest, conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';
import type { PartyRecord, RelationshipKindRecord, RelationshipRecord } from './store.ts';
import { isRelationshipLive, isRoleCurrent } from './views.ts';

/*
 * Regla de roles de los tipos de relación (API-MDM-002 0.21.0 §3.9.1, D-971), con el mismo criterio que mdm-api
 * (`RelationshipKind.ReplaceRoleRules` y `RelationshipKindImpactReadStore`). C-24 sustituye los roles admitidos de cada
 * extremo; orden §2.2: `400` → `404` → `412` → `422` (código desconocido, extremo que exige regla) → `409` (tipo de rol
 * desactivado que se añade, relaciones vigentes o por empezar que dependen de un rol que se quita). C-25 lista esos extremos por
 * cursor con clave `(código de la organización, relación, extremo)`.
 */

const CODE_MAX = 50;
const MAX_LIMIT = 200;
const CURSOR_VERSION = 1;

type Key = readonly [string, string, string];

/** Lo que sale y lo que queda en un extremo. */
interface EndChange {
  readonly end: RelationshipEnd;
  readonly removed: readonly string[];
  readonly kept: readonly string[];
}

interface Row {
  readonly key: Key;
  readonly item: RelationshipKindImpactItem;
}

export function toRelationshipKind(record: RelationshipKindRecord): RelationshipKind {
  return { ...record, fromRoleTypeCodes: [...record.fromRoleTypeCodes], toRoleTypeCodes: [...record.toRoleTypeCodes] };
}

/** C-04: los activos, en el orden de la carga inicial. */
export function listRelationshipKinds(context: MockContext): readonly RelationshipKind[] {
  return [...context.store.relationshipKinds.values()].filter((kind) => kind.isActive).map(toRelationshipKind);
}

/** Forma de una lista de un extremo (`400`): obligatoria, sin vacíos, sin repetidos y acotada. */
function checkList(field: string, codes: readonly string[] | null | undefined): readonly string[] {
  if (codes === null || codes === undefined) invalid(field, 'validation.role_type_codes_required');
  if (codes.length > ROLE_RULE_MAX_CODES) invalid(field, 'validation.role_type_codes_too_many');
  const trimmed = codes.map((code) => (typeof code === 'string' ? code.trim() : ''));
  if (trimmed.some((code) => code === '')) invalid(field, 'validation.role_type_code_required');
  if (trimmed.some((code) => code.length > CODE_MAX)) invalid(field, 'validation.role_type_code_too_long');
  if (new Set(trimmed).size !== trimmed.length) invalid(field, 'validation.role_type_codes_duplicate');
  return trimmed.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function changeOf(end: RelationshipEnd, current: readonly string[], proposed: readonly string[] | null): EndChange {
  const kept = proposed ?? current;
  return { end, removed: current.filter((code) => !kept.includes(code)), kept };
}

function holdsAny(party: PartyRecord | undefined, codes: readonly string[], day: string): readonly string[] {
  if (party === undefined) return [];
  return [...new Set(party.roles.filter((role) => codes.includes(role.roleTypeCode) && isRoleCurrent(role, day)).map((role) => role.roleTypeCode))].toSorted();
}

/** El extremo de una relación, si depende de un rol que sale: lo tiene y no tiene ninguno de los que quedan, hoy o el día en que empieza. */
function affectedEnd(context: MockContext, relationship: RelationshipRecord, change: EndChange): Row | null {
  if (change.removed.length === 0 || change.kept.length === 0) return null;
  const today = context.clock.today();
  const day = relationship.validFrom > today ? relationship.validFrom : today;
  const partyId = change.end === 'from' ? relationship.fromPartyId : relationship.toPartyId;
  const party = context.store.parties.get(partyId);
  const held = holdsAny(party, change.removed, day);
  if (party === undefined || held.length === 0 || holdsAny(party, change.kept, day).length > 0) return null;
  return {
    key: [party.code, relationship.id, change.end],
    item: { relationshipId: relationship.id, end: change.end, partyId, code: party.code, legalName: party.legalName, validFrom: relationship.validFrom, roleTypeCodes: held },
  };
}

/** Extremos de relaciones vigentes hoy o por empezar que dependen de un rol que sale. */
function affectedRows(context: MockContext, code: string, changes: readonly EndChange[]): readonly Row[] {
  const today = context.clock.today();
  return [...context.store.relationships.values()]
    .filter((relationship) => relationship.kindCode === code && isRelationshipLive(relationship, today))
    .flatMap((relationship) => changes.map((change) => affectedEnd(context, relationship, change)).filter((row): row is Row => row !== null))
    .toSorted((a, b) => compare(a.key, b.key));
}

function compare(a: Key, b: Key): number {
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return (a[index] ?? '') < (b[index] ?? '') ? -1 : 1;
  }
  return 0;
}

function liveRelationships(context: MockContext, code: string): number {
  const today = context.clock.today();
  return [...context.store.relationships.values()].filter((relationship) => relationship.kindCode === code && isRelationshipLive(relationship, today)).length;
}

/** C-24: sustituye los roles admitidos de los dos extremos. Se admite también sobre un tipo desactivado. */
export function changeRelationshipKindRoleRules(context: MockContext, code: string, request: RelationshipKindRoleRulesInput, ifMatch: number): WriteResult {
  const from = checkList('fromRoleTypeCodes', request.fromRoleTypeCodes);
  const to = checkList('toRoleTypeCodes', request.toRoleTypeCodes);
  const kind = found(context.store.relationshipKinds.get(code));
  if (kind.version !== ifMatch) preconditionFailed();
  if ([...from, ...to].some((roleCode) => !context.store.roleTypes.has(roleCode))) unprocessable('relationship_kind.role_type_unknown');
  if ((kind.fromRoleRequired && from.length === 0) || (kind.toRoleRequired && to.length === 0)) unprocessable('relationship_kind.end_rule_required');
  const added = [...from.filter((c) => !kind.fromRoleTypeCodes.includes(c)), ...to.filter((c) => !kind.toRoleTypeCodes.includes(c))];
  if (added.some((roleCode) => context.store.roleTypes.get(roleCode)?.isActive !== true)) conflict('relationship_kind.role_type_inactive');
  const changes = [changeOf('from', kind.fromRoleTypeCodes, from), changeOf('to', kind.toRoleTypeCodes, to)];
  if (affectedRows(context, code, changes).length > 0) conflict('relationship_kind.role_in_use');
  kind.fromRoleTypeCodes = from;
  kind.toRoleTypeCodes = to;
  kind.version += 1;
  kind.updatedAt = context.clock.now();
  kind.updatedBy = context.actor;
  return { version: kind.version };
}

function encodeCursor(key: Key, fingerprint: string): string {
  return btoa(JSON.stringify([CURSOR_VERSION, fingerprint, ...key]));
}

function decodeCursor(cursor: string, fingerprint: string): Key {
  let parts: unknown = null;
  try {
    parts = JSON.parse(atob(cursor));
  } catch {
    // Ilegible: como un cursor de otra versión o de otra propuesta.
  }
  if (Array.isArray(parts) && parts.length === 5 && parts[0] === CURSOR_VERSION && parts[1] === fingerprint && parts.slice(2).every((part) => typeof part === 'string')) {
    return [parts[2] as string, parts[3] as string, parts[4] as string];
  }
  return badRequest('validation.cursor_invalid');
}

/** C-25: solo lectura; `null` en un extremo es su regla actual. */
export function getRelationshipKindImpact(context: MockContext, code: string, query: RelationshipKindImpactQuery): RelationshipKindImpact {
  // El orden de `mdm-api`: la forma de las listas y del cursor (400), el tipo (404) y el límite (422).
  const from = query.fromRoleTypeCodes === null ? null : checkList('fromRoleTypeCodes', query.fromRoleTypeCodes);
  const to = query.toRoleTypeCodes === null ? null : checkList('toRoleTypeCodes', query.toRoleTypeCodes);
  const fingerprint = JSON.stringify([code, from, to]);
  const after = query.cursor === null ? null : decodeCursor(query.cursor, fingerprint);
  const kind = found(context.store.relationshipKinds.get(code));
  if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > MAX_LIMIT) unprocessable('validation.limit_out_of_range');
  const rows = affectedRows(context, code, [changeOf('from', kind.fromRoleTypeCodes, from), changeOf('to', kind.toRoleTypeCodes, to)]);
  const rest = after === null ? rows : rows.filter((row) => compare(row.key, after) > 0);
  const page = rest.slice(0, query.limit);
  const last = page.at(-1);
  const hasMore = rest.length > page.length;
  return {
    kindCode: kind.code,
    relationshipCount: liveRelationships(context, code),
    affectedCount: rows.length,
    affectedRelationshipCount: new Set(rows.map((row) => row.item.relationshipId)).size,
    // El simulador tiene un solo tenant.
    otherTenantsRelationshipCount: 0,
    items: page.map((row) => row.item),
    nextCursor: hasMore && last !== undefined ? encodeCursor(last.key, fingerprint) : null,
    hasMore,
  };
}
