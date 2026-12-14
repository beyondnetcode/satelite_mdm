import {
  GISIS_NUMBER_PATTERN,
  PORT_INSTITUTION_CODE_PATTERN,
  PORT_INSTITUTION_DESCRIPTION_MAX,
  PORT_INSTITUTION_ROLE,
  PORT_INSTITUTION_SEARCH_MAX,
  PORT_INSTITUTION_SEARCH_MIN,
  PORT_INSTITUTION_STATUS_FILTERS,
  UN_LOCODE_PATTERN,
  composePortInstitutionCode,
  defaultPortInstitutionDescription,
  normalizePortInstitutionCode,
  normalizePortInstitutionSearch,
  proposePortInstitutionSuffix,
  startsWithPort,
  type ChangePortInstitutionRequest,
  type CreatePortInstitutionRequest,
  type LogisticsCreatedResponse,
  type PortInstitution,
  type PortInstitutionDetail,
  type PortInstitutionPage,
  type PortInstitutionQuery,
  type WriteResult,
} from '@mdm/contracts';
import { found, optionalText, requireText, type MockContext } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, conflictWithDetail, invalid, preconditionFailed, preconditionRequired, unprocessable } from './errors.ts';
import { LISTING_FILTERS, requireAnyFilter } from './listing-rules.ts';
import { institutionName, type PortInstitutionRecord } from './port-institution-seed.ts';
import type { GeoPlaceRecord } from './geo-store.ts';
import type { PartyRecord } from './store.ts';
import { isRoleCurrent } from './views.ts';

/*
 * Asociaciones Puerto ↔ Institución Portuaria (PI-01 a PI-06, PROP-MDM-008 0.2.0 §3.3 y §4). Cada asociación es su propio
 * agregado, con su versión y el código compuesto como clave inmutable y no reutilizable. Nace activa (DA-06) y no se borra.
 * Orden de evaluación (API-MDM-005 §2): `428` → `400` → `404` → `412` → `422` → `409`. Puerto e institución se leen al
 * responder, sin copiar sus nombres: un cambio de razón social se ve al día (§3.2).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lo que Logística necesita saber del puerto (`IPortLookup`, §5). */
export interface PortFacts {
  readonly place: GeoPlaceRecord;
  /** UN/LOCODE vigente; `null` en un lugar propio. */
  readonly unLocode: string | null;
  readonly isActive: boolean;
  /** INV-PI-01: `TradeLocation` con UN/LOCODE, no un lugar propio, con función portuaria. */
  readonly isPort: boolean;
}

function factsOf(place: GeoPlaceRecord): PortFacts {
  const trade = place.tradeLocation;
  const unLocode = trade?.unLocode ?? null;
  const isPort = place.type === 'TradeLocation' && trade !== null && unLocode !== null && trade.siteCode === null && trade.functions.includes('SEAPORT');
  return { place, unLocode, isActive: place.status === 'Active', isPort };
}

/** El lugar por su id, si es un `TradeLocation`. */
export function portById(context: MockContext, placeId: string): PortFacts | null {
  const place = context.store.geoPlaces.get(placeId);
  return place?.type === 'TradeLocation' ? factsOf(place) : null;
}

/** El lugar por su UN/LOCODE vigente (la carga masiva, §4.3). */
export function portByUnLocode(context: MockContext, unLocode: string): PortFacts | null {
  for (const place of context.store.geoPlaces.values()) {
    if (place.type === 'TradeLocation' && place.tradeLocation?.unLocode === unLocode) return factsOf(place);
  }
  return null;
}

/** INV-PI-04: `Active` y con el rol `PORT_INSTITUTION` vigente hoy (Lima). */
export function isEligibleInstitution(party: PartyRecord, today: string): boolean {
  return party.status === 'Active' && party.roles.some((role) => role.roleTypeCode === PORT_INSTITUTION_ROLE && isRoleCurrent(role, today));
}

/** INV-PI-03: la institución existe y es una organización; si no, `null`. */
export function organizationById(context: MockContext, partyId: string): PartyRecord | null {
  const party = context.store.parties.get(partyId);
  return party?.type === 'ORGANIZATION' ? party : null;
}

export function organizationByCode(context: MockContext, code: string): PartyRecord | null {
  for (const party of context.store.parties.values()) if (party.type === 'ORGANIZATION' && party.code === code) return party;
  return null;
}

/** Asociación del par, activa o inactiva (INV-PI-05). */
export function associationOfPair(context: MockContext, portPlaceId: string, institutionPartyId: string): PortInstitutionRecord | undefined {
  for (const record of context.store.portInstitutions.values()) if (record.portPlaceId === portPlaceId && record.institutionPartyId === institutionPartyId) return record;
  return undefined;
}

/** Otra asociación ACTIVA que ya usa el GISIS (INV-PI-08: la unicidad solo cuenta las activas). */
export function activeGisisHolder(context: MockContext, gisisNumber: string, exceptCode: string | null): PortInstitutionRecord | undefined {
  for (const record of context.store.portInstitutions.values()) if (record.isActive && record.gisisNumber === gisisNumber && record.code !== exceptCode) return record;
  return undefined;
}

/** «Ya existe la asociación X»: el detalle del `409` duplicate nombra la existente e invita a reactivarla (§3.3). */
export function duplicateDetail(existing: PortInstitutionRecord): string {
  return existing.isActive
    ? `El puerto y la institución ya están asociados en ${existing.code}.`
    : `El puerto y la institución ya están asociados en ${existing.code}, que está desactivada: reactívala.`;
}

function toView(context: MockContext, record: PortInstitutionRecord): PortInstitution {
  const place = context.store.geoPlaces.get(record.portPlaceId);
  const party = context.store.parties.get(record.institutionPartyId);
  return {
    code: record.code,
    description: record.description,
    port: {
      placeId: record.portPlaceId,
      unLocode: place?.tradeLocation?.unLocode ?? record.portUnLocodeAtAssociation,
      name: place?.officialName ?? record.portUnLocodeAtAssociation,
      isActive: place?.status === 'Active',
    },
    institution: {
      partyId: record.institutionPartyId,
      code: record.institutionCode,
      name: party === undefined ? record.institutionCode : institutionName(party),
      isEligible: party !== undefined && isEligibleInstitution(party, context.clock.today()),
    },
    gisisNumber: record.gisisNumber,
    status: record.isActive ? 'Active' : 'Inactive',
    version: record.version,
  };
}

/** Texto sin mayúsculas ni tildes, para comparar (§4.1). */
export function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function matches(record: PortInstitutionRecord, search: string): boolean {
  const needle = fold(search);
  return fold(record.code).startsWith(needle) || [record.description, record.portUnLocodeAtAssociation, record.institutionCode].some((value) => fold(value).includes(needle));
}

/** `search` normalizado: más de 100 caracteres es `400`; vacío, ausente. */
function searchOf(raw: string | null): string | null {
  const search = raw === null ? '' : normalizePortInstitutionSearch(raw);
  if (search.length > PORT_INSTITUTION_SEARCH_MAX) invalid('search', 'validation.search_too_long');
  return search === '' ? null : search;
}

/** Filtros de PI-01 normalizados: el UN/LOCODE se compara en mayúsculas, como en `mdm-api`. */
interface PortInstitutionFilters {
  readonly search: string | null;
  readonly unLocode: string | null;
}

/**
 * Reglas de consulta de PI-01, como `SearchPortInstitutionsQueryValidator` de `mdm-api`: forma (`400`) y, después, el filtro
 * mínimo (`422`, ADR-0283 D2). Un texto de menos de 3 caracteres no cuenta como filtro; junto a otro filtro es `400`
 * `validation.out_of_range`.
 */
export function checkPortInstitutionListing(query: PortInstitutionQuery): PortInstitutionFilters {
  const search = searchOf(query.search);
  const unLocode = unLocodeFilterOf(query.unLocode);
  const otherFilter = unLocode !== null || query.institutionPartyId !== null || query.status !== null;
  const shortSearch = search !== null && search.length < PORT_INSTITUTION_SEARCH_MIN;
  if (shortSearch && otherFilter) invalid('search', 'validation.out_of_range');
  checkPartyAndStatus(query);
  const counted = shortSearch ? null : search;
  requireAnyFilter(LISTING_FILTERS.portInstitutions, [counted !== null, otherFilter]);
  return { search: counted, unLocode };
}

/** `unLocode` en mayúsculas; fuera de patrón, `400` `validation.pattern_mismatch`. */
function unLocodeFilterOf(raw: string | null): string | null {
  if (raw === null) return null;
  const unLocode = raw.trim().toUpperCase();
  return UN_LOCODE_PATTERN.test(unLocode) ? unLocode : invalid('unLocode', 'validation.pattern_mismatch');
}

function checkPartyAndStatus(query: PortInstitutionQuery): void {
  if (query.institutionPartyId !== null && !UUID.test(query.institutionPartyId)) invalid('institutionPartyId', 'validation.id_invalid');
  if (query.status !== null && !(PORT_INSTITUTION_STATUS_FILTERS as readonly string[]).includes(query.status)) invalid('status', 'validation.status_invalid');
}

/** PI-01: por código, por cursor y sin total. */
export function listPortInstitutions(context: MockContext, query: PortInstitutionQuery): PortInstitutionPage {
  const { search, unLocode } = checkPortInstitutionListing(query);
  const rows = [...context.store.portInstitutions.values()]
    .filter((record) => search === null || matches(record, search))
    .filter((record) => unLocode === null || record.portUnLocodeAtAssociation === unLocode)
    .filter((record) => query.institutionPartyId === null || record.institutionPartyId === query.institutionPartyId)
    .filter((record) => query.status === null || record.isActive === (query.status === 'active'))
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .map((record) => ({ id: record.code, record }));
  const page = cursorPage(rows, query, { search, unLocode, institutionPartyId: query.institutionPartyId, status: query.status });
  return { items: page.items.map((item) => toView(context, item.record)), nextCursor: page.nextCursor, hasMore: page.hasMore };
}

/** PI-03: la ficha con la auditoría. */
export function getPortInstitution(context: MockContext, code: string): PortInstitutionDetail {
  const record = found(context.store.portInstitutions.get(code));
  return { ...toView(context, record), createdAt: record.createdAt, createdBy: record.createdBy, updatedAt: record.updatedAt, updatedBy: record.updatedBy };
}

/** `428` sin versión en `If-Match`. El cliente siempre la envía; el mock rechaza la que no es un entero positivo. */
export function requireIfMatch(ifMatch: number): void {
  if (!Number.isSafeInteger(ifMatch) || ifMatch < 1) preconditionRequired();
}

/** Código del alta o del cambio: `422` `logistics.code_invalid` si no cumple el patrón de §3.2. */
function validCode(raw: string): string {
  const code = normalizePortInstitutionCode(raw);
  if (!PORT_INSTITUTION_CODE_PATTERN.test(code)) unprocessable('logistics.code_invalid');
  return code;
}

/** GISIS normalizado (INV-PI-08): patrón y prefijo del puerto; `null` si no viene. */
function validGisis(raw: string | null, unLocode: string): string | null {
  if (raw === null) return null;
  const gisis = normalizePortInstitutionCode(raw);
  if (!GISIS_NUMBER_PATTERN.test(gisis)) unprocessable('logistics.port_institution.gisis_invalid');
  if (!startsWithPort(gisis, unLocode)) unprocessable('logistics.port_institution.gisis_port_mismatch');
  return gisis;
}

function requireUuid(field: string, value: unknown, rule: string): string {
  if (typeof value !== 'string' || value.trim() === '') return invalid(field, `validation.${rule}_required`);
  return UUID.test(value) ? value : invalid(field, `validation.${rule}_invalid`);
}

/** INV-PI-02 e INV-PI-04: el puerto activo y la institución elegible, al asociar y al reactivar. */
function requireAssociable(context: MockContext, port: PortFacts | null, party: PartyRecord | undefined): void {
  if (port?.isActive !== true) conflict('logistics.port_institution.port_inactive');
  if (party === undefined || !isEligibleInstitution(party, context.clock.today())) conflict('logistics.port_institution.institution_not_eligible');
}

interface CreateShape {
  readonly portPlaceId: string;
  readonly institutionPartyId: string;
  readonly rawCode: string | null;
  readonly description: string | null;
  readonly rawGisis: string | null;
}

/** Forma del alta (`400`). */
function createShape(request: CreatePortInstitutionRequest): CreateShape {
  return {
    portPlaceId: requireUuid('portPlaceId', request.portPlaceId, 'port_place_id'),
    institutionPartyId: requireUuid('institutionPartyId', request.institutionPartyId, 'institution_party_id'),
    rawCode: optionalText('code', request.code, 100, 'code'),
    description: optionalText('description', request.description, PORT_INSTITUTION_DESCRIPTION_MAX, 'description'),
    rawGisis: optionalText('gisisNumber', request.gisisNumber, 20, 'gisis_number'),
  };
}

interface CreateValues {
  readonly port: PortFacts;
  readonly unLocode: string;
  readonly party: PartyRecord;
  readonly code: string;
  readonly gisis: string | null;
}

/** Valores del alta (`422`): código, puerto, institución, prefijo del código y GISIS. Sin código, lo arma desde `Party.Code`. */
function createValues(context: MockContext, shaped: CreateShape): CreateValues {
  const explicit = shaped.rawCode === null ? null : validCode(shaped.rawCode);
  const port = portById(context, shaped.portPlaceId);
  if (port?.isPort !== true || port.unLocode === null) return unprocessable('logistics.port_institution.port_unknown');
  const party = organizationById(context, shaped.institutionPartyId);
  if (party === null) return unprocessable('logistics.port_institution.institution_unknown');
  const unLocode = port.unLocode;
  const code = explicit ?? validCode(composePortInstitutionCode(unLocode, proposePortInstitutionSuffix(party.code)));
  if (!startsWithPort(code, unLocode)) unprocessable('logistics.port_institution.code_port_mismatch');
  return { port, unLocode, party, code, gisis: validGisis(shaped.rawGisis, unLocode) };
}

/** `409` del alta: puerto activo, institución elegible, par, código y GISIS únicos. */
function requireCreatable(context: MockContext, values: CreateValues): void {
  requireAssociable(context, values.port, values.party);
  const existing = associationOfPair(context, values.port.place.id, values.party.id);
  if (existing !== undefined) conflictWithDetail('logistics.port_institution.duplicate', duplicateDetail(existing));
  if (context.store.portInstitutions.has(values.code)) conflict('logistics.code_not_unique');
  if (values.gisis !== null && activeGisisHolder(context, values.gisis, null) !== undefined) conflict('logistics.port_institution.gisis_not_unique');
}

/** PI-02: nace activa con versión 1. Sin código, lo arma desde `Party.Code`; sin descripción, la genera (§3.3). */
export function createPortInstitution(context: MockContext, request: CreatePortInstitutionRequest): LogisticsCreatedResponse {
  const shaped = createShape(request);
  const values = createValues(context, shaped);
  requireCreatable(context, values);
  const { port, party, code } = values;
  context.store.portInstitutions.set(code, {
    code,
    description: shaped.description ?? defaultPortInstitutionDescription(port.place.officialName, institutionName(party)),
    portPlaceId: port.place.id,
    portUnLocodeAtAssociation: values.unLocode,
    institutionPartyId: party.id,
    institutionCode: party.code,
    gisisNumber: values.gisis,
    isActive: true,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { code, version: 1 };
}

function locate(context: MockContext, code: string, ifMatch: number): PortInstitutionRecord {
  const record = found(context.store.portInstitutions.get(code));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

function touch(context: MockContext, record: PortInstitutionRecord): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** UN/LOCODE vigente del puerto de la asociación (la foto si el lugar ya no está). */
function currentUnLocode(context: MockContext, record: PortInstitutionRecord): string {
  return portById(context, record.portPlaceId)?.unLocode ?? record.portUnLocodeAtAssociation;
}

/** PI-04: descripción y GISIS. El código del cuerpo debe ser el de la ruta; el GISIS se revalida entre las activas. */
export function changePortInstitution(context: MockContext, code: string, request: ChangePortInstitutionRequest, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const rawCode = requireText('code', request.code, 100, 'code');
  const description = requireText('description', request.description, PORT_INSTITUTION_DESCRIPTION_MAX, 'description');
  const rawGisis = optionalText('gisisNumber', request.gisisNumber, 20, 'gisis_number');
  const record = locate(context, code, ifMatch);
  if (normalizePortInstitutionCode(rawCode) !== record.code) unprocessable('logistics.code_immutable');
  const gisis = validGisis(rawGisis, currentUnLocode(context, record));
  if (record.isActive && gisis !== null && activeGisisHolder(context, gisis, record.code) !== undefined) conflict('logistics.port_institution.gisis_not_unique');
  record.description = description;
  record.gisisNumber = gisis;
  return touch(context, record);
}

/** PI-05: reactiva con INV-PI-02, INV-PI-04 e INV-PI-08. */
export function activatePortInstitution(context: MockContext, code: string, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const record = locate(context, code, ifMatch);
  if (record.isActive) conflict('logistics.already_active');
  requireAssociable(context, portById(context, record.portPlaceId), context.store.parties.get(record.institutionPartyId));
  if (record.gisisNumber !== null && activeGisisHolder(context, record.gisisNumber, record.code) !== undefined) conflict('logistics.port_institution.gisis_not_unique');
  record.isActive = true;
  return touch(context, record);
}

/** PI-06: desactiva; lo que otros sistemas guardaron con los dos IDs no cambia. */
export function deactivatePortInstitution(context: MockContext, code: string, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const record = locate(context, code, ifMatch);
  if (!record.isActive) conflict('logistics.already_inactive');
  record.isActive = false;
  return touch(context, record);
}
