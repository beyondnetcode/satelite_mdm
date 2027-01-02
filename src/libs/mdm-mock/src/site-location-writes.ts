import {
  DUPLICATE_REASONS,
  LOCATION_IDENTIFIER_MAX,
  LOCATION_PRECISIONS,
  LOCATION_SCHEMES,
  GEO_POINT_SOURCES,
  SITE_LOCATION_NAME_MAX,
  isValidGln,
  isValidLatitude,
  isValidLongitude,
  normalizeCode,
  type AddLocationIdentifierRequest,
  type CreatedResponse,
  type DuplicateReason,
  type EndValidityRequest,
  type GeoPoint,
  type GeoPointInput,
  type LocationIdentifierRef,
  type PointLicense,
  type ReasonRequest,
  type RegisterSiteLocationRequest,
  type SimilarLocations,
  type SimilarLocationQuery,
  type SiteLocation,
  type SiteLocationInput,
  type SiteLocationPage,
  type SiteLocationQuery,
  type SiteLocationStatus,
  type SiteLocationUse,
  type WriteResult,
} from '@mdm/contracts';
import { isCountryActive, resolveAddress, toAddress, addressGeoPlace, type AddressRecord } from './address-places.ts';
import { isWithin } from './clock.ts';
import { checkReason, found, optionalDate, optionalText, requireCountry, requireDate, requireOrderedValidity, requireText, type MockContext } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';
import { hasText, requireAnyFilter } from './listing-rules.ts';
import { fold } from './port-institution-writes.ts';
import { SIMULATED_POINTS, SITE_LOCATION_TYPES } from './site-location-seed.ts';
import type { EstablishmentRecord, LocationIdentifierRecord, PartyRecord, SiteLocationRecord } from './store.ts';

/*
 * Ubicaciones del tenant (API-MDM-007, LO-01 a LO-12) con las reglas de `mdm-api`: el país no cambia, la dirección se corrige pero no
 * se quita, y una ubicación inactiva conserva los usos que tiene.
 */

const FILTERS = ['search', 'locationTypeCode', 'countryCode', 'geoPlaceId', 'status', 'scheme'] as const;
/** Unos cien metros. */
const NEAR_DEGREES = 0.001;
const MAX_CANDIDATES = 10;

export function isUsable(record: SiteLocationRecord, today: string): boolean {
  return record.status === 'Active' && isWithin(record.validFrom, record.validTo, today);
}

function view(context: MockContext, record: SiteLocationRecord): SiteLocation {
  const { store, clock } = context;
  const today = clock.today();
  const address = record.address === null ? null : toAddress(store.geoPlaces, record.address);
  const parent = store.siteLocations.get(record.parentLocationId ?? '');
  return {
    ...record,
    geoPlace: addressGeoPlace(store.geoPlaces, record.geoPlaceId),
    address:
      address === null
        ? null
        : {
            line1: address.line1,
            line2: address.line2,
            localityText: address.localityText,
            administrativeAreaText: address.administrativeAreaText,
            postalCode: address.postalCode,
            reference: address.reference,
            formattedLines: address.formattedLines,
          },
    point: record.point === null ? null : { ...record.point },
    parent: parent === undefined ? null : { id: parent.id, code: parent.code, name: parent.name },
    isUsable: isUsable(record, today),
    identifiers: record.identifiers.map((item) => ({ ...item, isCurrent: isWithin(item.validFrom, item.validTo, today) })),
  };
}

const recordOf = (context: MockContext, locationId: string): SiteLocationRecord => found(context.store.siteLocations.get(locationId));

/** LO-03. */
export function getSiteLocation(context: MockContext, locationId: string): SiteLocation {
  return view(context, recordOf(context, locationId));
}

function matchesText(record: SiteLocationRecord, search: string): boolean {
  const needle = fold(search.trim());
  const values = [record.code, record.name, record.address?.line1 ?? '', ...record.identifiers.map((item) => item.value)];
  return values.some((value) => fold(value).includes(needle));
}

/** LO-01. */
export function listSiteLocations(context: MockContext, query: SiteLocationQuery): SiteLocationPage {
  const { search, locationTypeCode, countryCode, geoPlaceId, status, identifier } = query;
  requireAnyFilter(FILTERS, [hasText(search), locationTypeCode !== null, countryCode !== null, geoPlaceId !== null, status !== null, identifier !== null]);
  const today = context.clock.today();
  const conditions: ReadonlyArray<(record: SiteLocationRecord) => boolean> = [
    (record) => search === null || matchesText(record, search),
    (record) => locationTypeCode === null || record.locationTypeCode === locationTypeCode,
    (record) => countryCode === null || record.countryCode === countryCode,
    (record) => geoPlaceId === null || record.geoPlaceId === geoPlaceId,
    (record) => status === null || record.status === status,
    (record) => identifier === null || record.identifiers.some((item) => item.scheme === identifier.scheme && item.value === identifier.value.trim() && isWithin(item.validFrom, item.validTo, today)),
  ];
  const all = [...context.store.siteLocations.values()].filter((record) => conditions.every((condition) => condition(record))).toSorted((a, b) => a.code.localeCompare(b.code));
  const page = cursorPage(all, query, { search, locationTypeCode, countryCode, geoPlaceId, status, identifier });
  return { ...page, items: page.items.map((record) => view(context, record)) };
}

function usesOf(context: MockContext, locationId: string): ReadonlyArray<{ readonly party: PartyRecord; readonly establishment: EstablishmentRecord }> {
  return [...context.store.parties.values()].flatMap((party) => party.establishments.filter((item) => item.locationId === locationId).map((establishment) => ({ party, establishment })));
}

/** LO-09. */
export function listUses(context: MockContext, locationId: string): { readonly items: readonly SiteLocationUse[] } {
  recordOf(context, locationId);
  const useOf = (kind: SiteLocationUse['kind'], party: PartyRecord, { id, code, name, isActive }: Pick<SiteLocationUse, 'id' | 'code' | 'name' | 'isActive'>): SiteLocationUse => ({
    kind, id, code, name, isActive, partyId: party.id, partyCode: party.code, partyLegalName: party.legalName,
  });
  const establishments = usesOf(context, locationId).map(({ party, establishment }) => useOf('ESTABLISHMENT', party, establishment));
  const fillingSites = [...context.store.fillingSites.values()].flatMap((site) => {
    const party = site.locationId === locationId ? context.store.parties.get(site.partyId) : undefined;
    return party === undefined ? [] : [useOf('FILLING_SITE', party, { ...site, isActive: site.status === 'Active' })];
  });
  // Por socio, tipo y código, como `mdm-api`.
  return { items: [...establishments, ...fillingSites].toSorted((a, b) => a.partyCode.localeCompare(b.partyCode) || a.kind.localeCompare(b.kind) || a.code.localeCompare(b.code)) };
}

function reasonsOf(record: SiteLocationRecord, { name, line1, geoPlaceId, point }: SimilarLocationQuery): readonly DuplicateReason[] {
  const near = point !== null && record.point !== null && Math.abs(record.point.latitude - point.latitude) <= NEAR_DEGREES && Math.abs(record.point.longitude - point.longitude) <= NEAR_DEGREES;
  const matches: Readonly<Record<DuplicateReason, boolean>> = {
    NAME: name !== null && fold(record.name) === fold(name.trim()),
    ADDRESS: line1 !== null && record.geoPlaceId === geoPlaceId && fold(record.address?.line1 ?? '') === fold(line1.trim()),
    POINT: near,
  };
  return DUPLICATE_REASONS.filter((reason) => matches[reason]);
}

/** Distancia plana al cuadrado, que basta para ordenar; infinita si alguna no tiene punto. */
function distanceOf(record: SiteLocationRecord, point: SimilarLocationQuery['point']): number {
  if (point === null || record.point === null) return Number.POSITIVE_INFINITY;
  const north = record.point.latitude - point.latitude;
  const east = (record.point.longitude - point.longitude) * Math.cos((point.latitude * Math.PI) / 180);
  return north * north + east * east;
}

/** LO-10, en el orden de `mdm-api`: más coincidencias, mismo nombre, misma dirección, más cerca y, si siguen iguales, por código. */
export function findSimilar(context: MockContext, query: SimilarLocationQuery): SimilarLocations {
  requireCountry('countryCode', query.countryCode);
  if (query.name === null && query.line1 === null && query.point === null) invalid('name', 'validation.duplicate_filter_required');
  const found = [...context.store.siteLocations.values()]
    .filter((record) => record.countryCode === query.countryCode && record.id !== query.excludeId)
    .map((record) => ({ record, matchedBy: reasonsOf(record, query), distance: distanceOf(record, query.point) }))
    .filter(({ matchedBy }) => matchedBy.length > 0)
    .toSorted(
      (a, b) =>
        b.matchedBy.length - a.matchedBy.length ||
        Number(b.matchedBy.includes('NAME')) - Number(a.matchedBy.includes('NAME')) ||
        Number(b.matchedBy.includes('ADDRESS')) - Number(a.matchedBy.includes('ADDRESS')) ||
        (a.distance === b.distance ? 0 : a.distance - b.distance) ||
        a.record.code.localeCompare(b.record.code),
    );
  return {
    items: found.slice(0, MAX_CANDIDATES).map(({ record, matchedBy }) => ({ location: view(context, record), matchedBy })),
    hasMore: found.length > MAX_CANDIDATES,
  };
}

// --- Forma (`400`) ---

/** Un punto geocodificado dice de qué fuente es; los demás no la llevan. */
function checkPointSource({ source, sourceCode }: GeoPointInput): PointLicense | null {
  if (!GEO_POINT_SOURCES.includes(source)) invalid('point.source', 'validation.point_source_invalid');
  if (source !== 'Geocoded') return sourceCode === null ? null : invalid('point.sourceCode', 'validation.point_source_code_not_allowed');
  if (sourceCode === null) return invalid('point.sourceCode', 'validation.point_source_code_required');
  return sourceCode === SIMULATED_POINTS.sourceCode ? SIMULATED_POINTS : unprocessable('location.point_source_not_storable');
}

function checkPoint(context: MockContext, point: SiteLocationInput['point']): GeoPoint | null {
  if (point === null) return null;
  if (!isValidLatitude(point.latitude)) invalid('point.latitude', 'validation.latitude_invalid');
  if (!isValidLongitude(point.longitude)) invalid('point.longitude', 'validation.longitude_invalid');
  if (point.elevationMeters !== null && (point.elevationMeters < -500 || point.elevationMeters > 9000)) invalid('point.elevationMeters', 'validation.elevation_invalid');
  if (!LOCATION_PRECISIONS.includes(point.precision)) invalid('point.precision', 'validation.point_precision_invalid');
  return { ...point, license: checkPointSource(point), capturedAt: point.capturedAt ?? context.clock.now() };
}

type Checked = SiteLocationInput & { readonly validFrom: string; readonly point: GeoPoint | null };

function checkShape(context: MockContext, input: SiteLocationInput): Checked {
  const name = requireText('name', input.name, SITE_LOCATION_NAME_MAX, 'name');
  const locationTypeCode = requireText('locationTypeCode', input.locationTypeCode, 50, 'location_type_code');
  const countryCode = requireCountry('countryCode', input.countryCode);
  const validFrom = requireDate('validFrom', input.validFrom, context.clock.today());
  const validTo = optionalDate('validTo', input.validTo);
  requireOrderedValidity(validFrom, validTo);
  const point = checkPoint(context, input.point);
  if (input.geoPlaceId === null && input.address === null && point === null) invalid('address', 'validation.location_position_required');
  return { ...input, name, locationTypeCode, countryCode, validFrom, validTo, point, address: checkLines(input.address) };
}

function checkLines(address: SiteLocationInput['address']): SiteLocationInput['address'] {
  if (address === null) return null;
  return {
    line1: requireText('address.line1', address.line1, 200, 'address_line1'),
    line2: optionalText('address.line2', address.line2, 200, 'address_line2'),
    localityText: optionalText('address.localityText', address.localityText, 100, 'locality_text'),
    administrativeAreaText: optionalText('address.administrativeAreaText', address.administrativeAreaText, 100, 'administrative_area_text'),
    postalCode: optionalText('address.postalCode', address.postalCode, 20, 'postal_code'),
    reference: optionalText('address.reference', address.reference, 200, 'reference'),
  };
}

// --- Reglas (`422`) ---

function checkType(code: string, current: SiteLocationRecord | null): void {
  if (code !== current?.locationTypeCode && !SITE_LOCATION_TYPES.some((type) => type.code === code && type.isActive)) unprocessable('location.type_unknown');
}

/** Otro país es otro sitio, y hay usos que necesitan la dirección. */
function checkKept(input: Checked, current: SiteLocationRecord | null): void {
  if (current === null) return;
  if (current.countryCode !== input.countryCode) unprocessable('location.country_immutable');
  if (current.address !== null && input.address === null) unprocessable('location.address_cannot_be_removed');
}

/** Sin dirección, el lugar puede ser de cualquier nivel. */
function checkTerritory(context: MockContext, input: Checked, current: SiteLocationRecord | null): void {
  if (current !== null && current.geoPlaceId === input.geoPlaceId) return;
  if (!isCountryActive(context, input.countryCode)) unprocessable('address.country_unknown');
  if (input.geoPlaceId === null) return;
  const place = context.store.geoPlaces.get(input.geoPlaceId);
  if (place === undefined) return unprocessable('address.geo_place.not_found');
  if (place.status !== 'Active') unprocessable('address.geo_place.not_active');
  if (place.countryCode !== input.countryCode) unprocessable('address.geo_place.country_mismatch');
}

function addressOf(context: MockContext, input: Checked, current: SiteLocationRecord | null): AddressRecord | null {
  if (input.address === null) {
    checkTerritory(context, input, current);
    return null;
  }
  const before = current?.address ?? null;
  return resolveAddress(
    context,
    { ...input.address, countryCode: input.countryCode, geoPlaceId: input.geoPlaceId, ubigeo: null, department: null, province: null, district: null },
    { creating: before === null, current: before },
  );
}

function checkParent(context: MockContext, parentId: string | null, current: SiteLocationRecord | null): void {
  if (parentId === null) return;
  if (parentId === current?.id) unprocessable('location.parent_cycle');
  const { siteLocations } = context.store;
  if (!siteLocations.has(parentId)) unprocessable('location.parent_not_found');
  for (let above = siteLocations.get(parentId); above !== undefined; above = siteLocations.get(above.parentLocationId ?? '')) {
    if (above.id === current?.id) unprocessable('location.parent_cycle');
  }
}

/** Los datos que se guardan, ya con las reglas del servidor. */
function dataOf(context: MockContext, input: Checked, current: SiteLocationRecord | null) {
  checkKept(input, current);
  checkType(input.locationTypeCode, current);
  const address = addressOf(context, input, current);
  checkParent(context, input.parentLocationId, current);
  const { name, locationTypeCode, geoPlaceId, point, parentLocationId, validFrom, validTo } = input;
  return { name, locationTypeCode, geoPlaceId, point, parentLocationId, validFrom, validTo, address };
}

/** Cuándo se le puso su lugar: ahora si cambia; si no, lo que ya se sabía (G-814). */
function placedAt(context: MockContext, geoPlaceId: string | null, current: string | null): Pick<SiteLocationRecord, 'placedAt'> {
  if (geoPlaceId === current) return {};
  return { placedAt: geoPlaceId === null ? null : context.clock.now() };
}

function touch(context: MockContext, record: SiteLocationRecord): WriteResult {
  Object.assign(record, { version: record.version + 1, updatedAt: context.clock.now(), updatedBy: context.actor });
  return { version: record.version };
}

/** El registro de la ruta con la versión esperada: `404` y después `412`. */
function editable(context: MockContext, locationId: string, ifMatch: number): SiteLocationRecord {
  const record = recordOf(context, locationId);
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

/** LO-02. */
export function registerSiteLocation(context: MockContext, request: RegisterSiteLocationRequest): CreatedResponse {
  const code = normalizeCode(requireText('code', request.code, 100, 'code'));
  const input = checkShape(context, request);
  const data = dataOf(context, input, null);
  if ([...context.store.siteLocations.values()].some((item) => item.code === code)) conflict('location.code_not_unique');
  const id = context.store.newId();
  context.store.siteLocations.set(id, {
    id,
    code,
    countryCode: input.countryCode,
    ...data,
    ...placedAt(context, data.geoPlaceId, null),
    status: 'Active',
    version: 1,
    identifiers: [],
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { id, version: 1 };
}

/** Lo que influye en un punto geocodificado: ni la segunda línea ni la referencia. Sin dirección no hay con qué comparar. */
function geocodedAddressOf({ address, geoPlaceId }: Pick<SiteLocationRecord, 'address' | 'geoPlaceId'>): string | null {
  if (address === null) return null;
  // Con lugar, los textos salen de él.
  const texts = geoPlaceId === null ? [address.district, address.department] : [];
  return JSON.stringify([geoPlaceId, address.line1, address.postalCode, ...texts]);
}

/** ¿Es el punto geocodificado que ya estaba, devuelto sin volver a tomarlo? */
function repeatsPoint(point: GeoPoint | null, saved: GeoPoint | null): boolean {
  if (point?.source !== 'Geocoded' || saved === null) return false;
  const same = point.latitude === saved.latitude && point.longitude === saved.longitude && point.sourceCode === saved.sourceCode;
  return same && Date.parse(point.capturedAt) <= Date.parse(saved.capturedAt);
}

/** El punto que se geocodificó para la dirección anterior no vale para la nueva (0.5.0, G-766). */
function keptPointOf(data: Pick<SiteLocationRecord, 'address' | 'geoPlaceId' | 'point'>, record: SiteLocationRecord): GeoPoint | null {
  const address = geocodedAddressOf(data);
  return address !== null && address !== geocodedAddressOf(record) && repeatsPoint(data.point, record.point) ? null : data.point;
}

/** LO-04: la corrección llega a todos los que la usan. */
export function changeSiteLocation(context: MockContext, locationId: string, request: SiteLocationInput, ifMatch: number): WriteResult {
  const input = checkShape(context, request);
  const record = editable(context, locationId, ifMatch);
  const data = dataOf(context, input, record);
  Object.assign(record, { ...data, ...placedAt(context, data.geoPlaceId, record.geoPlaceId), point: keptPointOf(data, record) });
  for (const { establishment } of usesOf(context, locationId)) if (data.address !== null) establishment.address = { ...data.address };
  return touch(context, record);
}

/** LO-05 y LO-06. */
export function switchSiteLocation(context: MockContext, target: { readonly locationId: string; readonly status: SiteLocationStatus }, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const record = editable(context, target.locationId, ifMatch);
  if (record.status === target.status) conflict(target.status === 'Active' ? 'location.already_active' : 'location.already_inactive');
  record.status = target.status;
  return touch(context, record);
}

function checkIdentifier(request: AddLocationIdentifierRequest): string {
  if (!LOCATION_SCHEMES.includes(request.scheme)) invalid('scheme', 'validation.location_scheme_invalid');
  const value = requireText('value', request.value, LOCATION_IDENTIFIER_MAX, 'identifier_value');
  if (request.scheme === 'ERP' && request.externalSystemId === null) invalid('externalSystemId', 'validation.external_system_required');
  if (request.scheme !== 'ERP' && request.externalSystemId !== null) invalid('externalSystemId', 'validation.external_system_not_allowed');
  if (request.scheme === 'GLN' && !isValidGln(value)) invalid('value', 'validation.gln_invalid');
  return value;
}

/** Coinciden en alguna fecha. */
function overlaps(a: Pick<LocationIdentifierRecord, 'validFrom' | 'validTo'>, b: Pick<LocationIdentifierRecord, 'validFrom' | 'validTo'>): boolean {
  return (a.validTo === null || a.validTo >= b.validFrom) && (b.validTo === null || b.validTo >= a.validFrom);
}

/** El código `ERP` es de un sistema del catálogo, activo y que admite referencias (0.4.0, G-751). */
function checkExternalSystem(context: MockContext, id: string): void {
  const system = [...context.store.externalSystems.values()].find((item) => item.id === id);
  if (system === undefined) unprocessable('external_reference.system_unknown');
  if (!system.isActive) unprocessable('external_reference.system_inactive');
  if (!system.acceptsReferences) unprocessable('external_reference.system_not_referenceable');
}

/** LO-07: el mismo código no vale para dos ubicaciones a la vez. */
export function addIdentifier(context: MockContext, locationId: string, request: AddLocationIdentifierRequest, ifMatch: number): CreatedResponse {
  const value = checkIdentifier(request);
  const validFrom = requireDate('validFrom', request.validFrom, context.clock.today());
  const validTo = optionalDate('validTo', request.validTo);
  requireOrderedValidity(validFrom, validTo);
  const record = editable(context, locationId, ifMatch);
  if (request.externalSystemId !== null) checkExternalSystem(context, request.externalSystemId);
  const added: LocationIdentifierRecord = { identifierId: context.store.newId(), scheme: request.scheme, value, externalSystemId: request.externalSystemId, validFrom, validTo };
  const taken = [...context.store.siteLocations.values()]
    .flatMap((item) => item.identifiers)
    .some((item) => item.scheme === added.scheme && item.value === value && item.externalSystemId === added.externalSystemId && overlaps(item, added));
  if (taken) conflict('location.identifier.duplicate');
  record.identifiers.push(added);
  return { id: added.identifierId, ...touch(context, record) };
}

/** LO-08. */
export function endIdentifier(context: MockContext, ref: LocationIdentifierRef, request: EndValidityRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  const identifier = found(recordOf(context, ref.locationId).identifiers.find((item) => item.identifierId === ref.identifierId));
  const validTo = requireDate('validTo', request.validTo, context.clock.today());
  requireOrderedValidity(identifier.validFrom, validTo);
  const record = editable(context, ref.locationId, ifMatch);
  if (identifier.validTo !== null) conflict('location.identifier.already_ended');
  identifier.validTo = validTo;
  return touch(context, record);
}
