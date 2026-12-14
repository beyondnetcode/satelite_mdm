import type { PartyLocation, PartyLocationInput, PartyLocationStep } from '@mdm/contracts';
import { hasAddressLadder, isCountryActive, placeOf } from './address-places.ts';
import { requireCountry, type MockContext } from './context.ts';
import { invalid, unprocessable } from './errors.ts';
import type { GeoCountryRecord, GeoPlaceRecord } from './geo-store.ts';
import type { LocationRecord } from './store.ts';

/*
 * Ubicación propia de la organización (D-1057): país y lugar territorial, sin líneas de dirección. El mock aplica las
 * mismas reglas que el enlace de la dirección con un lugar (API-MDM-002 §5.5, G-759, G-781) y deriva al leer el
 * nombre del país y la ruta del lugar.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reglas `422` de la ubicación, en el orden del API: el país existe y está activo (`address.country_unknown`); con
 * lugar, el lugar es válido y del país (`address.geo_place.country_mismatch`); sin lugar, el país no declara una
 * escalera con nivel de dirección (`address.geo_place.required`). `prefix` nombra el campo en los `400`.
 */
export function resolveLocation(context: MockContext, input: PartyLocationInput, prefix = 'location.'): LocationRecord {
  requireCountry(`${prefix}countryCode`, input.countryCode);
  const placeId = input.placeId ?? null;
  if (placeId !== null && !UUID.test(placeId)) invalid(`${prefix}placeId`, 'validation.place_id_invalid');
  if (!isCountryActive(context, input.countryCode)) unprocessable('address.country_unknown');
  if (placeId === null) {
    if (hasAddressLadder(context, input.countryCode)) unprocessable('address.geo_place.required');
    return { countryCode: input.countryCode, placeId: null };
  }
  const place = placeOf(context, placeId);
  if (place.countryCode !== input.countryCode) unprocessable('address.geo_place.country_mismatch');
  return { countryCode: input.countryCode, placeId };
}

/** Ruta del lugar, del nivel 1 al suyo (sin el país); vacía si el lugar ya no existe. */
function pathOf(places: ReadonlyMap<string, GeoPlaceRecord>, placeId: string): readonly PartyLocationStep[] {
  const steps: PartyLocationStep[] = [];
  for (let current = places.get(placeId); current !== undefined; current = current.parentId === null ? undefined : places.get(current.parentId)) {
    if (current.level === null || current.level < 1) continue;
    steps.unshift({ placeId: current.id, level: current.level, code: current.canonicalCode?.value ?? current.id.slice(0, 8), name: current.officialName });
  }
  return steps;
}

/** Lectura de la ubicación: el nombre del país y la ruta salen de la geografía vigente. */
export function toLocation(
  location: LocationRecord | null | undefined,
  countries: ReadonlyMap<string, GeoCountryRecord>,
  places: ReadonlyMap<string, GeoPlaceRecord>,
): PartyLocation | null {
  if (location === null || location === undefined) return null;
  const country = countries.get(location.countryCode);
  const countryName = (country === undefined ? undefined : places.get(country.placeId)?.officialName) ?? location.countryCode;
  const path = location.placeId === null ? [] : pathOf(places, location.placeId);
  // Un lugar que ya no existe deja la ubicación con el país: nunca una ruta que no termina en el lugar.
  const placeId = path.at(-1)?.placeId === location.placeId ? location.placeId : null;
  return { countryCode: location.countryCode, countryName, placeId, path: placeId === null ? [] : path };
}
