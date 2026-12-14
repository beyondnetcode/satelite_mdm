import type { PartyType, RoleTypeImpact, RoleTypeImpactItem, RoleTypeImpactQuery, RoleTypeImpactReason } from '@mdm/contracts';
import { found, type MockContext } from './context.ts';
import { badRequest, unprocessable } from './errors.ts';
import { isRoleCurrent } from './views.ts';
import { isWithin } from './clock.ts';
import type { PartyRecord } from './store.ts';

/*
 * C-18 (API-MDM-002 0.13.0, G-604): organizaciones que dejarían de cumplir las reglas propuestas de un tipo de rol.
 * Cuenta las Parties vivas (`Active` o `Suspended`) con un rol vigente del tipo hoy; una está afectada si el tipo de
 * Party deja de admitirse o si pasa a exigirse identificador fiscal y no tiene uno vigente (`INV-PTY-06`). Por cursor
 * con clave `(code, id)`, como mdm-api. No escribe ni bloquea.
 */

const MAX_LIMIT = 200;
const CURSOR_VERSION = 1;

type Key = readonly [string, string];

interface Rules {
  readonly allowed: readonly PartyType[];
  readonly requiresFiscal: boolean;
}

interface Row {
  readonly party: PartyRecord;
  readonly key: Key;
  readonly reasons: readonly RoleTypeImpactReason[];
}

function encodeCursor(key: Key, fingerprint: string): string {
  return btoa(JSON.stringify([CURSOR_VERSION, fingerprint, key[0], key[1]]));
}

/** La clave de un cursor de esta versión y de estas reglas, o `null`. */
function keyOf(parts: unknown, fingerprint: string): Key | null {
  if (!Array.isArray(parts) || parts.length !== 4) return null;
  const [version, rulesPrint, code, id] = parts as unknown[];
  return version === CURSOR_VERSION && rulesPrint === fingerprint && typeof code === 'string' && typeof id === 'string' ? [code, id] : null;
}

function parsedCursor(cursor: string): unknown {
  try {
    return JSON.parse(atob(cursor));
  } catch {
    // Ilegible: se trata como un cursor de otra versión o de otras reglas.
    return null;
  }
}

function decodeCursor(cursor: string, fingerprint: string): Key {
  return keyOf(parsedCursor(cursor), fingerprint) ?? badRequest('validation.cursor_invalid');
}

function hasCurrentFiscal(context: MockContext, party: PartyRecord, today: string): boolean {
  return party.identifiers.some((identifier) => context.store.identifierSchemes.get(identifier.schemeCode)?.isFiscal === true && isWithin(identifier.validFrom, identifier.validTo, today));
}

function reasonsOf(context: MockContext, party: PartyRecord, rules: Rules, today: string): readonly RoleTypeImpactReason[] {
  const reasons: RoleTypeImpactReason[] = [];
  if (!rules.allowed.includes(party.type)) reasons.push('party_type_not_allowed');
  if (rules.requiresFiscal && !hasCurrentFiscal(context, party, today)) reasons.push('fiscal_identifier_missing');
  return reasons;
}

function compare(a: Key, b: Key): number {
  if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
  if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
  return 0;
}

/** Parties vivas con un rol vigente del tipo, hoy. */
function holdersOf(context: MockContext, code: string, today: string): readonly PartyRecord[] {
  return [...context.store.parties.values()].filter(
    (party) => (party.status === 'Active' || party.status === 'Suspended') && party.roles.some((role) => role.roleTypeCode === code && isRoleCurrent(role, today)),
  );
}

function checkLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) unprocessable('validation.limit_out_of_range');
}

function pageOf(affected: readonly Row[], query: RoleTypeImpactQuery, fingerprint: string): Pick<RoleTypeImpact, 'items' | 'nextCursor' | 'hasMore'> {
  const after = query.cursor === null ? null : decodeCursor(query.cursor, fingerprint);
  const rest = after === null ? affected : affected.filter((row) => compare(row.key, after) > 0);
  const page = rest.slice(0, query.limit);
  const last = page.at(-1);
  const hasMore = rest.length > page.length;
  const items: RoleTypeImpactItem[] = page.map((row) => ({ partyId: row.party.id, code: row.party.code, legalName: row.party.legalName, reasons: row.reasons }));
  return { items, nextCursor: hasMore && last !== undefined ? encodeCursor(last.key, fingerprint) : null, hasMore };
}

export function getRoleTypeImpact(context: MockContext, code: string, query: RoleTypeImpactQuery): RoleTypeImpact {
  const type = found(context.store.roleTypes.get(code));
  checkLimit(query.limit);
  const rules: Rules = { allowed: query.allowedPartyTypes ?? type.allowedPartyTypes, requiresFiscal: query.requiresFiscalIdentifier ?? type.requiresFiscalIdentifier };
  const fingerprint = JSON.stringify([code, [...(query.allowedPartyTypes ?? [])].toSorted(), query.requiresFiscalIdentifier]);
  const today = context.clock.today();
  const holders = holdersOf(context, code, today);
  const affected: Row[] = holders
    .map((party) => ({ party, key: [party.code, party.id] as const, reasons: reasonsOf(context, party, rules, today) }))
    .filter((row) => row.reasons.length > 0)
    .toSorted((a, b) => compare(a.key, b.key));
  return { roleTypeCode: type.code, partyCount: holders.length, affectedCount: affected.length, ...pageOf(affected, query, fingerprint) };
}
