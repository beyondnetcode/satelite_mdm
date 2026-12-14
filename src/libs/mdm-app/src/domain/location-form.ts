import type { PartyLocation, PartyLocationInput } from '@mdm/contracts';
import type { FieldIssue } from './field-rules.ts';

/**
 * Borrador de la ubicación propia de la organización (D-1057): país y lugar territorial elegido en cascada, sin
 * líneas de dirección. `''` es «sin elegir».
 */
export interface LocationDraft {
  readonly countryCode: string;
  /** Lugares elegidos en los niveles superiores (departamento, provincia), de arriba abajo. */
  readonly ancestorIds: readonly string[];
  /** Lugar del nivel de dirección (distrito en Perú). */
  readonly placeId: string;
}

export type LocationField = 'countryCode' | 'placeId';

export const LOCATION_FIELDS: readonly LocationField[] = ['countryCode', 'placeId'];

export const EMPTY_LOCATION_DRAFT: LocationDraft = { countryCode: '', ancestorIds: [], placeId: '' };

/** Lugar elegido en cascada desde una ubicación leída: la ruta, sin el último paso, son los niveles superiores. */
export function placeSelectionOf(location: PartyLocation | null): { readonly ancestorIds: readonly string[]; readonly placeId: string } {
  const placeId = location === null ? null : location.placeId;
  if (location === null || placeId === null) return { ancestorIds: [], placeId: '' };
  return { ancestorIds: location.path.slice(0, -1).map((step) => step.placeId), placeId };
}

export function draftFromLocation(location: PartyLocation | null): LocationDraft {
  return location === null ? EMPTY_LOCATION_DRAFT : { countryCode: location.countryCode, ...placeSelectionOf(location) };
}

/** Otro país, otra escalera: lo elegido en la cascada ya no vale. El mismo país no toca la cascada. */
export function withCountry(draft: LocationDraft, countryCode: string): LocationDraft {
  return countryCode === draft.countryCode ? draft : { countryCode, ancestorIds: [], placeId: '' };
}

export interface LocationRules {
  /** El país declara una escalera con nivel de dirección (G-781): el lugar es obligatorio (`address.geo_place.required`). */
  readonly placeRequired: boolean;
}

/**
 * Problemas locales del borrador, con la misma regla que el servidor: sin país no hay ubicación (se quita o no se
 * envía); con país y escalera, el lugar del nivel de dirección es obligatorio.
 */
export function validateLocationDraft(draft: LocationDraft, rules: LocationRules): Partial<Record<LocationField, FieldIssue>> {
  if (draft.countryCode === '') return {};
  return rules.placeRequired && draft.placeId === '' ? { placeId: { kind: 'required' } } : {};
}

/** Cuerpo de la ubicación: `null` sin país (sin ubicación); sin lugar, solo el país. */
export function toLocationInput(draft: LocationDraft): PartyLocationInput | null {
  if (draft.countryCode === '') return null;
  return draft.placeId === '' ? { countryCode: draft.countryCode } : { countryCode: draft.countryCode, placeId: draft.placeId };
}

export function isLocationDraftDirty(initial: LocationDraft, draft: LocationDraft): boolean {
  return initial.countryCode !== draft.countryCode || initial.placeId !== draft.placeId || initial.ancestorIds.join('|') !== draft.ancestorIds.join('|');
}

/** Ruta legible: «Lima › Lima › Miraflores»; vacía si la ubicación solo lleva el país. */
export function locationPathText(location: PartyLocation): string {
  return location.path.map((step) => step.name).join(' › ');
}
