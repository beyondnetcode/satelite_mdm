import {
  FILLING_CAPACITY_MAX,
  FILLING_CAPACITY_MIN,
  FILLING_SITE_ACCESS_REFERENCE_MAX,
  FILLING_SITE_BATCH_MAX,
  FILLING_SITE_CODE_MAX,
  FILLING_SITE_NAME_MAX,
  FILLING_SITE_OBSERVATIONS_MAX,
  FILLING_SITE_SCHEDULE_NOTES_MAX,
  FILLING_ZONE_CODE_MAX,
  FILLING_ZONE_NAME_MAX,
  FILLING_ZONE_OBSERVATIONS_MAX,
  GEOFENCE_RADIUS_MAX,
  GEOFENCE_RADIUS_MIN,
  isValidLatitude,
  isValidLongitude,
  normalizeFillingCode,
  type AddFillingZoneRequest,
  type CreatedResponse,
  type FillingSite,
  type FillingSiteBatch,
  type FillingSiteByPlaceQuery,
  type FillingSiteInput,
  type FillingSiteKind,
  type FillingSitePage,
  type FillingSiteQuery,
  type FillingSiteRef,
  type FillingSiteStatusFilter,
  type FillingZone,
  type FillingZoneInput,
  type FillingZoneRef,
  type OpenFillingSiteRequest,
  type ReasonRequest,
  type WriteResult,
} from '@mdm/contracts';
import { isWithin } from './clock.ts';
import { assertActive, checkReason, findParty, found, optionalDate, optionalText, requireDate, requireOrderedValidity, requireText, writeParty, type MockContext } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, filterRequired, invalid, notFound, unprocessable, unprocessableIn } from './errors.ts';
import { isUsable } from './site-location-writes.ts';
import type { GeoPlaceRecord } from './geo-store.ts';
import type { EstablishmentRecord, FillingSiteRecord, FillingZoneRecord, PartyRecord } from './store.ts';

/*
 * Lugares y zonas de llenado del establecimiento (F-01 a F-14), PROP-MDM-005 §4 (D-961). Hijos del establecimiento
 * dentro del agregado Party: toda escritura pasa por `writeParty` (If-Match y versión de la Party). Orden de evaluación
 * del contrato (§2.2): `400` → `404` → `412` → `422` → `409`. Los códigos `validation.*` de los campos son supuestos del
 * simulador hasta que el OpenAPI los fije.
 */

// --- Lectura ---

const STATUS_OF_FILTER: Readonly<Record<FillingSiteStatusFilter, FillingSiteRecord['status']>> = { active: 'Active', inactive: 'Inactive', closed: 'Closed' };

export function toFillingSite(record: FillingSiteRecord, today: string): FillingSite {
  const { latitude, longitude, geofenceRadiusMeters, zones, ...rest } = record;
  return {
    ...rest,
    locationId: record.locationId ?? null,
    isCurrent: record.status === 'Active' && isWithin(record.validFrom, record.validTo, today),
    location: latitude === null || longitude === null ? null : { latitude, longitude, geofenceRadiusMeters },
    zones: zones.toSorted((a, b) => a.code.localeCompare(b.code)).map(({ id, code, name, status, maxSimultaneousContainers, observations }) => ({ id, code, name, status, maxSimultaneousContainers, observations })),
  };
}

/** Orden de todas las listas (F-01 y F-12 a F-14): código e id. */
function byCode(a: FillingSiteRecord, b: FillingSiteRecord): number {
  return a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
}

function establishmentOf(party: PartyRecord, establishmentId: string): EstablishmentRecord {
  return found(party.establishments.find((item) => item.id === establishmentId));
}

function sitesOf(context: MockContext, partyId: string): FillingSiteRecord[] {
  return [...context.store.fillingSites.values()].filter((site) => site.partyId === partyId);
}

/** F-01: los lugares del establecimiento (`404` si la Party o el establecimiento no existen o no son suyos). */
export function listFillingSites(context: MockContext, partyId: string, establishmentId: string, status: FillingSiteStatusFilter | null): readonly FillingSite[] {
  establishmentOf(findParty(context, partyId), establishmentId);
  const today = context.clock.today();
  return sitesOf(context, partyId)
    .filter((site) => site.establishmentId === establishmentId && (status === null || site.status === STATUS_OF_FILTER[status]))
    .toSorted(byCode)
    .map((site) => toFillingSite(site, today));
}

/** El lugar de la ruta, del establecimiento y de la Party de la ruta, o `404`. */
function siteOf(context: MockContext, party: PartyRecord, ref: FillingSiteRef): FillingSiteRecord {
  establishmentOf(party, ref.establishmentId);
  const site = context.store.fillingSites.get(ref.fillingSiteId);
  return found(site?.partyId === party.id && site.establishmentId === ref.establishmentId ? site : undefined);
}

function zoneOf(site: FillingSiteRecord, zoneId: string): FillingZoneRecord {
  return found(site.zones.find((zone) => zone.id === zoneId));
}

/** F-15: una zona del lugar. */
export function getFillingZone(context: MockContext, ref: FillingZoneRef): FillingZone {
  const zone = zoneOf(siteOf(context, findParty(context, ref.partyId), ref), ref.zoneId);
  return { id: zone.id, code: zone.code, name: zone.name, status: zone.status, maxSimultaneousContainers: zone.maxSimultaneousContainers, observations: zone.observations };
}

/** F-02. */
export function getFillingSite(context: MockContext, ref: FillingSiteRef): FillingSite {
  return toFillingSite(siteOf(context, findParty(context, ref.partyId), ref), context.clock.today());
}

export function listFillingSiteKinds(context: MockContext): readonly FillingSiteKind[] {
  return [...context.store.fillingSiteKinds.values()].toSorted((a, b) => a.code.localeCompare(b.code)).map((kind) => ({ ...kind }));
}

// --- Forma de los cuerpos (`400`) ---

type CheckedSite = Omit<FillingSiteInput, 'validFrom' | 'location' | 'acceptedDangerousGoodsCodes'> & {
  readonly acceptedDangerousGoodsCodes: readonly string[];
  readonly validFrom: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly geofenceRadiusMeters: number | null;
};

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Capacidad opcional de 1 a 99 (`validation.capacity_out_of_range`, como `mdm-api`). */
function optionalCapacity(value: number | null): number | null {
  if (value === null) return null;
  if (!Number.isInteger(value) || value < FILLING_CAPACITY_MIN || value > FILLING_CAPACITY_MAX) invalid('maxSimultaneousContainers', 'validation.capacity_out_of_range');
  return value;
}

/** ¿Cabe en `decimal(9,6)`: seis decimales como máximo? */
function hasSixDecimals(value: number): boolean {
  return Number(value.toFixed(6)) === value;
}

/**
 * Ubicación completa o ausente (`INV-PTY-24`), como `mdm-api`: un eje sin el otro es `validation.location_incomplete`; un
 * eje fuera de rango o con más de seis decimales, o un radio fuera de 10..5000, `validation.location_invalid`. Ambos en
 * el campo `location`.
 */
function checkLocation(location: FillingSiteInput['location']): Pick<CheckedSite, 'latitude' | 'longitude' | 'geofenceRadiusMeters'> {
  if (location === null) return { latitude: null, longitude: null, geofenceRadiusMeters: null };
  // Aserción justificada: el cuerpo llega de fuera; un objeto a medias no cumple el tipo aunque el compilador lo crea.
  const raw = location as Partial<Record<keyof typeof location, unknown>>;
  if (!isNumber(raw.latitude) || !isNumber(raw.longitude)) return invalid('location', 'validation.location_incomplete');
  const radius = raw.geofenceRadiusMeters ?? null;
  if (!axesInRange(raw.latitude, raw.longitude) || !isRadius(radius)) invalid('location', 'validation.location_invalid');
  return { latitude: raw.latitude, longitude: raw.longitude, geofenceRadiusMeters: isNumber(radius) ? radius : null };
}

function axesInRange(latitude: number, longitude: number): boolean {
  return isValidLatitude(latitude) && isValidLongitude(longitude) && hasSixDecimals(latitude) && hasSixDecimals(longitude);
}

function isRadius(radius: unknown): boolean {
  return radius === null || (isNumber(radius) && Number.isInteger(radius) && radius >= GEOFENCE_RADIUS_MIN && radius <= GEOFENCE_RADIUS_MAX);
}

/** Los que caben en una petición (contrato). */
const MAX_DANGEROUS_GOODS_CODES = 100;

/**
 * Forma de los IMO admitidos (`400`): ausente es la lista vacía; cada elemento, un texto. Recortados, sin repetir y por
 * código (§5.10). Que existan y estén activos lo decide `checkDangerousGoods` (`422`).
 */
function dangerousGoodsCodesOf(codes: FillingSiteInput['acceptedDangerousGoodsCodes']): readonly string[] {
  if (codes === undefined) return [];
  // Aserción justificada: el cuerpo llega de fuera; el tipo no garantiza que sea una lista de textos.
  const raw = codes as unknown;
  if (!Array.isArray(raw) || raw.length > MAX_DANGEROUS_GOODS_CODES || raw.some((code) => typeof code !== 'string' || code.trim() === '')) return invalid('acceptedDangerousGoodsCodes', 'validation.accepted_dangerous_goods_codes_invalid');
  return [...new Set(raw.map((code: string) => code.trim()))].toSorted((a, b) => a.localeCompare(b));
}

function checkSiteShape(input: FillingSiteInput, today: string): CheckedSite {
  const name = requireText('name', input.name, FILLING_SITE_NAME_MAX, 'name');
  const kindCode = requireText('kindCode', input.kindCode, 50, 'kind_code');
  const validFrom = requireDate('validFrom', input.validFrom, today);
  const validTo = optionalDate('validTo', input.validTo);
  requireOrderedValidity(validFrom, validTo);
  return {
    name,
    kindCode,
    validFrom,
    validTo,
    ...checkLocation(input.location),
    ...(input.locationId === undefined ? {} : { locationId: input.locationId }),
    accessReference: optionalText('accessReference', input.accessReference, FILLING_SITE_ACCESS_REFERENCE_MAX, 'access_reference'),
    maxSimultaneousContainers: optionalCapacity(input.maxSimultaneousContainers),
    acceptsReefer: input.acceptsReefer,
    acceptsDangerousGoods: input.acceptsDangerousGoods,
    scheduleNotes: optionalText('scheduleNotes', input.scheduleNotes, FILLING_SITE_SCHEDULE_NOTES_MAX, 'schedule_notes'),
    observations: optionalText('observations', input.observations, FILLING_SITE_OBSERVATIONS_MAX, 'observations'),
    // El último, como en `mdm-api`: los demás campos dicen antes su error.
    acceptedDangerousGoodsCodes: dangerousGoodsCodesOf(input.acceptedDangerousGoodsCodes),
  };
}

function checkZoneShape(input: FillingZoneInput): FillingZoneInput {
  return {
    name: requireText('name', input.name, FILLING_ZONE_NAME_MAX, 'name'),
    maxSimultaneousContainers: optionalCapacity(input.maxSimultaneousContainers),
    observations: optionalText('observations', input.observations, FILLING_ZONE_OBSERVATIONS_MAX, 'observations'),
  };
}

// --- Reglas con estado (`422`, `409`) ---

/** `422`: tipo del catálogo y activo. Uno desactivado se conserva en el lugar que ya lo tiene. */
function checkKind(context: MockContext, kindCode: string, currentKindCode: string | null): void {
  const kind = context.store.fillingSiteKinds.get(kindCode);
  if (kind === undefined || (!kind.isActive && kindCode !== currentKindCode)) unprocessable('filling_site.kind_not_supported');
}

/**
 * `422` de los IMO admitidos (§5.10): sin la marca, la lista va vacía; cada código que se AÑADE existe y está activo. Uno
 * que el lugar ya tenía se conserva aunque se haya desactivado después (como el tipo de C-26).
 */
const FIELD = 'acceptedDangerousGoodsCodes';

function checkDangerousGoods(context: MockContext, input: CheckedSite, current: readonly string[]): void {
  if (!input.acceptsDangerousGoods && input.acceptedDangerousGoodsCodes.length > 0) unprocessableIn('filling_site.dangerous_goods_not_accepted', FIELD);
  for (const code of input.acceptedDangerousGoodsCodes.filter((item) => !current.includes(item))) {
    const division = context.store.dangerousGoodsDivisions.get(code);
    if (division === undefined) unprocessableIn('filling_site.dangerous_goods_unknown', FIELD);
    if (division.status !== 'Active') unprocessableIn('filling_site.dangerous_goods_inactive', FIELD);
  }
}

/** `422` `INV-PTY-26`: ninguna zona supera la capacidad del lugar, si el lugar la declara. */
function checkZoneCapacities(siteCapacity: number | null, zones: ReadonlyArray<Pick<FillingZoneRecord, 'maxSimultaneousContainers'>>): void {
  if (siteCapacity === null) return;
  if (zones.some((zone) => zone.maxSimultaneousContainers !== null && zone.maxSimultaneousContainers > siteCapacity)) unprocessable('filling_zone.capacity_exceeds_site');
}

/** Una ubicación inactiva la conserva el lugar que ya la tenía. */
function checkRegisteredLocation(context: MockContext, input: CheckedSite, current: string | null): void {
  const locationId = input.locationId ?? null;
  if (locationId === null || locationId === current) return;
  const location = context.store.siteLocations.get(locationId);
  if (location === undefined) return unprocessable('filling_site.location_not_found');
  if (!isUsable(location, context.clock.today())) unprocessable('filling_site.location_not_usable');
}

function assertOpen(establishment: EstablishmentRecord): void {
  if (establishment.isClosed) conflict('filling_site.establishment_closed');
}

function assertNotClosed(site: FillingSiteRecord): void {
  if (site.status === 'Closed') conflict('filling_site.closed');
}

function audit(context: MockContext) {
  return { updatedAt: context.clock.now(), updatedBy: context.actor };
}

/** F-03: exige la Party `Active` (§6.2) y el establecimiento abierto (`INV-PTY-20`); código único en la Party (`INV-PTY-21`). */
export function openFillingSite(context: MockContext, { partyId, establishmentId }: Omit<FillingSiteRef, 'fillingSiteId'>, request: OpenFillingSiteRequest, ifMatch: number): CreatedResponse {
  const code = normalizeFillingCode(requireText('code', request.code, FILLING_SITE_CODE_MAX, 'code'));
  const input = checkSiteShape(request, context.clock.today());
  const id = context.store.newId();
  const { version } = writeParty(context, partyId, ifMatch, {
    locate: (party) => establishmentOf(party, establishmentId),
    validate: () => {
      checkKind(context, input.kindCode, null);
      checkDangerousGoods(context, input, []);
      checkRegisteredLocation(context, input, null);
    },
    apply: (party) => {
      assertActive(party);
      assertOpen(establishmentOf(party, establishmentId));
      if (sitesOf(context, partyId).some((site) => site.code === code)) conflict('filling_site.code_not_unique');
      const now = context.clock.now();
      context.store.fillingSites.set(id, {
        id,
        partyId,
        establishmentId,
        code,
        ...input,
        status: 'Active',
        closedAt: null,
        closedBy: null,
        zones: [],
        createdAt: now,
        createdBy: context.actor,
        updatedAt: null,
        updatedBy: null,
      });
    },
  });
  return { id, version };
}

/** F-04: reemplaza lo editable; el código y el establecimiento no cambian. Con la Party suspendida, sí (§6.2). */
export function changeFillingSite(context: MockContext, ref: FillingSiteRef, request: FillingSiteInput, ifMatch: number): WriteResult {
  const input = checkSiteShape(request, context.clock.today());
  return writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => siteOf(context, party, ref),
    validate: (party) => {
      const site = siteOf(context, party, ref);
      checkKind(context, input.kindCode, site.kindCode);
      checkDangerousGoods(context, input, site.acceptedDangerousGoodsCodes);
      checkRegisteredLocation(context, input, site.locationId ?? null);
      checkZoneCapacities(input.maxSimultaneousContainers, site.zones.filter((zone) => zone.status === 'Active'));
    },
    apply: (party) => {
      const site = siteOf(context, party, ref);
      assertNotClosed(site);
      Object.assign(site, input, audit(context));
    },
  });
}

/** F-05 (reversible). */
export function deactivateFillingSite(context: MockContext, ref: FillingSiteRef, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  return writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => siteOf(context, party, ref),
    apply: (party) => {
      const site = siteOf(context, party, ref);
      assertNotClosed(site);
      if (site.status === 'Inactive') conflict('filling_site.already_inactive');
      Object.assign(site, { status: 'Inactive' }, audit(context));
    },
  });
}

/** F-06: exige la Party `Active` y el establecimiento abierto (`INV-PTY-20`). */
export function reactivateFillingSite(context: MockContext, ref: FillingSiteRef, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  return writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => siteOf(context, party, ref),
    apply: (party) => {
      const site = siteOf(context, party, ref);
      assertActive(party);
      assertNotClosed(site);
      assertOpen(establishmentOf(party, ref.establishmentId));
      if (site.status === 'Active') conflict('filling_site.already_active');
      Object.assign(site, { status: 'Active' }, audit(context));
    },
  });
}

/** Cierra el lugar (terminal) y desactiva sus zonas, en la misma escritura (`INV-PTY-22`, `INV-PTY-23`). */
function closeSite(context: MockContext, site: FillingSiteRecord, now: string): void {
  Object.assign(site, { status: 'Closed', closedAt: now, closedBy: context.actor, updatedAt: now, updatedBy: context.actor });
  for (const zone of site.zones) {
    if (zone.status === 'Active') Object.assign(zone, { status: 'Inactive', updatedAt: now, updatedBy: context.actor });
  }
}

/** F-07: cierra (terminal). El código no se reutiliza. */
export function closeFillingSite(context: MockContext, ref: FillingSiteRef, ifMatch: number): WriteResult {
  return writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => siteOf(context, party, ref),
    apply: (party) => {
      const site = siteOf(context, party, ref);
      assertNotClosed(site);
      closeSite(context, site, context.clock.now());
    },
  });
}

/** `INV-PTY-22`: al cerrar un establecimiento se cierran sus lugares no cerrados (lo llama P-22, dentro de su escritura). */
export function closeSitesOfEstablishment(context: MockContext, partyId: string, establishmentId: string, now: string): void {
  for (const site of sitesOf(context, partyId)) {
    if (site.establishmentId === establishmentId && site.status !== 'Closed') closeSite(context, site, now);
  }
}

/** F-08: exige la Party `Active` y el lugar no cerrado; código único en el lugar (`INV-PTY-25`). */
export function addFillingZone(context: MockContext, ref: FillingSiteRef, request: AddFillingZoneRequest, ifMatch: number): CreatedResponse {
  const code = normalizeFillingCode(requireText('code', request.code, FILLING_ZONE_CODE_MAX, 'code'));
  const input = checkZoneShape(request);
  const id = context.store.newId();
  const { version } = writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => siteOf(context, party, ref),
    validate: (party) => checkZoneCapacities(siteOf(context, party, ref).maxSimultaneousContainers, [input]),
    apply: (party) => {
      const site = siteOf(context, party, ref);
      assertActive(party);
      assertNotClosed(site);
      if (site.zones.some((zone) => zone.code === code)) conflict('filling_zone.code_not_unique');
      site.zones.push({ id, code, ...input, status: 'Active', createdAt: context.clock.now(), createdBy: context.actor, updatedAt: null, updatedBy: null });
    },
  });
  return { id, version };
}

/** F-09: nombre, capacidad y observaciones. */
export function changeFillingZone(context: MockContext, ref: FillingZoneRef, request: FillingZoneInput, ifMatch: number): WriteResult {
  const input = checkZoneShape(request);
  return writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => zoneOf(siteOf(context, party, ref), ref.zoneId),
    validate: (party) => checkZoneCapacities(siteOf(context, party, ref).maxSimultaneousContainers, [input]),
    apply: (party) => {
      const site = siteOf(context, party, ref);
      assertNotClosed(site);
      Object.assign(zoneOf(site, ref.zoneId), input, audit(context));
    },
  });
}

/** F-10 y F-11: `Active` ⇄ `Inactive`; nada con el lugar cerrado. Reactivar exige la Party `Active` y que la zona vuelva a caber (`INV-PTY-26`). */
export function setFillingZoneActive(context: MockContext, ref: FillingZoneRef, active: boolean, ifMatch: number): WriteResult {
  return writeParty(context, ref.partyId, ifMatch, {
    locate: (party) => zoneOf(siteOf(context, party, ref), ref.zoneId),
    validate: (party) => {
      const site = siteOf(context, party, ref);
      if (active) checkZoneCapacities(site.maxSimultaneousContainers, [zoneOf(site, ref.zoneId)]);
    },
    apply: (party) => {
      const site = siteOf(context, party, ref);
      if (active) assertActive(party);
      assertNotClosed(site);
      const zone = zoneOf(site, ref.zoneId);
      if (active && zone.status === 'Active') conflict('filling_zone.already_active');
      if (!active && zone.status === 'Inactive') conflict('filling_zone.already_inactive');
      Object.assign(zone, { status: active ? 'Active' : 'Inactive' }, audit(context));
    },
  });
}

// --- Consultas transversales (F-12 a F-14) ---

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * F-12: exige `partyId` o `code` (`422` con el filtro mínimo, ADR-0283). Con `partyId`, el código es exacto (0 o 1,
 * `INV-PTY-21`); con solo `code`, por prefijo en toda la suite.
 */
export function searchFillingSites(context: MockContext, query: FillingSiteQuery): FillingSitePage {
  if (query.partyId === null && (query.code === null || query.code.trim() === '')) filterRequired(['partyId', 'code']);
  const code = query.code === null ? null : normalizeFillingCode(requireText('code', query.code, FILLING_SITE_CODE_MAX, 'code'));
  const matchesCode = (site: FillingSiteRecord): boolean => code === null || (query.partyId === null ? site.code.startsWith(code) : site.code === code);
  const today = context.clock.today();
  const all = [...context.store.fillingSites.values()]
    .filter((site) => (query.partyId === null || site.partyId === query.partyId) && matchesCode(site))
    .filter((site) => (query.establishmentId === null || site.establishmentId === query.establishmentId) && (query.status === null || site.status === STATUS_OF_FILTER[query.status]))
    .toSorted(byCode);
  const page = cursorPage(all, query, { partyId: query.partyId, code, establishmentId: query.establishmentId, status: query.status });
  return { ...page, items: page.items.map((site) => toFillingSite(site, today)) };
}

/** F-13: de 1 a 50 ids (`400` `validation.failed` con `ids`); los que no existen se omiten. */
export function getFillingSitesBatch(context: MockContext, ids: readonly string[]): FillingSiteBatch {
  if (ids.length === 0) invalid('ids', 'validation.ids_required');
  if (ids.length > FILLING_SITE_BATCH_MAX) invalid('ids', 'validation.too_many_ids');
  if (ids.some((id) => !UUID.test(id))) invalid('ids', 'validation.ids_invalid');
  const today = context.clock.today();
  const unique = [...new Set(ids)];
  return {
    items: unique
      .flatMap((id) => context.store.fillingSites.get(id) ?? [])
      .toSorted(byCode)
      .map((site) => toFillingSite(site, today)),
  };
}

/** ¿`placeId` es el lugar `start` o uno de sus antecesores? */
function isUnder(context: MockContext, start: GeoPlaceRecord, placeId: string): boolean {
  const visited = new Set<string>();
  for (let current: GeoPlaceRecord | undefined = start; current !== undefined && !visited.has(current.id); current = current.parentId === null ? undefined : context.store.geoPlaces.get(current.parentId)) {
    if (current.id === placeId) return true;
    visited.add(current.id);
  }
  return false;
}

/** F-14: lugares cuyo establecimiento está en `placeId` o en sus descendientes; `404` si el lugar no existe. */
export function listFillingSitesByPlace(context: MockContext, placeId: string, query: FillingSiteByPlaceQuery): FillingSitePage {
  if (!context.store.geoPlaces.has(placeId)) notFound();
  const today = context.clock.today();
  const inPlace = (site: FillingSiteRecord): boolean => {
    const geoPlaceId = context.store.parties.get(site.partyId)?.establishments.find((item) => item.id === site.establishmentId)?.address.geoPlaceId ?? null;
    const place = geoPlaceId === null ? undefined : context.store.geoPlaces.get(geoPlaceId);
    return place !== undefined && isUnder(context, place, placeId);
  };
  const all = [...context.store.fillingSites.values()].filter(inPlace).toSorted(byCode);
  const page = cursorPage(all, query, { placeId });
  return { ...page, items: page.items.map((site) => toFillingSite(site, today)) };
}
