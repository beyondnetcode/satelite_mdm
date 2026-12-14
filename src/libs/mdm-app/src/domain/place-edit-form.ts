import type { CodeScheme, GeoPrecision, Place } from '@mdm/contracts';

/*
 * Reglas del formulario de edición de un lugar (PL-05, CD-02, PL-12 y PL-13, API-MDM-003 §5.4): puras, sin React. Devuelven el
 * tipo del problema y la pantalla pone el texto (`texts.ts`); el servidor sigue siendo quien decide.
 */

export const PLACE_NAME_MAX = 200;
export const REASON_MAX = 500;
export const PLACE_CODE_MAX = 50;

/** Idioma del nombre oficial vigente del lugar (BCP 47); `es` si la ficha no lo trae. */
export function officialNameLanguage(place: Pick<Place, 'names'>): string {
  return place.names.find((name) => name.kind === 'Official' && name.isCurrent)?.languageCode ?? 'es';
}

/** Compara sin tildes ni mayúsculas, como el servidor al detectar el nombre repetido. */
export function sameName(a: string, b: string): boolean {
  const fold = (value: string): string => value.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
  return fold(a) === fold(b);
}

export type CorrectNameIssue = 'name_required' | 'name_unchanged' | 'reason_required';

export interface CorrectNameDraft {
  readonly officialName: string;
  readonly reason: string;
}

/**
 * La grafía nueva no puede estar vacía ni ser idéntica (letra por letra) a la vigente: una corrección de tildes
 * («Peru» → «Perú») sí cambia el nombre. El motivo es obligatorio (PL-05).
 */
export function validateCorrectName(draft: CorrectNameDraft, current: string): Partial<Record<'officialName' | 'reason', CorrectNameIssue>> {
  const issues: Partial<Record<'officialName' | 'reason', CorrectNameIssue>> = {};
  const name = draft.officialName.trim();
  if (name.length === 0 || name.length > PLACE_NAME_MAX) issues.officialName = 'name_required';
  else if (name === current.trim()) issues.officialName = 'name_unchanged';
  const reason = draft.reason.trim();
  if (reason.length === 0 || reason.length > REASON_MAX) issues.reason = 'reason_required';
  return issues;
}

export type AddCodeIssue = 'scheme_required' | 'value_required' | 'value_format' | 'source_required';

export interface AddCodeDraft {
  readonly schemeCode: string;
  readonly value: string;
  readonly validFrom: string;
  readonly sourceCode: string;
}

/** Los códigos se escriben en mayúsculas y sin espacios en los extremos. */
export function normalizeCodeValue(value: string): string {
  return value.trim().toLocaleUpperCase('es');
}

/** ¿Cumple el valor el patrón del sistema de códigos? Un patrón ilegible no bloquea: lo decide el servidor. */
export function matchesSchemePattern(scheme: Pick<CodeScheme, 'valuePattern'>, value: string): boolean {
  try {
    return new RegExp(scheme.valuePattern).test(value);
  } catch {
    return true;
  }
}

export function validateAddCode(draft: AddCodeDraft, scheme: CodeScheme | undefined): Partial<Record<'schemeCode' | 'value' | 'sourceCode', AddCodeIssue>> {
  const issues: Partial<Record<'schemeCode' | 'value' | 'sourceCode', AddCodeIssue>> = {};
  if (scheme === undefined) issues.schemeCode = 'scheme_required';
  const value = normalizeCodeValue(draft.value);
  if (value.length === 0 || value.length > PLACE_CODE_MAX) issues.value = 'value_required';
  else if (scheme !== undefined && !matchesSchemePattern(scheme, value)) issues.value = 'value_format';
  if (draft.sourceCode.trim().length === 0) issues.sourceCode = 'source_required';
  return issues;
}

/**
 * Sistemas de códigos que se pueden agregar a mano: activos, aplicables al tipo del lugar y no principales (el código
 * principal nace con el lugar y no se agrega después).
 */
export function addableSchemes(schemes: readonly CodeScheme[], place: Pick<Place, 'type'>): readonly CodeScheme[] {
  return schemes.filter((scheme) => scheme.isActive && !scheme.isCanonical && scheme.appliesTo.includes(place.type));
}

/**
 * ¿Se puede ofrecer «Mover»? Solo una división administrativa de segundo nivel o más: el primer nivel cuelga del país y
 * no hay otro lugar superior al que moverla (PL-12). Que no tenga lugares que dependan de ella lo decide `childCount`.
 */
export function canMovePlace(place: Pick<Place, 'type' | 'level' | 'status'>): boolean {
  return place.type === 'AdministrativeDivision' && place.level !== null && place.level >= 2 && place.status !== 'Historical';
}

export type MoveIssue = 'parent_required' | 'reason_required';

export interface MoveDraft {
  readonly newParentId: string;
  readonly reason: string;
}

/** El nuevo lugar superior es obligatorio y distinto del actual (el combobox ya no lo ofrece); el motivo, obligatorio (PL-12). */
export function validateMove(draft: MoveDraft): Partial<Record<'newParentId' | 'reason', MoveIssue>> {
  const issues: Partial<Record<'newParentId' | 'reason', MoveIssue>> = {};
  if (draft.newParentId.length === 0) issues.newParentId = 'parent_required';
  const reason = draft.reason.trim();
  if (reason.length === 0 || reason.length > REASON_MAX) issues.reason = 'reason_required';
  return issues;
}

export const SOURCE_VERSION_MAX = 50;

/** Coordenada en grados con punto o coma decimal, dentro de `±limit`; `null` si no es un número válido. */
export function parseCoordinate(text: string, limit: number): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return Math.abs(value) <= limit ? value : null;
}

export type GeoReferenceIssue = 'latitude_invalid' | 'longitude_invalid' | 'precision_required' | 'source_required' | 'source_version_long';

export interface GeoReferenceDraft {
  readonly latitude: string;
  readonly longitude: string;
  readonly precision: string;
  readonly sourceCode: string;
  readonly sourceVersion: string;
}

export function validateGeoReference(draft: GeoReferenceDraft, precisions: readonly GeoPrecision[]): Partial<Record<keyof GeoReferenceDraft, GeoReferenceIssue>> {
  const issues: Partial<Record<keyof GeoReferenceDraft, GeoReferenceIssue>> = {};
  if (parseCoordinate(draft.latitude, 90) === null) issues.latitude = 'latitude_invalid';
  if (parseCoordinate(draft.longitude, 180) === null) issues.longitude = 'longitude_invalid';
  if (!precisions.some((item) => item === draft.precision)) issues.precision = 'precision_required';
  if (draft.sourceCode.trim().length === 0) issues.sourceCode = 'source_required';
  if (draft.sourceVersion.trim().length > SOURCE_VERSION_MAX) issues.sourceVersion = 'source_version_long';
  return issues;
}
