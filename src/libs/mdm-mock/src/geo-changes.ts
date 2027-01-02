import {
  ADDABLE_NAME_KINDS,
  POSTAL_CODE_SEARCH_MIN,
  POSTAL_ZONE_MAX_PLACES,
  SUCCESSION_MAX_PARTICIPANTS,
  SUCCESSION_MAX_RANGE_DAYS,
  normalizePlaceName,
  type AddPlaceNameRequest,
  type AddressReviewStatus,
  type AffectedAddress,
  type AffectedAddressPage,
  type AffectedAddressQuery,
  type CodeRef,
  type CreatedResponse,
  type EndValidityRequest,
  type ParticipantInput,
  type PlaceRef,
  type PostalZone,
  type PostalZonePage,
  type PostalZoneQuery,
  type ProposeSuccessionRequest,
  type ReasonRequest,
  type RegisterPostalZoneRequest,
  type RequiredReasonRequest,
  type ResolveAffectedAddressRequest,
  type Succession,
  type SuccessionApproval,
  type SuccessionPage,
  type SuccessionParticipant,
  type SuccessionQuery,
  type SuccessionStatus,
  type SuccessionSummary,
  type SuccessionType,
  type WriteResult,
} from '@mdm/contracts';
import { addDays, isWithin } from './clock.ts';
import { checkReason, found, optionalText, requireDate, requireText, type MockContext } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, filterRequired, invalid, notFound, preconditionFailed, unprocessable } from './errors.ts';
import type { GeoAuditRecord, GeoPlaceRecord } from './geo-store.ts';
import { findGeoPlace, toPlaceRef } from './geo-views.ts';
import { checkPlaceVersion, requireSource } from './geo-writes.ts';
import type { MdmMockStore } from './store.ts';

/*
 * Sucesiones, nombres y zonas postales (API-MDM-003 0.20.0, D-079), con las reglas del dominio .NET (`SuccessionRules`, `PlaceNames`,
 * `PostalZone`). Las direcciones afectadas no se guardan: salen de las sedes y ubicaciones que apuntan hoy a un lugar que termina.
 */

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

interface ParticipantRecord extends Mutable<Omit<SuccessionParticipant, 'place'>> {
  readonly placeId: string;
}

interface ReviewRecord {
  readonly status: Exclude<AddressReviewStatus, 'Pending'>;
  readonly targetPlaceId: string | null;
  readonly resolvedAt: string;
  readonly resolvedBy: string;
  readonly reason: string | null;
}

export interface SuccessionRecord extends Omit<Mutable<Succession>, 'participants' | 'participantCount' | 'appliedParticipantCount' | 'affectedAddressCount'> {
  readonly participants: ParticipantRecord[];
  readonly reviews: Map<string, ReviewRecord>;
}

export interface PostalZoneRecord extends GeoAuditRecord {
  readonly id: string;
  readonly countryCode: string;
  readonly code: string;
  readonly validFrom: string;
  validTo: string | null;
  placeIds: readonly string[];
  readonly source: { readonly code: string; readonly version: string | null };
  version: number;
}

// --- Sucesiones: lectura ---

const isResult = (item: ParticipantRecord | ParticipantInput): boolean => item.role === 'Successor' || item.continues === true;

/** Los predecesores, con el instante en que cambiaron; en una fusión, sin el que absorbe. */
/** Cada lugar que cede o deja de existir y desde cuándo está cambiado. Nulo si aún no lo está, o si dejó de existir: entonces cuentan todas sus direcciones (G-768). */
function affectedPlaces(record: SuccessionRecord): ReadonlyMap<string, string | null> {
  return new Map(record.participants.filter((item) => item.role === 'Predecessor' && !(record.type === 'Merge' && item.continues === true)).map((item) => [item.placeId, item.continues === false ? null : item.appliedAt]));
}

type AddressOwner = Pick<AffectedAddress, 'reviewId' | 'ownerType' | 'partyId' | 'establishmentId' | 'locationId' | 'code'>;

function reviewOf(review: ReviewRecord | undefined): Pick<AffectedAddress, 'reviewStatus' | 'targetPlaceId' | 'resolvedAt' | 'resolvedBy' | 'reason' | 'version'> {
  if (review === undefined) return { reviewStatus: 'Pending', targetPlaceId: null, resolvedAt: null, resolvedBy: null, reason: null, version: 1 };
  const { status, ...rest } = review;
  return { reviewStatus: status, ...rest, version: 2 };
}

function affectedOf(store: MdmMockStore, record: SuccessionRecord): readonly AffectedAddress[] {
  if (record.status === 'Rejected') return [];
  const places = affectedPlaces(record);
  // Lo que se puso en el lugar después de que cambiara no está afectado; si no se sabe cuándo, sí, salvo la ubicación que se creó después (G-768, G-814).
  const isAffected = (placeId: string | null, since: string | null): placeId is string => {
    const appliedAt = placeId === null ? undefined : places.get(placeId);
    return appliedAt !== undefined && (appliedAt === null || since === null || Date.parse(since) < Date.parse(appliedAt));
  };
  const candidatePlaceIds = record.participants.filter(isResult).map((item) => item.placeId);
  const view = (owner: AddressOwner, currentPlaceId: string): AffectedAddress => ({ ...owner, currentPlaceId, candidatePlaceIds, ...reviewOf(record.reviews.get(owner.reviewId)) });
  const sites = [...store.parties.values()].flatMap((party) =>
    party.establishments
      .filter((site) => !site.isClosed && site.locationId === undefined && isAffected(site.address.geoPlaceId, site.placedAt ?? null))
      .map((site) => view({ reviewId: site.id, ownerType: 'Establishment', partyId: party.id, establishmentId: site.id, locationId: null, code: site.code }, site.address.geoPlaceId ?? '')),
  );
  const locations = [...store.siteLocations.values()]
    .filter((item) => isAffected(item.geoPlaceId, item.placedAt ?? item.createdAt))
    .map((item) => view({ reviewId: item.id, ownerType: 'Location', partyId: null, establishmentId: null, locationId: item.id, code: item.code }, item.geoPlaceId ?? ''));
  return [...sites, ...locations].toSorted((a, b) => a.reviewId.localeCompare(b.reviewId));
}

function toSummary(store: MdmMockStore, record: SuccessionRecord): SuccessionSummary {
  return {
    id: record.id,
    type: record.type,
    status: record.status,
    legalAct: record.legalAct,
    effectiveOn: record.effectiveOn,
    participantCount: record.participants.length,
    appliedParticipantCount: record.participants.filter((item) => item.appliedAt !== null).length,
    affectedAddressCount: affectedOf(store, record).length,
    version: record.version,
  };
}

function toSuccession(context: MockContext, record: SuccessionRecord): Succession {
  const today = context.clock.today();
  return {
    ...toSummary(context.store, record),
    note: record.note,
    participants: record.participants.map(({ placeId, ...item }) => ({ ...item, newCode: item.newCode === null ? null : { ...item.newCode }, place: toPlaceRef(findGeoPlace(context.store, placeId), today) })),
    proposedAt: record.proposedAt,
    proposedBy: record.proposedBy,
    decidedAt: record.decidedAt,
    decidedBy: record.decidedBy,
    decisionReason: record.decisionReason,
  };
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** SU-01: lugar, «Proposed» o el rango completo; del efecto más reciente al más antiguo. */
export function listSuccessions(context: MockContext, query: SuccessionQuery): SuccessionPage {
  const { effectiveFrom: from, effectiveTo: to } = query;
  if (query.placeId === null && query.status !== 'Proposed' && (from === null || to === null)) filterRequired(['placeId', 'status', 'effectiveFrom']);
  if (from !== null && to !== null && daysBetween(from, to) > SUCCESSION_MAX_RANGE_DAYS) invalid('effectiveTo', 'validation.range_exceeded');
  settle(context);
  const items = [...context.store.geoSuccessions.values()]
    .filter((item) => (query.status === null || item.status === query.status) && (query.type === null || item.type === query.type))
    .filter((item) => query.placeId === null || item.participants.some((participant) => participant.placeId === query.placeId))
    .filter((item) => (from === null || item.effectiveOn >= from) && (to === null || item.effectiveOn <= to))
    .toSorted((a, b) => b.effectiveOn.localeCompare(a.effectiveOn) || a.id.localeCompare(b.id))
    .map((item) => toSummary(context.store, item));
  return cursorPage(items, query, { ...query, limit: null, cursor: null });
}

function findSuccession(context: MockContext, id: string): SuccessionRecord {
  settle(context);
  return context.store.geoSuccessions.get(id) ?? notFound();
}

export function getSuccession(context: MockContext, id: string): Succession {
  return toSuccession(context, findSuccession(context, id));
}

export function listAffectedAddresses(context: MockContext, id: string, query: AffectedAddressQuery): AffectedAddressPage {
  const items = affectedOf(context.store, findSuccession(context, id)).filter((item) => query.reviewStatus === null || item.reviewStatus === query.reviewStatus);
  const page = cursorPage(items.map((address) => ({ id: address.reviewId, address })), query, { id, reviewStatus: query.reviewStatus });
  return { ...page, items: page.items.map((item) => item.address) };
}

// --- Sucesiones: reglas ---

const isSubjectType = (type: SuccessionType): boolean => type === 'Rename' || type === 'Recoding' || type === 'Reassignment';

function hasOnlyItsOwnData(item: ParticipantInput): boolean {
  const changes = item.newParentId !== null || item.newCode !== null || item.newOfficialName !== null;
  return (item.role === 'Predecessor' || item.continues === null) && (item.role === 'Subject' || !changes);
}

function isSubjectChange(type: SuccessionType, all: readonly ParticipantInput[]): boolean {
  const [subject] = all;
  if (subject?.role !== 'Subject' || all.length !== 1) return false;
  return (
    (subject.newOfficialName !== null) === (type === 'Rename') &&
    (subject.newCode !== null) === (type === 'Recoding') &&
    (subject.newParentId !== null) === (type === 'Reassignment')
  );
}

function isTerritoryChange(type: SuccessionType, all: readonly ParticipantInput[]): boolean {
  const predecessors = all.filter((item) => item.role === 'Predecessor');
  const results = all.filter(isResult).length;
  if (all.some((item) => item.role === 'Subject') || predecessors.some((item) => item.continues === null)) return false;
  if (type === 'Merge') return predecessors.length >= 2 && results === 1;
  if (type === 'Split') return predecessors.length === 1 && results >= 2;
  return predecessors.length >= 1 && predecessors.every((item) => item.continues === true) && all.length === predecessors.length + 1;
}

function childrenOf(store: MdmMockStore, placeId: string): readonly GeoPlaceRecord[] {
  return [...store.geoPlaces.values()].filter((item) => item.parentId === placeId);
}

function checkNewParent(store: MdmMockStore, place: GeoPlaceRecord, newParentId: string): void {
  const parent = store.geoPlaces.get(newParentId);
  if (parent === undefined) unprocessable('geo.place.parent_not_found');
  if (parent.countryCode !== place.countryCode || parent.level !== (place.level ?? 0) - 1 || parent.id === place.parentId) unprocessable('geo.place.parent_level_invalid');
  if (parent.status !== 'Active') conflict('geo.place.parent_inactive');
  if (childrenOf(store, place.id).length > 0) conflict('geo.place.has_children');
}

function parentCodeOf(store: MdmMockStore, place: GeoPlaceRecord, schemeCode: string): string {
  return store.geoPlaces.get(place.parentId ?? '')?.codes.find((item) => item.schemeCode === schemeCode)?.value ?? '';
}

function checkNewCode(store: MdmMockStore, place: GeoPlaceRecord, code: CodeRef): void {
  const current = place.codes.find((item) => item.schemeCode === code.schemeCode && item.validTo === null);
  const scheme = store.codeSchemes.get(code.schemeCode);
  if (current === undefined || scheme === undefined) unprocessable('geo.scheme.unknown');
  if (code.value.length !== current.value.length || !new RegExp(scheme.valuePattern).test(code.value)) unprocessable('geo.code.invalid_format');
  const prefix = scheme.prefixRule === 'ParentValue' ? parentCodeOf(store, place, code.schemeCode) : '';
  if (!code.value.startsWith(prefix)) unprocessable('geo.code.hierarchy_mismatch');
  if ([...store.geoPlaces.values()].some((item) => item.codes.some((other) => other.schemeCode === code.schemeCode && other.value === code.value))) conflict('geo.code.duplicate');
}

function checkSubject(store: MdmMockStore, place: GeoPlaceRecord, subject: ParticipantInput): void {
  if (subject.newParentId !== null) checkNewParent(store, place, subject.newParentId);
  if (subject.newCode !== null) checkNewCode(store, place, subject.newCode);
}

/** Lo que los lugares deben cumplir al proponer y otra vez al aprobar. `ownId`: la sucesión que se decide no se bloquea a sí misma. */
function checkPlaces(store: MdmMockStore, participants: readonly ParticipantInput[], effectiveOn: string, ownId: string | null): void {
  const places = participants.map((item) => store.geoPlaces.get(item.placeId));
  const known = places.filter((item) => item !== undefined);
  const groups = new Set(known.map((item) => `${item.countryCode}:${String(item.level)}`));
  if (known.length !== places.length || known.some((item) => item.type !== 'AdministrativeDivision') || groups.size > 1) unprocessable('geo.succession.participants_invalid');
  if (known.some((item) => item.status === 'Historical')) conflict('geo.place.historical');
  const isOpen = (item: SuccessionRecord): boolean => item.id !== ownId && (item.status === 'Proposed' || item.status === 'Approved');
  const busy = new Set([...store.geoSuccessions.values()].filter(isOpen).flatMap((item) => item.participants.map((participant) => participant.placeId)));
  if (known.some((item) => busy.has(item.id))) conflict('geo.succession.pending_review');
  participants.forEach((item, index) => {
    const place = known[index];
    if (place === undefined) return;
    if (item.role === 'Subject') checkSubject(store, place, item);
    if (item.continues !== false) return;
    if (childrenOf(store, place.id).some((child) => child.status !== 'Historical')) conflict('geo.place.has_children');
    if (place.validFrom >= effectiveOn) unprocessable('geo.succession.participants_invalid');
  });
}

// --- Sucesiones: escritura ---

export function proposeSuccession(context: MockContext, request: ProposeSuccessionRequest): CreatedResponse {
  const legalAct = requireText('legalAct', request.legalAct, 300, 'legal_act');
  const effectiveOn = requireDate('effectiveOn', request.effectiveOn, '');
  const note = optionalText('note', request.note, 500, 'note');
  if (request.participants.length === 0 || request.participants.length > SUCCESSION_MAX_PARTICIPANTS) invalid('participants', 'validation.participants_count_invalid');
  const isDistinct = new Set(request.participants.map((item) => item.placeId)).size === request.participants.length;
  const fits = isSubjectType(request.type) ? isSubjectChange(request.type, request.participants) : isTerritoryChange(request.type, request.participants);
  if (!isDistinct || !fits || !request.participants.every(hasOnlyItsOwnData)) unprocessable('geo.succession.participants_invalid');
  checkPlaces(context.store, request.participants, effectiveOn, null);
  const id = context.store.newId();
  context.store.geoSuccessions.set(id, {
    id,
    type: request.type,
    status: 'Proposed',
    legalAct,
    effectiveOn,
    note,
    participants: request.participants.map((item) => ({ ...item, id: context.store.newId(), appliedAt: null, attempts: 0, failedAt: null, failureReason: null })),
    proposedAt: context.clock.now(),
    proposedBy: context.actor,
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    version: 1,
    reviews: new Map(),
  });
  return { id, version: 1 };
}

function decidable(context: MockContext, id: string, ifMatch: number): SuccessionRecord {
  const record = findSuccession(context, id);
  if (record.version !== ifMatch) preconditionFailed();
  if (record.status !== 'Proposed') conflict('geo.succession.already_decided');
  if (record.proposedBy === context.actor) conflict('geo.succession.same_actor');
  return record;
}

function decide(context: MockContext, record: SuccessionRecord, status: SuccessionStatus, reason: string | null): void {
  record.status = status;
  record.decidedAt = context.clock.now();
  record.decidedBy = context.actor;
  record.decisionReason = reason;
  record.version += 1;
}

/** SU-04: solo escribe la sucesión. Los lugares cambian después, desde la fecha de efecto. */
export function approveSuccession(context: MockContext, id: string, request: ReasonRequest, ifMatch: number): SuccessionApproval {
  checkReason(request.reason);
  const record = decidable(context, id, ifMatch);
  checkPlaces(context.store, record.participants, record.effectiveOn, record.id);
  if (record.participants.some((item) => isResult(item) && findGeoPlace(context.store, item.placeId).status !== 'Active')) conflict('geo.succession.successor_not_active');
  decide(context, record, 'Approved', optionalText('reason', request.reason, 500, 'reason'));
  const affected = affectedOf(context.store, record);
  return { successionId: id, status: 'Approved', version: record.version, affectedAddresses: { totalCount: affected.length, otherTenantsCount: 0, items: affected.slice(0, 100), next: null } };
}

export function rejectSuccession(context: MockContext, id: string, request: RequiredReasonRequest, ifMatch: number): WriteResult {
  const reason = requireText('reason', request.reason, 500, 'reason');
  const record = decidable(context, id, ifMatch);
  decide(context, record, 'Rejected', reason);
  return { version: record.version };
}

export function retrySuccessionParticipant(context: MockContext, { successionId, participantId }: { readonly successionId: string; readonly participantId: string }, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const record = findSuccession(context, successionId);
  const participant = found(record.participants.find((item) => item.id === participantId));
  if (record.version !== ifMatch) preconditionFailed();
  if (participant.failedAt === null) conflict('geo.succession.participant_not_failed');
  Object.assign(participant, { attempts: 0, failedAt: null, failureReason: null });
  record.version += 1;
  return { version: record.version };
}

function checkDecidable(record: SuccessionRecord, address: AffectedAddress): void {
  if (record.status === 'Proposed') conflict('geo.succession.not_approved');
  if (address.reviewStatus !== 'Pending') conflict('geo.address_review.already_resolved');
}

/** SU-07: guarda la decisión; la sede y la ubicación siguen como estaban. */
export function resolveAffectedAddress(context: MockContext, target: { readonly successionId: string; readonly reviewId: string }, request: ResolveAffectedAddressRequest, ifMatch: number): WriteResult {
  const reason = optionalText('reason', request.reason, 500, 'reason');
  const isMove = request.decision === 'Reassign';
  if (isMove && request.targetPlaceId === null) invalid('targetPlaceId', 'validation.target_place_id_required');
  const record = findSuccession(context, target.successionId);
  const address = found(affectedOf(context.store, record).find((item) => item.reviewId === target.reviewId));
  if (address.version !== ifMatch) preconditionFailed();
  if (isMove ? !address.candidatePlaceIds.includes(request.targetPlaceId ?? '') : request.targetPlaceId !== null) unprocessable('geo.address_review.target_invalid');
  checkDecidable(record, address);
  record.reviews.set(target.reviewId, {
    status: isMove ? 'Reassigned' : 'Kept',
    targetPlaceId: request.targetPlaceId,
    resolvedAt: context.clock.now(),
    resolvedBy: context.actor,
    reason,
  });
  return { version: 2 };
}

// --- Aplicación en segundo plano ---

function renameFrom(context: MockContext, place: GeoPlaceRecord, name: string, day: string): void {
  const license = { redistribution: 'InternalOnly', attributionText: null } as const;
  for (const item of place.names) {
    if (item.kind !== 'Official' || item.validTo !== null) continue;
    item.validTo = addDays(day, -1);
    item.isCurrent = false;
  }
  place.names.push({ nameId: context.store.newId(), name, languageCode: 'es', kind: 'Official', isPreferred: true, validFrom: day, validTo: null, isCurrent: true, source: { code: 'ORG', version: null }, license });
  place.officialName = name;
}

/** El código principal no se edita en su sitio: el lugar se guarda con el nuevo y el anterior queda vencido. */
function recode(context: MockContext, place: GeoPlaceRecord, code: CodeRef, day: string): void {
  const current = place.codes.find((item) => item.schemeCode === code.schemeCode && item.validTo === null);
  if (current === undefined) return;
  current.validTo = addDays(day, -1);
  current.isCurrent = false;
  place.codes.push({ ...current, codeId: context.store.newId(), value: code.value, validFrom: day, validTo: null, isCurrent: true });
  if (current.isCanonical) context.store.geoPlaces.set(place.id, { ...place, canonicalCode: { ...code } });
}

function end(place: GeoPlaceRecord, day: string): void {
  const open = place.statusHistory.at(-1);
  if (open?.validTo === null) open.validTo = addDays(day, -1);
  place.status = 'Historical';
  place.statusHistory.push({ status: 'Historical', validFrom: day, validTo: null });
  place.validTo = addDays(day, -1);
}

function applyTo(context: MockContext, record: SuccessionRecord, participant: ParticipantRecord): void {
  const place = findGeoPlace(context.store, participant.placeId);
  place.version += 1;
  place.updatedAt = context.clock.now();
  place.updatedBy = record.decidedBy;
  if (participant.continues === false) end(place, record.effectiveOn);
  if (participant.newParentId !== null) place.parentId = participant.newParentId;
  if (participant.newOfficialName !== null) renameFrom(context, place, participant.newOfficialName, record.effectiveOn);
  if (participant.newCode !== null) recode(context, place, participant.newCode, record.effectiveOn);
  participant.appliedAt = context.clock.now();
}

/** Lo aprobado cuya fecha ya llegó se aplica antes de la siguiente lectura, como haría el proceso del servidor. */
function settle(context: MockContext): void {
  const today = context.clock.today();
  for (const record of context.store.geoSuccessions.values()) {
    if (record.status !== 'Approved' || record.effectiveOn > today || record.participants.some((item) => item.failedAt !== null)) continue;
    for (const participant of record.participants.filter((item) => item.appliedAt === null)) applyTo(context, record, participant);
    record.status = 'Applied';
    record.version += 1;
  }
}

/** Lugares que sucedieron a uno histórico (PL-02). */
export function successorsOf(context: MockContext, placeId: string): readonly PlaceRef[] {
  const record = [...context.store.geoSuccessions.values()].find((item) => item.status === 'Applied' && item.participants.some((participant) => participant.placeId === placeId && participant.continues === false));
  return (record?.participants ?? []).filter(isResult).map((item) => toPlaceRef(findGeoPlace(context.store, item.placeId), context.clock.today()));
}

// --- Nombres (PL-07, PL-08) ---

const LANGUAGE = /^[a-z]{2,3}(-[A-Z]{2})?$/;

export function addPlaceName(context: MockContext, placeId: string, request: AddPlaceNameRequest, ifMatch: number): CreatedResponse {
  const name = requireText('name', request.name, 200, 'place_name');
  if (!LANGUAGE.test(request.languageCode)) invalid('languageCode', 'validation.language_code_invalid');
  if (!ADDABLE_NAME_KINDS.includes(request.kind)) invalid('kind', 'validation.name_kind_invalid');
  const version = optionalText('sourceVersion', request.sourceVersion, 50, 'source_version');
  const validFrom = requireDate('validFrom', request.validFrom, context.clock.today());
  const place = checkPlaceVersion(context, placeId, ifMatch);
  const code = requireSource(context, request.sourceCode);
  const isSame = (item: GeoPlaceRecord['names'][number]): boolean =>
    item.kind === request.kind && item.languageCode === request.languageCode && item.validTo === null && normalizePlaceName(item.name) === normalizePlaceName(name);
  if (place.names.some(isSame)) conflict('geo.name.duplicate');
  const source = context.store.sources.get(code);
  const nameId = context.store.newId();
  place.names.push({
    nameId,
    name,
    languageCode: request.languageCode,
    kind: request.kind,
    isPreferred: request.isPreferred,
    validFrom,
    validTo: null,
    isCurrent: isWithin(validFrom, null, context.clock.today()),
    source: { code, version },
    license: { redistribution: source?.redistribution ?? 'InternalOnly', attributionText: source?.attributionText ?? null },
  });
  touch(context, place);
  return { id: nameId, version: place.version };
}

export function expirePlaceName(context: MockContext, target: { readonly placeId: string; readonly nameId: string }, request: EndValidityRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const validTo = requireDate('validTo', request.validTo, context.clock.today());
  const place = checkPlaceVersion(context, target.placeId, ifMatch);
  const name = found(place.names.find((item) => item.nameId === target.nameId));
  if (name.kind === 'Official') conflict('geo.name.official_not_expirable');
  if (name.validTo !== null) conflict('geo.name.already_expired');
  if (name.validFrom !== null && validTo < name.validFrom) invalid('validTo', 'validation.valid_to_invalid');
  name.validTo = validTo;
  touch(context, place);
  return { version: place.version };
}

function touch(context: MockContext, record: { version: number; updatedAt: string | null; updatedBy: string | null }): void {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
}

// --- Zonas postales (PZ-01 a PZ-05) ---

function toPostalZone(context: MockContext, record: PostalZoneRecord): PostalZone {
  const today = context.clock.today();
  const source = context.store.sources.get(record.source.code);
  const { placeIds, ...rest } = record;
  return {
    ...rest,
    source: { ...record.source },
    isCurrent: isWithin(record.validFrom, record.validTo, today),
    places: placeIds.map((id) => toPlaceRef(findGeoPlace(context.store, id), today)),
    license: { redistribution: source?.redistribution ?? 'InternalOnly', attributionText: source?.attributionText ?? null },
  };
}

export function listPostalZones(context: MockContext, query: PostalZoneQuery): PostalZonePage {
  const code = query.code?.trim().toUpperCase() ?? '';
  if (query.countryCode === null && query.placeId === null && code.length < POSTAL_CODE_SEARCH_MIN) filterRequired(['countryCode', 'placeId', 'code']);
  const items = [...context.store.geoPostalZones.values()]
    .filter((item) => (query.countryCode === null || item.countryCode === query.countryCode) && item.code.startsWith(code))
    .filter((item) => query.placeId === null || item.placeIds.includes(query.placeId))
    .map((item) => toPostalZone(context, item))
    .filter((item) => !query.currentOnly || item.isCurrent)
    .toSorted((a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id));
  return cursorPage(items, query, { ...query, limit: null, cursor: null });
}

export function getPostalZone(context: MockContext, id: string): PostalZone {
  return toPostalZone(context, context.store.geoPostalZones.get(id) ?? notFound());
}

function checkZonePlaces(context: MockContext, countryCode: string, placeIds: readonly string[], previous: readonly string[]): void {
  if (placeIds.length > POSTAL_ZONE_MAX_PLACES || new Set(placeIds).size !== placeIds.length) invalid('placeIds', 'validation.place_ids_invalid');
  const places = placeIds.map((id) => context.store.geoPlaces.get(id));
  if (places.includes(undefined)) unprocessable('geo.postal_zone.place_unknown');
  if (places.some((item) => item?.countryCode !== countryCode)) unprocessable('geo.postal_zone.place_country_mismatch');
  if (places.some((item) => item?.status === 'Historical' && !previous.includes(item.id))) conflict('geo.place.historical');
}

export function registerPostalZone(context: MockContext, request: RegisterPostalZoneRequest): CreatedResponse {
  const code = requireText('code', request.code, 20, 'postal_code').toUpperCase();
  const version = optionalText('sourceVersion', request.sourceVersion, 50, 'source_version');
  const validFrom = requireDate('validFrom', request.validFrom, context.clock.today());
  const sourceCode = requireSource(context, request.sourceCode);
  const schema = context.store.geoCountries.get(request.countryCode)?.schema ?? null;
  if (schema?.usesPostalCode !== true) unprocessable('geo.postal_zone.not_used_by_country');
  if (schema.postalCodePattern !== null && !new RegExp(schema.postalCodePattern).test(code)) unprocessable('geo.postal_zone.invalid_format');
  checkZonePlaces(context, request.countryCode, request.placeIds, []);
  const today = context.clock.today();
  if ([...context.store.geoPostalZones.values()].some((item) => item.countryCode === request.countryCode && item.code === code && (item.validTo === null || item.validTo >= today))) conflict('geo.postal_zone.code_duplicate');
  const id = context.store.newId();
  context.store.geoPostalZones.set(id, {
    id,
    countryCode: request.countryCode,
    code,
    validFrom,
    validTo: null,
    placeIds: [...request.placeIds],
    source: { code: sourceCode, version },
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { id, version: 1 };
}

function writableZone(context: MockContext, id: string, ifMatch: number): PostalZoneRecord {
  const zone = context.store.geoPostalZones.get(id) ?? notFound();
  if (zone.version !== ifMatch) preconditionFailed();
  if (zone.validTo !== null) conflict('geo.postal_zone.already_expired');
  return zone;
}

export function replacePostalZonePlaces(context: MockContext, id: string, placeIds: readonly string[], ifMatch: number): WriteResult {
  const zone = writableZone(context, id, ifMatch);
  checkZonePlaces(context, zone.countryCode, placeIds, zone.placeIds);
  zone.placeIds = [...placeIds];
  touch(context, zone);
  return { version: zone.version };
}

export function expirePostalZone(context: MockContext, id: string, request: EndValidityRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const validTo = requireDate('validTo', request.validTo, context.clock.today());
  const zone = writableZone(context, id, ifMatch);
  if (validTo < zone.validFrom) invalid('validTo', 'validation.valid_to_invalid');
  zone.validTo = validTo;
  touch(context, zone);
  return { version: zone.version };
}

// --- Datos de ejemplo ---

const placeOf = (store: MdmMockStore, ubigeo: string): GeoPlaceRecord | undefined =>
  [...store.geoPlaces.values()].find((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI' && item.canonicalCode.value === ubigeo);

/** Una fusión propuesta (norma inventada) entre dos distritos con sedes de ejemplo, y una zona postal de Miraflores. */
export function seedGeoChanges(store: MdmMockStore): void {
  const [ending, absorbing, zonePlace] = [placeOf(store, '150115'), placeOf(store, '150130'), placeOf(store, '150122')];
  if (ending === undefined || absorbing === undefined || zonePlace === undefined) return;
  const blank = { newParentId: null, newCode: null, newOfficialName: null, appliedAt: null, attempts: 0, failedAt: null, failureReason: null } as const;
  const id = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
  store.geoSuccessions.set(id, {
    id,
    type: 'Merge',
    status: 'Proposed',
    legalAct: 'Ley N.° 00000 (ejemplo)',
    effectiveOn: '2027-01-01',
    note: 'Datos de ejemplo: no es un cambio territorial real.',
    participants: [
      { ...blank, id: '5a6b7c8d-9e0f-4a1b-8c2d-000000000001', placeId: ending.id, role: 'Predecessor', continues: false },
      { ...blank, id: '5a6b7c8d-9e0f-4a1b-8c2d-000000000002', placeId: absorbing.id, role: 'Predecessor', continues: true },
    ],
    proposedAt: '2026-10-20T15:00:00.000+00:00',
    proposedBy: 'rosa.medina',
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    version: 1,
    reviews: new Map(),
  });
  const zoneId = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
  store.geoPostalZones.set(zoneId, {
    id: zoneId,
    countryCode: 'PE',
    code: '15074',
    validFrom: '2020-01-01',
    validTo: null,
    placeIds: [zonePlace.id],
    source: { code: 'SERPOST', version: null },
    version: 1,
    createdAt: '2026-10-20T15:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
  });
}
