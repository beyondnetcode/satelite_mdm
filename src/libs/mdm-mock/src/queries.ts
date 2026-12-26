import {
  MAX_PAGE_SIZE,
  PARTY_BUSINESS_UNIT_FILTER_MAX,
  isTerminalPartyStatus,
  normalizeIdentifierValue,
  type Establishment,
  type EstablishmentStatusFilter,
  type ExternalReferencePage,
  type ExternalReferenceQuery,
  type IdentifierFilter,
  type PartyCursorPage,
  type PartyCursorQuery,
  type PartyPage,
  type PartyQuery,
  type PartyRelationshipPage,
  type RelationshipQuery,
} from '@mdm/contracts';
import { hasEffectiveBusinessUnit } from './business-unit-writes.ts';
import { findParty, type MockContext } from './context.ts';
import { checkLimit, cursorPage } from './cursor-page.ts';
import { badRequest, invalid } from './errors.ts';
import { hasText, LISTING_FILTERS, requireAnyFilter } from './listing-rules.ts';
import type { EstablishmentRecord, PartyRecord } from './store.ts';
import { currentPrimary, isRoleCurrent, toEstablishment, toExternalReference, toRelationship, toSummary } from './views.ts';

function checkPaging(page: number, pageSize: number): void {
  if (!Number.isInteger(page) || page < 1) invalid('page', 'validation.page_invalid');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) invalid('pageSize', 'validation.page_size_invalid');
}

function paginate<T>(items: readonly T[], page: number, pageSize: number) {
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    totalCount: items.length,
    totalPages: Math.ceil(items.length / pageSize),
  };
}

function matchesIdentifier(party: PartyRecord, filter: IdentifierFilter): boolean {
  const value = normalizeIdentifierValue(filter.value);
  return party.identifiers.some((identifier) => identifier.countryCode === filter.countryCode && identifier.schemeCode === filter.schemeCode && identifier.value === value);
}

/**
 * Texto comparable: sin mayúsculas ni tildes, como la búsqueda de la API (`COLLATE Latin1_General_100_CI_AI` solo en el
 * predicado, O15, G-662): «Perú», «PERÚ» y «peru» son lo mismo.
 */
export function foldText(text: string): string {
  return text.normalize('NFD').replaceAll(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
}

/** Largo mínimo del término normalizado para que `search` también compare con los valores de identificador (como mdm-api, G-777). */
const MIN_IDENTIFIER_SEARCH = 4;

function matchesText(party: PartyRecord, search: string): boolean {
  const needle = foldText(search);
  if ([party.code, party.legalName, party.tradeName ?? ''].some((field) => foldText(field).includes(needle))) return true;
  // G-777: también el valor de cualquier identificador, sin imponer esquema ni país.
  const value = normalizeIdentifierValue(search);
  return value.length >= MIN_IDENTIFIER_SEARCH && party.identifiers.some((identifier) => identifier.value.includes(value));
}

/**
 * Filtro de estado de P-01: sin `status`, todas menos `Archived` y `Merged`, salvo en la búsqueda exacta por
 * identificador, que encuentra también las archivadas y fusionadas (`INV-PTY-02`).
 */
/** Lo que P-01 filtra u ordena, sin la forma de paginar. */
type PartyFilters = Omit<PartyQuery, 'page' | 'pageSize'>;

function matchesStatus(party: PartyRecord, query: PartyFilters): boolean {
  if (query.status !== null) return party.status === query.status;
  return query.identifier !== null || !isTerminalPartyStatus(party.status);
}

/** `roleTypeCode` (repetible) y `asOf` de P-01: alguno de esos roles vigente ese día (por omisión, hoy). */
function matchesRoles(party: PartyRecord, query: PartyFilters, today: string): boolean {
  const wanted = [...(query.roleTypeCode === null ? [] : [query.roleTypeCode]), ...query.roleTypeCodes];
  const day = query.asOf ?? today;
  return wanted.length === 0 || party.roles.some((role) => wanted.includes(role.roleTypeCode) && isRoleCurrent(role, day));
}

/** `countryCode` solo (0.13.0, G-764): el país del identificador primario vigente en `asOf` (por omisión, hoy). */
function matchesCountry(party: PartyRecord, query: PartyFilters, today: string): boolean {
  const country = query.countryCode ?? null;
  if (country === null) return true;
  const primary = currentPrimary(party, query.asOf ?? today);
  return primary?.countryCode === country;
}

/** `businessUnitCode` (PROP-MDM-006 §5.1): alguna de esas unidades asignada y EFECTIVA en `asOf` (por omisión, hoy). */
function matchesBusinessUnits(store: MockContext['store'], party: PartyRecord, query: PartyFilters, today: string): boolean {
  const codes = query.businessUnitCodes ?? [];
  return codes.length === 0 || hasEffectiveBusinessUnit(store, party, { codes, day: query.asOf ?? today, today });
}

function matches(party: PartyRecord, query: PartyFilters, today: string): boolean {
  if (!matchesStatus(party, query)) return false;
  if (!matchesCountry(party, query, today)) return false;
  if (query.type !== null && party.type !== query.type) return false;
  if (query.identifier !== null && !matchesIdentifier(party, query.identifier)) return false;
  if (query.search !== null && !matchesText(party, query.search)) return false;
  return matchesRoles(party, query, today);
}

function sortKey(party: PartyRecord, query: PartyFilters): string {
  switch (query.sortBy) {
    case 'code':
      return party.code;
    case 'legalName':
      return party.legalName;
    case 'createdAt':
      return party.createdAt;
    case 'updatedAt':
      return party.updatedAt ?? party.createdAt;
  }
}

function checkIdentifierFilter(filter: IdentifierFilter | null): void {
  if (filter === null) return;
  const parts = [filter.countryCode, filter.schemeCode, filter.value].map((part) => part.trim());
  if (parts.some((part) => part === '')) badRequest('validation.identifier_filter_incomplete');
}

/** `businessUnitCode` repetible hasta 10 (PROP-MDM-006 §5.1). */
function checkBusinessUnitFilter(codes: readonly string[] | undefined): void {
  if ((codes?.length ?? 0) > PARTY_BUSINESS_UNIT_FILTER_MAX) invalid('businessUnitCode', 'validation.business_unit_codes_too_many');
}

/**
 * Tope de profundidad de P-01 por desplazamiento mientras dura la migración al cursor (ADR-0261 D6.2): `page × pageSize`
 * no pasa de 10 000; más allá, `400` `validation.page_too_deep`.
 */
export const PARTY_OFFSET_DEPTH_MAX = 10_000;

/** Reglas de consulta de P-01 por desplazamiento (400 de forma y 422 de filtro); no dependen de cuántas filas haya (G-229). */
export function checkPartyListing(query: PartyQuery): void {
  checkPaging(query.page, query.pageSize);
  if (query.page * query.pageSize > PARTY_OFFSET_DEPTH_MAX) invalid('page', 'validation.page_too_deep');
  checkPartyFilters(query);
}

/** Reglas de consulta de P-01 por cursor: el `limit` fuera de rango es `422` y el cursor se valida al paginar (ADR-0261 D3, D4). */
export function checkPartyCursorListing(query: PartyCursorQuery): void {
  checkLimit(query.limit);
  checkPartyFilters(query);
}

function checkPartyFilters(query: PartyFilters): void {
  checkIdentifierFilter(query.identifier);
  if (query.countryCode !== undefined && query.countryCode !== null && !/^[A-Z]{2}$/.test(query.countryCode)) invalid('countryCode', 'validation.country_code_invalid');
  if (query.search !== null && query.search.trim().length > 200) invalid('search', 'validation.search_too_long');
  checkBusinessUnitFilter(query.businessUnitCodes);
  // ADR-0283 D2 (G-229): sin filtro la API no consulta (422). Va tras los 400 de forma, como en la API.
  requireAnyFilter(LISTING_FILTERS.parties, [
    hasText(query.search),
    query.roleTypeCode !== null || query.roleTypeCodes.length > 0,
    query.status !== null,
    query.type !== null,
    hasText(query.countryCode),
    query.identifier !== null,
    (query.businessUnitCodes ?? []).length > 0,
  ]);
}

/** Parties que cumplen los filtros de P-01, en su orden total: el campo de `sortBy` y el `id` como desempate (ADR-0261 D2). */
function matchingSummaries(context: MockContext, query: PartyFilters) {
  const today = context.clock.today();
  // `asOf` evalúa también currentRoleTypeCodes, primaryIdentifier e isCurrent de lo que devuelve (API-MDM-002 0.3.0).
  const day = query.asOf ?? today;
  const includeRoles = query.include?.includes('roles') === true;
  const direction = query.sortOrder === 'asc' ? 1 : -1;
  return [...context.store.parties.values()]
    .filter((party) => matches(party, { ...query, search: query.search?.trim() ?? null }, today) && matchesBusinessUnits(context.store, party, query, today))
    .toSorted((a, b) => direction * sortKey(a, query).localeCompare(sortKey(b, query), 'es') || a.id.localeCompare(b.id))
    .map((party) => toSummary(party, day, context.store.parties, includeRoles));
}

/** P-01 por desplazamiento (en migración, ADR-0261 D6). */
export function listParties(context: MockContext, query: PartyQuery): PartyPage {
  checkPartyListing(query);
  return paginate(matchingSummaries(context, query), query.page, query.pageSize);
}

/**
 * P-01 por cursor (ADR-0261, G-571): el mismo orden y los mismos filtros que `listParties`, sin total. La huella del cursor
 * incluye todo lo que filtra u ordena: un cursor de otra consulta es `400` `validation.cursor_invalid`.
 */
export function listPartiesByCursor(context: MockContext, query: PartyCursorQuery): PartyCursorPage {
  checkPartyCursorListing(query);
  return cursorPage(matchingSummaries(context, query), query, { ...query, limit: null, cursor: null });
}

function matchesEstablishmentStatus(establishment: EstablishmentRecord, status: EstablishmentStatusFilter | null): boolean {
  switch (status) {
    case null:
      return true;
    case 'active':
      return establishment.isActive && !establishment.isClosed;
    case 'inactive':
      return !establishment.isActive && !establishment.isClosed;
    case 'closed':
      return establishment.isClosed;
  }
}

/** P-16. */
export function listEstablishments(context: MockContext, partyId: string, status: EstablishmentStatusFilter | null): readonly Establishment[] {
  const party = findParty(context, partyId);
  return party.establishments.filter((item) => matchesEstablishmentStatus(item, status)).map((item) => toEstablishment(item, party.id, { places: context.store.geoPlaces, locations: context.store.siteLocations }));
}

/** R-01. */
export function listRelationships(context: MockContext, query: RelationshipQuery): PartyRelationshipPage {
  checkPaging(query.page, query.pageSize);
  requireAnyFilter(LISTING_FILTERS.relationships, [hasText(query.partyId), hasText(query.kindCode)]);
  const today = context.clock.today();
  const items = [...context.store.relationships.values()]
    .map((relationship) => toRelationship(relationship, today, context.store.parties))
    .filter((relationship) => query.partyId === null || relationship.fromPartyId === query.partyId || relationship.toPartyId === query.partyId)
    .filter((relationship) => query.kindCode === null || relationship.kindCode === query.kindCode)
    .filter((relationship) => !query.currentOnly || relationship.isCurrent);
  return paginate(items, query.page, query.pageSize);
}

/** X-01. */
export function listExternalReferences(context: MockContext, query: ExternalReferenceQuery): ExternalReferencePage {
  checkPaging(query.page, query.pageSize);
  const { mdmObject, externalKey: key } = query;
  requireAnyFilter(LISTING_FILTERS.externalReferences, [
    mdmObject !== null,
    hasText(query.partyId),
    key !== null,
    query.syncStatus !== null,
    query.reconciled !== undefined,
  ]);
  const systems = [...context.store.externalSystems.values()];
  const items = [...context.store.externalReferences.values()]
    .map((record) => toExternalReference(record, systems))
    .filter((reference) => query.partyId === null || reference.partyId === query.partyId)
    .filter((reference) => mdmObject === null || (reference.mdmObjectType === mdmObject.type && reference.mdmObjectId === mdmObject.id))
    .filter(
      (reference) =>
        key === null ||
        (reference.systemCode === key.systemCode &&
          reference.systemInstance === key.systemInstance &&
          reference.externalObjectType === key.externalObjectType &&
          reference.externalKey === key.externalKey),
    )
    .filter((reference) => query.syncStatus === null || reference.syncStatus === query.syncStatus)
    .filter((reference) => query.reconciled === undefined || reference.reconciled === query.reconciled);
  return paginate(items, query.page, query.pageSize);
}
