import {
  LATITUDE_LIMIT,
  LONGITUDE_LIMIT,
  LOCATION_IDENTIFIER_MAX,
  SITE_LOCATION_NAME_MAX,
  isValidGln,
  normalizeCode,
  type AddLocationIdentifierRequest,
  type ExternalSystem,
  type GeoPointInput,
  type LocationPrecision,
  type PointLicense,
  type PointProposal,
  type PointProposalRequest,
  type RegisterSiteLocationRequest,
  type SimilarLocationQuery,
  type SiteLocation,
  type SiteLocationAddressInput,
  type SiteLocationInput,
} from '@mdm/contracts';
import { checkDate, checkText, type FieldIssue } from './field-rules.ts';
import { checkCoordinate, parseDecimal, type FillingIssue } from './filling-site-form.ts';

/**
 * Formularios de una ubicación (LO-02, LO-04) y de sus códigos (LO-07). Anticipan las reglas del contrato; el servidor decide
 * igualmente. Devuelven el problema, no el texto.
 */

/** El punto propuesto que la persona aceptó, con su licencia y la dirección para la que se pidió. */
export interface AcceptedPoint {
  readonly latitude: number;
  readonly longitude: number;
  readonly license: PointLicense;
  readonly addressKey: string;
}

export interface LocationDraft {
  readonly code: string;
  readonly name: string;
  readonly locationTypeCode: string;
  readonly countryCode: string;
  readonly ancestorIds: readonly string[];
  readonly geoPlaceId: string;
  readonly line1: string;
  readonly line2: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
  readonly reference: string;
  readonly latitude: string;
  readonly longitude: string;
  readonly precision: LocationPrecision;
  readonly accepted: AcceptedPoint | null;
  readonly parentLocationId: string;
  /** `''`: hoy. */
  readonly validFrom: string;
  /** `''`: sin término. */
  readonly validTo: string;
}

/** Campos con error, en el orden del formulario. */
export const LOCATION_FIELDS = ['code', 'name', 'locationTypeCode', 'countryCode', 'geoPlaceId', 'region', 'city', 'line1', 'line2', 'postalCode', 'reference', 'latitude', 'longitude', 'parentLocationId', 'validFrom', 'validTo'] as const;
export type LocationField = (typeof LOCATION_FIELDS)[number];

export type LocationIssue =
  | FieldIssue
  | FillingIssue
  /** Ni lugar, ni dirección, ni punto: no se sabe dónde está. */
  | { readonly kind: 'position_required' };

export interface LocationRules {
  readonly creating: boolean;
  /** El país declara escalera: una dirección necesita su lugar. */
  readonly countryHasLadder: boolean;
  /** La ubicación ya tiene dirección: se corrige, no se quita. */
  readonly hadAddress: boolean;
}

export function emptyLocationDraft(countryCode: string): LocationDraft {
  return {
    code: '',
    name: '',
    locationTypeCode: '',
    countryCode,
    ancestorIds: [],
    geoPlaceId: '',
    line1: '',
    line2: '',
    city: '',
    region: '',
    postalCode: '',
    reference: '',
    latitude: '',
    longitude: '',
    precision: 'Address',
    accepted: null,
    parentLocationId: '',
    validFrom: '',
    validTo: '',
  };
}

const NO_ADDRESS: Pick<LocationDraft, 'line1' | 'line2' | 'city' | 'region' | 'postalCode' | 'reference'> = { line1: '', line2: '', city: '', region: '', postalCode: '', reference: '' };

function addressTexts({ address }: SiteLocation): typeof NO_ADDRESS {
  if (address === null) return NO_ADDRESS;
  return {
    line1: address.line1,
    line2: address.line2 ?? '',
    city: address.localityText ?? '',
    region: address.administrativeAreaText ?? '',
    postalCode: address.postalCode ?? '',
    reference: address.reference ?? '',
  };
}

function pointTexts({ point }: SiteLocation): Pick<LocationDraft, 'latitude' | 'longitude' | 'precision'> {
  if (point === null) return { latitude: '', longitude: '', precision: 'Address' };
  return { latitude: String(point.latitude), longitude: String(point.longitude), precision: point.precision };
}

/** Un punto guardado que se geocodificó cuenta como aceptado para la dirección que tiene hoy. */
function acceptedOf({ point }: SiteLocation, addressKey: string): AcceptedPoint | null {
  if (!point?.license) return null;
  return { latitude: point.latitude, longitude: point.longitude, license: point.license, addressKey };
}

/** `ancestorIds`: los niveles superiores de su lugar, que da la ficha del lugar. */
export function draftFromLocation(location: SiteLocation, ancestorIds: readonly string[]): LocationDraft {
  const draft: LocationDraft = {
    code: location.code,
    name: location.name,
    locationTypeCode: location.locationTypeCode,
    countryCode: location.countryCode,
    ancestorIds,
    geoPlaceId: location.geoPlaceId ?? '',
    ...addressTexts(location),
    ...pointTexts(location),
    accepted: null,
    parentLocationId: location.parentLocationId ?? '',
    validFrom: location.validFrom,
    validTo: location.validTo ?? '',
  };
  return { ...draft, accepted: acceptedOf(location, addressKeyOf(draft)) };
}

export function isLocationDraftDirty(initial: LocationDraft, draft: LocationDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(draft);
}

const isBlank = (value: string): boolean => value.trim() === '';

/** ¿Se escribió alguna parte de la dirección? La ciudad y la región solas dicen dónde está, pero no son una dirección completa. */
function writesAddress(draft: LocationDraft): boolean {
  return [draft.line1, draft.line2, draft.city, draft.region, draft.postalCode, draft.reference].some((value) => !isBlank(value));
}

/** El lugar es obligatorio si hay dirección y el país tiene escalera. */
export function isLocationPlaceRequired(draft: LocationDraft, rules: Pick<LocationRules, 'countryHasLadder' | 'hadAddress'>): boolean {
  return rules.countryHasLadder && (rules.hadAddress || writesAddress(draft));
}

function line1Issue(draft: LocationDraft, rules: LocationRules): LocationIssue | null {
  const issue = checkText(draft.line1, { required: rules.hadAddress || writesAddress(draft), max: 200 });
  if (issue !== null) return issue;
  return !writesAddress(draft) && draft.geoPlaceId === '' && isBlank(draft.latitude) && isBlank(draft.longitude) ? { kind: 'position_required' } : null;
}

/** Los dos ejes van juntos. */
function axisIssue(value: string, other: string, limit: number): LocationIssue | null {
  return checkCoordinate(value, limit) ?? (isBlank(value) && !isBlank(other) ? { kind: 'pair_required' } : null);
}

export function validateLocationDraft(draft: LocationDraft, rules: LocationRules, today: string): Partial<Record<LocationField, LocationIssue>> {
  const optional = (value: string, max: number): FieldIssue | null => checkText(value, { required: false, max });
  const found: ReadonlyArray<readonly [LocationField, LocationIssue | null]> = [
    ['code', rules.creating ? checkText(draft.code, { required: true, max: 100 }) : null],
    ['name', checkText(draft.name, { required: true, max: SITE_LOCATION_NAME_MAX })],
    ['locationTypeCode', draft.locationTypeCode === '' ? { kind: 'required' } : null],
    ['countryCode', draft.countryCode === '' ? { kind: 'required' } : null],
    ['geoPlaceId', draft.geoPlaceId === '' && isLocationPlaceRequired(draft, rules) ? { kind: 'required' } : null],
    ['region', optional(draft.region, 100)],
    ['city', optional(draft.city, 100)],
    ['line1', line1Issue(draft, rules)],
    ['line2', optional(draft.line2, 200)],
    ['postalCode', optional(draft.postalCode, 20)],
    ['reference', optional(draft.reference, 200)],
    ['latitude', axisIssue(draft.latitude, draft.longitude, LATITUDE_LIMIT)],
    ['longitude', axisIssue(draft.longitude, draft.latitude, LONGITUDE_LIMIT)],
    ['validFrom', checkDate(draft.validFrom, { required: false, notBefore: null })],
    ['validTo', checkDate(draft.validTo, { required: false, notBefore: draft.validFrom === '' ? today : draft.validFrom })],
  ];
  return Object.fromEntries(found.filter(([, issue]) => issue !== null));
}

const orNull = (value: string): string | null => (isBlank(value) ? null : value.trim());

function addressOf(draft: LocationDraft): SiteLocationAddressInput | null {
  if (!writesAddress(draft)) return null;
  // Con lugar, la ciudad y la región las da él.
  const linked = draft.geoPlaceId !== '';
  return {
    line1: draft.line1.trim(),
    line2: orNull(draft.line2),
    localityText: linked ? null : orNull(draft.city),
    administrativeAreaText: linked ? null : orNull(draft.region),
    postalCode: orNull(draft.postalCode),
    reference: orNull(draft.reference),
  };
}

/** El punto escrito, o `null` si falta un eje o no es un número. */
export function coordinatesOf(draft: Pick<LocationDraft, 'latitude' | 'longitude'>): { readonly latitude: number; readonly longitude: number } | null {
  const latitude = parseDecimal(draft.latitude);
  const longitude = parseDecimal(draft.longitude);
  return typeof latitude === 'number' && typeof longitude === 'number' ? { latitude, longitude } : null;
}

// --- Proponer el punto (LO-12) ---

/** Con qué dirección se propone; `null` si aún no hay calle o país. No lleva la segunda línea ni la referencia: no salen de MDM. */
export function proposalRequestOf(draft: LocationDraft): PointProposalRequest | null {
  const address = addressOf(draft);
  if (address === null || address.line1 === '' || draft.countryCode === '') return null;
  const { line1, localityText, administrativeAreaText, postalCode } = address;
  return { countryCode: draft.countryCode, geoPlaceId: draft.geoPlaceId === '' ? null : draft.geoPlaceId, address: { line1, localityText, administrativeAreaText, postalCode } };
}

/** Distingue una dirección de otra en lo que influye en el punto. */
export function addressKeyOf(draft: LocationDraft): string {
  return JSON.stringify(proposalRequestOf(draft));
}

export function acceptProposal(proposal: PointProposal, license: PointLicense, addressKey: string): Pick<LocationDraft, 'latitude' | 'longitude' | 'precision' | 'accepted'> {
  const { precision } = proposal;
  // El formulario admite seis decimales, unos diez centímetros; el servidor puede dar siete.
  const [latitude, longitude] = [Number(proposal.latitude.toFixed(6)), Number(proposal.longitude.toFixed(6))];
  return { latitude: String(latitude), longitude: String(longitude), precision, accepted: { latitude, longitude, license, addressKey } };
}

/** El propuesto, mientras nadie lo mueva: al cambiar una coordenada, el punto pasa a ser de quien la escribió. */
export function acceptedPointOf(draft: LocationDraft): AcceptedPoint | null {
  const point = coordinatesOf(draft);
  const { accepted } = draft;
  return point !== null && accepted?.latitude === point.latitude && accepted.longitude === point.longitude ? accepted : null;
}

/** El punto aceptado es de otra dirección: al guardar se quita (G-766). Sin dirección no hay con qué compararlo. */
export function isPointOutdated(draft: LocationDraft): boolean {
  const accepted = acceptedPointOf(draft);
  return accepted !== null && proposalRequestOf(draft) !== null && accepted.addressKey !== addressKeyOf(draft);
}

/** Lo que cambia al escribir una coordenada. Si la dirección ya es otra, el punto es de quien lo escribe, aunque repita el propuesto (G-793). */
export function typeCoordinate(draft: LocationDraft, field: 'latitude' | 'longitude', value: string): Partial<LocationDraft> {
  const { accepted } = draft;
  return { [field]: value, ...(accepted === null || accepted.addressKey === addressKeyOf(draft) ? {} : KEPT_AS_MANUAL) };
}

/** El punto sigue donde está, pero ya no es el que se propuso: lo sostiene la persona (G-793). */
export const KEPT_AS_MANUAL: Pick<LocationDraft, 'accepted'> = { accepted: null };

/** ¿Se volvió a aceptar para una dirección distinta de la guardada? Aunque caiga en el mismo sitio, es un punto nuevo. */
function isProposedAgain(draft: LocationDraft, current: SiteLocation): boolean {
  const accepted = acceptedPointOf(draft);
  return accepted !== null && accepted.addressKey !== addressKeyOf(draftFromLocation(current, []));
}

/** El guardado se geocodificó y la persona lo hizo suyo. */
function isKeptAsManual(draft: LocationDraft, current: SiteLocation): boolean {
  return draft.accepted === null && acceptedOf(current, '') !== null;
}

/**
 * Uno que no se tocó conserva de dónde salió y cuándo; al moverlo, es de quien lo escribió o del geocodificador que lo propuso. El de
 * otra dirección no se envía.
 */
function pointOf(draft: LocationDraft, current: SiteLocation | null): GeoPointInput | null {
  const point = coordinatesOf(draft);
  if (point === null || isPointOutdated(draft)) return null;
  const saved = current === null || isProposedAgain(draft, current) || isKeptAsManual(draft, current) ? null : current.point;
  if (saved !== null && saved.latitude === point.latitude && saved.longitude === point.longitude) {
    const { latitude, longitude, elevationMeters, source, sourceCode, capturedAt } = saved;
    return { latitude, longitude, elevationMeters, precision: draft.precision, source, sourceCode, capturedAt };
  }
  const accepted = acceptedPointOf(draft);
  const origin = accepted === null ? ({ source: 'Manual', sourceCode: null } as const) : ({ source: 'Geocoded', sourceCode: accepted.license.sourceCode } as const);
  return { ...point, elevationMeters: null, precision: draft.precision, ...origin, capturedAt: null };
}

export function toLocationInput(draft: LocationDraft, current: SiteLocation | null): SiteLocationInput {
  return {
    name: draft.name.trim(),
    locationTypeCode: draft.locationTypeCode,
    countryCode: draft.countryCode,
    geoPlaceId: draft.geoPlaceId === '' ? null : draft.geoPlaceId,
    address: addressOf(draft),
    point: pointOf(draft, current),
    parentLocationId: draft.parentLocationId === '' ? null : draft.parentLocationId,
    validFrom: draft.validFrom === '' ? null : draft.validFrom,
    validTo: draft.validTo === '' ? null : draft.validTo,
  };
}

export function toRegisterLocationRequest(draft: LocationDraft): RegisterSiteLocationRequest {
  return { ...toLocationInput(draft, null), code: normalizeCode(draft.code) };
}

/** Con qué se buscan parecidas mientras se escribe; `null` si aún no hay nada que comparar. */
export function similarQueryOf(draft: LocationDraft, excludeId: string | null): SimilarLocationQuery | null {
  const name = orNull(draft.name);
  const line1 = draft.geoPlaceId === '' ? null : orNull(draft.line1);
  const point = coordinatesOf(draft);
  if (draft.countryCode === '' || (name === null && line1 === null && point === null)) return null;
  return { countryCode: draft.countryCode, name, geoPlaceId: line1 === null ? null : draft.geoPlaceId, line1, point, excludeId };
}

// --- Códigos (LO-07) ---

/** Los que se agregan desde la web. `ERP` lleva además el sistema de origen (G-751). */
export const ADDABLE_SCHEMES = ['GLN', 'ERP', 'INTERNAL'] as const;
export type AddableScheme = (typeof ADDABLE_SCHEMES)[number];

export interface LocationIdentifierDraft {
  readonly scheme: AddableScheme;
  /** `''`: sin elegir. Solo cuenta con `ERP`: el sistema que da el código. */
  readonly externalSystemId: string;
  readonly value: string;
  readonly validFrom: string;
}

export function identifierValueIssue({ scheme, value }: LocationIdentifierDraft): FieldIssue | null {
  const issue = checkText(value, { required: true, max: LOCATION_IDENTIFIER_MAX });
  if (issue !== null) return issue;
  return scheme === 'GLN' && !isValidGln(value.trim()) ? { kind: 'format' } : null;
}

/** El código de otro sistema dice siempre de cuál es. */
export function lacksExternalSystem({ scheme, externalSystemId }: LocationIdentifierDraft): boolean {
  return scheme === 'ERP' && externalSystemId === '';
}

/** Los sistemas que pueden dar un código nuevo (API-MDM-007 0.4.0): los activos que admiten referencias. */
export function codingSystems(systems: readonly ExternalSystem[]): ReadonlyArray<{ readonly id: string; readonly name: string }> {
  return systems.flatMap(({ id, name, isActive, acceptsReferences }) => (id !== null && isActive && acceptsReferences ? [{ id, name }] : []));
}

export function toIdentifierRequest({ scheme, externalSystemId, value, validFrom }: LocationIdentifierDraft): AddLocationIdentifierRequest {
  return { scheme, value: value.trim(), externalSystemId: scheme === 'ERP' ? externalSystemId : null, validFrom: validFrom === '' ? null : validFrom, validTo: null };
}
