import type { Address, AddressGeoPlace, AddressInput } from '@mdm/contracts';
import { formattedLines } from './address-formats.ts';
import { unprocessable } from './errors.ts';
import type { MockContext } from './context.ts';
import type { GeoPlaceRecord } from './geo-store.ts';

/*
 * Enlace de la dirección de la sede con un lugar de geografía (API-MDM-002 0.5.0 §5.5, D-074): el mock replica
 * las reglas contra su catálogo geográfico y deriva los textos del lugar.
 */

/** Dirección tal como se guarda: sin `geoPlace` (se deriva al leer, del lugar vigente). */
export type AddressRecord = Omit<Address, 'geoPlace' | 'localityText' | 'administrativeAreaText' | 'formattedLines'>;

export const UBIGEO_SCHEME = 'UBIGEO-INEI';
type Places = ReadonlyMap<string, GeoPlaceRecord>;

/** Vista mínima del lugar (API-MDM-003 §4), o `null` si no hay lugar o ya no existe. */
export function addressGeoPlace(places: Places, geoPlaceId: string | null): AddressGeoPlace | null {
  const place = geoPlaceId === null ? undefined : places.get(geoPlaceId);
  if (place === undefined || place.canonicalCode === null) return null;
  return { id: place.id, officialName: place.officialName, canonicalCode: { schemeCode: place.canonicalCode.schemeCode, value: place.canonicalCode.value } };
}

/** Lo que se publica de una dirección guardada. Sin lugar, la ciudad y la región salen también con sus nombres neutrales (0.34.0). */
export function toAddress(places: Places, address: AddressRecord): Address {
  const free = address.geoPlaceId === null;
  return {
    ...address,
    geoPlace: addressGeoPlace(places, address.geoPlaceId),
    localityText: free ? address.district : null,
    administrativeAreaText: free ? address.department : null,
    formattedLines: formattedLines(address),
  };
}

export interface DerivedTexts {
  readonly ubigeo: string | null;
  readonly department: string | null;
  readonly province: string | null;
  readonly district: string | null;
}

/** Textos de lectura derivados del lugar: su código `UBIGEO-INEI` y los nombres oficiales de su ruta (niveles 1 a 3). */
export function derivedTexts(places: Places, place: GeoPlaceRecord): DerivedTexts {
  const names = new Map<number, string>();
  for (let current: GeoPlaceRecord | undefined = place; current !== undefined; current = current.parentId === null ? undefined : places.get(current.parentId)) {
    if (current.level !== null) names.set(current.level, current.officialName);
  }
  return {
    ubigeo: place.canonicalCode?.schemeCode === UBIGEO_SCHEME ? place.canonicalCode.value : null,
    department: names.get(1) ?? null,
    province: names.get(2) ?? null,
    district: names.get(3) ?? null,
  };
}

/** Lugar de la escalera del país que sirve de dirección (`isAddressLevel`). */
function isAddressLevel(context: MockContext, place: GeoPlaceRecord): boolean {
  return context.store.geoCountries.get(place.countryCode)?.schema?.levels.some((item) => item.order === place.level && item.isAddressLevel) ?? false;
}

/** G-781: el país declara una escalera territorial con un nivel de dirección; de ahí, y no del literal «PE», sale que el lugar es obligatorio. */
export function hasAddressLadder(context: MockContext, countryCode: string): boolean {
  return context.store.geoCountries.get(countryCode)?.schema?.levels.some((item) => item.isAddressLevel) ?? false;
}

/** G-759: el país existe en Geografía y su lugar raíz está activo. */
export function isCountryActive(context: MockContext, countryCode: string): boolean {
  const placeId = context.store.geoCountries.get(countryCode)?.placeId;
  return context.store.geoPlaces.get(placeId ?? '')?.status === 'Active';
}

/** G-778: con el país o el lugar desactivados y sin cambiarlos, se guardan lo editable y los textos derivados quedan como estaban. */
function keepStoredPlace(rest: Omit<AddressRecord, 'geoPlaceId'>, current: AddressRecord | null): AddressRecord {
  const placeId = current?.geoPlaceId ?? null;
  if (current === null || placeId === null) return { ...rest, geoPlaceId: null };
  return { ...rest, ubigeo: current.ubigeo, department: current.department, province: current.province, district: current.district, geoPlaceId: placeId };
}

export function placeOf(context: MockContext, geoPlaceId: string): GeoPlaceRecord {
  const place = context.store.geoPlaces.get(geoPlaceId);
  if (place === undefined) return unprocessable('address.geo_place.not_found');
  if (place.status !== 'Active') return unprocessable('address.geo_place.not_active');
  if (!isAddressLevel(context, place)) return unprocessable('address.geo_place.not_address_level');
  return place;
}

/** Un texto presente que contradice al derivado es `422`; ausente, `null` o igual, se ignora. */
function assertTextsAgree(sent: AddressInput, derived: DerivedTexts): void {
  for (const key of ['ubigeo', 'department', 'province', 'district'] as const) {
    const value = sent[key] ?? null;
    if (value !== null && value !== derived[key]) unprocessable('address.geo_place.text_mismatch');
  }
  // Con lugar, sus nombres no se copian.
  if ((sent.localityText ?? null) !== null || (sent.administrativeAreaText ?? null) !== null) unprocessable('address.geo_place.text_mismatch');
}

export interface AddressWriteContext {
  /** P-18 (alta) o P-19 (cambio). */
  readonly creating: boolean;
  /** Dirección vigente de la sede (P-19), para saber si ya tenía lugar. */
  readonly current: AddressRecord | null;
}

/**
 * Reglas `422` de §5.5 (después del `412`, §2.2): devuelve la dirección que se guarda. Con lugar, los textos son los
 * derivados; sin lugar, los enviados (países sin escalera y sedes anteriores a 0.5.0, G-752).
 */
export function resolveAddress(context: MockContext, input: AddressInput, write: AddressWriteContext): AddressRecord {
  // `geoPlace` es solo de lectura: se ignora aunque venga en el cuerpo, por eso se copian los campos uno a uno.
  const { line1, line2, ubigeo, province, postalCode, countryCode, reference } = input;
  // El texto neutral manda sobre el nombre anterior (0.34.0).
  const department = input.administrativeAreaText ?? input.department;
  const district = input.localityText ?? input.district;
  const rest = { line1, line2, ubigeo, department, province, district, postalCode, countryCode, reference };
  const geoPlaceId = input.geoPlaceId ?? null;
  // G-778: sin cambiar el país ni el lugar, el estado de ninguno de los dos se revalida.
  const unchanged = write.current?.countryCode === input.countryCode && write.current.geoPlaceId === geoPlaceId;
  // G-759: el país debe existir en Geografía y estar activo, lleve o no lugar.
  if (!isCountryActive(context, input.countryCode)) return keepWhenUnchanged(rest, write, unchanged);
  if (geoPlaceId !== null) return resolveWithPlace(context, { input, rest, geoPlaceId, unchanged }, write);
  if (mustHavePlace(context, input.countryCode, write)) unprocessable('address.geo_place.required');
  return { ...rest, geoPlaceId: null };
}

/** G-778: un país desactivado después solo deja de ser `422` si la dirección no lo cambió. */
function keepWhenUnchanged(rest: Omit<AddressRecord, 'geoPlaceId'>, write: AddressWriteContext, unchanged: boolean): AddressRecord {
  if (!unchanged) unprocessable('address.country_unknown');
  return keepStoredPlace(rest, write.current);
}

/** G-781: el lugar es obligatorio en el alta, y al cambiar una sede que ya lo tenía, si la escalera del país tiene nivel de dirección. */
function mustHavePlace(context: MockContext, countryCode: string, write: AddressWriteContext): boolean {
  return hasAddressLadder(context, countryCode) && (write.creating || (write.current?.geoPlaceId ?? null) !== null);
}

interface PlaceResolution {
  readonly input: AddressInput;
  readonly rest: Omit<AddressRecord, 'geoPlaceId'>;
  readonly geoPlaceId: string;
  readonly unchanged: boolean;
}

/** Con lugar: sin cambiarlo, uno desactivado después no se revalida (G-778); si cambia, se valida entero y los textos son los derivados. */
function resolveWithPlace(context: MockContext, resolution: PlaceResolution, write: AddressWriteContext): AddressRecord {
  const { input, rest, geoPlaceId, unchanged } = resolution;
  if (unchanged && context.store.geoPlaces.get(geoPlaceId)?.status !== 'Active') return keepStoredPlace(rest, write.current);
  const place = placeOf(context, geoPlaceId);
  if (place.countryCode !== input.countryCode) unprocessable('address.geo_place.country_mismatch');
  const derived = derivedTexts(context.store.geoPlaces, place);
  assertTextsAgree(input, derived);
  return { ...rest, ...derived, geoPlaceId };
}
