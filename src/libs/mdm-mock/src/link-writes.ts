import {
  isTerminalPartyStatus,
  type CreatedResponse,
  type EndValidityRequest,
  type LinkExternalReferenceRequest,
  type ReasonRequest,
  type StartRelationshipRequest,
  type WriteResult,
} from '@mdm/contracts';
import { addDays, overlaps } from './clock.ts';
import { checkReason, found, optionalDate, requireDate, requireOrderedValidity, requireText, type MockContext } from './context.ts';
import { checkExternalReferenceKey } from './external-system-writes.ts';
import { conflict, invalid, preconditionFailed, roleRuleBroken, unprocessable } from './errors.ts';
import { isRoleCurrent } from './views.ts';
import type { ExternalReferenceRecord, PartyRecord, RelationshipRecord } from './store.ts';

/*
 * Relaciones y referencias externas: cada una es su propio agregado, con su versión. Crearlas o terminarlas no
 * sube la versión de ninguna Party (API-MDM-002 §2.1).
 */

/** Tipos jerárquicos: una organización no puede quedar por encima de sí misma (`party_relationship.cycle`). */
const HIERARCHICAL_KINDS: ReadonlySet<string> = new Set(['PARENT_OF', 'GROUP_MEMBER_OF']);

/** ¿Se llega de `start` a `target` siguiendo relaciones vigentes del tipo, de origen a destino? */
function reaches(context: MockContext, kindCode: string, start: string, target: string): boolean {
  const edges = [...context.store.relationships.values()].filter((item) => item.status === 'Active' && item.kindCode === kindCode);
  const seen = new Set<string>();
  const pending = [start];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    if (current === target) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const edge of edges) if (edge.fromPartyId === current) pending.push(edge.toPartyId);
  }
  return false;
}

/**
 * G-790: cada extremo con regla debe tener alguno de los roles del tipo, vigente en `validFrom`. Sin ninguno (en
 * cualquier estado o fecha) es `role_required`; con alguno pero no vigente, `role_not_current`. El origen va antes.
 * Mismo criterio y mismo orden que `PartyRelationship.CheckStart` de mdm-api.
 */
function checkRoles(context: MockContext, request: StartRelationshipRequest, ends: ReadonlyArray<PartyRecord | undefined>): void {
  const validFrom = requireDate('validFrom', request.validFrom, context.clock.today());
  // La regla es la vigente en el almacén: C-24 la cambia (0.21.0).
  const kind = context.store.relationshipKinds.get(request.kindCode);
  const sides = [
    { end: 'from', party: ends[0], required: kind?.fromRoleTypeCodes ?? [] },
    { end: 'to', party: ends[1], required: kind?.toRoleTypeCodes ?? [] },
  ] as const;
  for (const { end, party, required } of sides) {
    if (party === undefined || required.length === 0) continue;
    const admitted = party.roles.filter((role) => required.includes(role.roleTypeCode));
    if (admitted.some((role) => isRoleCurrent(role, validFrom))) continue;
    const roleRule = { end, partyId: party.id, kindCode: request.kindCode, requiredRoleTypeCodes: required };
    roleRuleBroken(admitted.length === 0 ? 'party_relationship.role_required' : 'party_relationship.role_not_current', roleRule);
  }
}

/** R-02: `INV-PTY-12` (sin autorreferencia ni solape del mismo tipo y sentido) e `INV-PTY-11`. */
export function startRelationship(context: MockContext, request: StartRelationshipRequest): CreatedResponse {
  const today = context.clock.today();
  const validFrom = requireDate('validFrom', request.validFrom, today);
  const validTo = optionalDate('validTo', request.validTo);
  requireOrderedValidity(validFrom, validTo);
  if (request.fromPartyId === request.toPartyId) unprocessable('party_relationship.self_reference');
  if (context.store.relationshipKinds.get(request.kindCode)?.isActive !== true) unprocessable('party_relationship.kind_unknown');
  const ends = [context.store.parties.get(request.fromPartyId), context.store.parties.get(request.toPartyId)];
  if (ends.some((party) => party === undefined)) unprocessable('party_relationship.party_not_found');
  if (HIERARCHICAL_KINDS.has(request.kindCode) && reaches(context, request.kindCode, request.toPartyId, request.fromPartyId)) unprocessable('party_relationship.cycle');
  checkRoles(context, request, ends);
  if (ends.some((party) => party !== undefined && isTerminalPartyStatus(party.status))) conflict('party_relationship.party_not_active');
  const clash = [...context.store.relationships.values()].some(
    (existing) =>
      existing.status === 'Active' &&
      existing.kindCode === request.kindCode &&
      existing.fromPartyId === request.fromPartyId &&
      existing.toPartyId === request.toPartyId &&
      overlaps({ from: existing.validFrom, to: existing.validTo }, { from: validFrom, to: validTo }),
  );
  if (clash) conflict('party_relationship.overlap');
  const relationship: RelationshipRecord = {
    id: context.store.newId(),
    fromPartyId: request.fromPartyId,
    toPartyId: request.toPartyId,
    kindCode: request.kindCode,
    validFrom,
    validTo,
    status: 'Active',
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
  context.store.relationships.set(relationship.id, relationship);
  return { id: relationship.id, version: 1 };
}

function touch(record: RelationshipRecord | ExternalReferenceRecord, context: MockContext): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** R-04. `validTo` omitido es hoy; en una que aún no empezó, `validFrom − 1`, que la anula. Una que ya empezó no se anula (0.41.0). */
export function endRelationship(context: MockContext, relationshipId: string, request: EndValidityRequest, ifMatch: number): WriteResult {
  const today = context.clock.today();
  const requested = optionalDate('validTo', request.validTo);
  checkReason(request.reason);
  const relationship = found(context.store.relationships.get(relationshipId));
  const annulment = relationship.validFrom > today ? addDays(relationship.validFrom, -1) : null;
  const validTo = requested ?? annulment ?? today;
  if (validTo !== annulment) requireOrderedValidity(relationship.validFrom, requested);
  if (relationship.version !== ifMatch) preconditionFailed();
  if (relationship.status === 'Ended') conflict('party_relationship.already_ended');
  relationship.status = 'Ended';
  relationship.validTo = validTo;
  return touch(relationship, context);
}

/** Lo que se vincula por X-02; un servicio, por S-23. */
const PARTY_OBJECTS: ReadonlySet<unknown> = new Set(['PARTY', 'ESTABLISHMENT', 'PARTY_ROLE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_ID = '00000000-0000-0000-0000-000000000000';

/** `400` del objeto, después de la clave y con los códigos de `ExternalReference.CheckForm`. El cuerpo llega de fuera: el tipo no lo garantiza. */
function checkTargetShape({ mdmObjectType, mdmObjectId }: { readonly mdmObjectType: unknown; readonly mdmObjectId: unknown }): void {
  if (!PARTY_OBJECTS.has(mdmObjectType)) invalid('mdmObjectType', 'validation.mdm_object_type_invalid');
  if (typeof mdmObjectId !== 'string' || !UUID.test(mdmObjectId) || mdmObjectId === EMPTY_ID) invalid('mdmObjectId', 'validation.id_required');
}

/** El dueño del objeto que se vincula: la Party, o la del establecimiento o el rol (D-074). */
function targetOf(context: MockContext, request: LinkExternalReferenceRequest): { readonly party: PartyRecord; readonly closed: boolean } {
  for (const party of context.store.parties.values()) {
    if (request.mdmObjectType === 'PARTY' && party.id === request.mdmObjectId) return { party, closed: false };
    const establishment = party.establishments.find((item) => item.id === request.mdmObjectId);
    if (request.mdmObjectType === 'ESTABLISHMENT' && establishment !== undefined) return { party, closed: establishment.isClosed };
    const role = party.roles.find((item) => item.roleId === request.mdmObjectId);
    if (request.mdmObjectType === 'PARTY_ROLE' && role !== undefined) return { party, closed: role.status === 'Terminated' };
  }
  return unprocessable('external_reference.target_not_found');
}

/** `INV-PTY-13` e `INV-SRV-11`: una clave externa apunta a un solo objeto, sea de un socio o un servicio, aunque esté desvinculada. */
export function requireFreeKey(
  context: MockContext,
  key: { readonly systemCode: string; readonly systemInstance: string | null; readonly externalObjectType: string; readonly externalKey: string },
): void {
  const taken = [...context.store.externalReferences.values(), ...context.store.serviceReferences.values()].some(
    (other) =>
      other.systemCode === key.systemCode &&
      other.systemInstance === key.systemInstance &&
      other.externalObjectType === key.externalObjectType &&
      other.externalKey === key.externalKey,
  );
  if (taken) conflict('external_reference.key_duplicate');
}

/** X-02: `INV-PTY-13` (la clave externa apunta a un solo objeto, aunque esté desvinculada). */
export function linkExternalReference(context: MockContext, request: LinkExternalReferenceRequest): CreatedResponse {
  const systemCode = requireText('systemCode', request.systemCode, 50, 'system_code');
  const rawInstance = request.systemInstance === null || request.systemInstance.trim() === '' ? null : requireText('systemInstance', request.systemInstance, 50, 'system_instance');
  const externalObjectType = requireText('externalObjectType', request.externalObjectType, 50, 'external_object_type');
  const externalKey = requireText('externalKey', request.externalKey, 100, 'external_key');
  checkTargetShape(request);
  // 0.6.0 (G-564): sistema, instancia y tipo contra el catálogo, antes de buscar el objeto (§3.7, orden de X-02).
  const systemInstance = checkExternalReferenceKey(context, { systemCode, systemInstance: rawInstance }, { code: externalObjectType, target: request.mdmObjectType });
  const target = targetOf(context, request);
  if (isTerminalPartyStatus(target.party.status) || target.closed) conflict('external_reference.target_not_active');
  requireFreeKey(context, { systemCode, systemInstance, externalObjectType, externalKey });
  const reference: ExternalReferenceRecord = {
    id: context.store.newId(),
    systemCode,
    systemInstance,
    externalObjectType,
    externalKey,
    mdmObjectType: request.mdmObjectType,
    mdmObjectId: request.mdmObjectId,
    partyId: target.party.id,
    syncStatus: 'Linked',
    lastSyncedVersion: null,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
  context.store.externalReferences.set(reference.id, reference);
  return { id: reference.id, version: 1 };
}

/** X-04: desvincula (terminal, borrado lógico). */
export function unlinkExternalReference(context: MockContext, externalReferenceId: string, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const reference = found(context.store.externalReferences.get(externalReferenceId));
  if (reference.version !== ifMatch) preconditionFailed();
  if (reference.syncStatus === 'Unlinked') conflict('external_reference.already_unlinked');
  reference.syncStatus = 'Unlinked';
  return touch(reference, context);
}
