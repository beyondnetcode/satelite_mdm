import type { PointProposal, PointProposalRequest, PointProposals } from '@mdm/contracts';
import { requireCountry, requireText, type MockContext } from './context.ts';
import { unprocessable } from './errors.ts';
import { SIMULATED_POINTS } from './site-location-seed.ts';

/** Dónde caen los puntos inventados de cada país de la semilla. */
const CENTERS: ReadonlyMap<string, readonly [latitude: number, longitude: number]> = new Map([
  ['PE', [-12.0464, -77.0428]],
  ['CL', [-33.4489, -70.6693]],
]);

const near = (value: number, offset: number): number => Number((value + offset).toFixed(4));

/** LO-12: con número propone la puerta y la calle; sin número, solo la calle. No sale a la red ni guarda nada. */
export function proposePoints(context: MockContext, { countryCode, geoPlaceId, address }: PointProposalRequest): PointProposals {
  const country = requireCountry('countryCode', countryCode);
  const line1 = requireText('address.line1', address.line1, 200, 'address_line1');
  const place = geoPlaceId === null ? null : (context.store.geoPlaces.get(geoPlaceId) ?? unprocessable('address.geo_place.not_found'));
  if (place !== null && place.countryCode !== country) unprocessable('address.geo_place.country_mismatch');
  const center = CENTERS.get(country);
  if (center === undefined) return { items: [], license: SIMULATED_POINTS };
  const [latitude, longitude] = center;
  const street: PointProposal = { latitude, longitude, precision: 'Locality', label: line1.replace(/\s*\d+\s*$/, ''), confidence: 0.6, isEstimated: false };
  const door: PointProposal = { latitude: near(latitude, -0.0012), longitude: near(longitude, 0.0021), precision: 'Address', label: line1, confidence: 0.95, isEstimated: true };
  return { items: /\d/.test(line1) ? [door, street] : [street], license: SIMULATED_POINTS };
}
