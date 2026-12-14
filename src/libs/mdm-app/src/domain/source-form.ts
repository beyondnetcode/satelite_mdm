import type { Redistribution, RegisterSourceRequest, Source, UpdateCountryRequest, UpdateLicenseRequest } from '@mdm/contracts';

/*
 * Formularios de las fuentes (D-GEO-17 y D-GEO-18, API-MDM-003 SL-02 y SL-04) y del nombre del país (D-GEO-19, CO-04):
 * borrador, reglas locales y cuerpo. Repiten las reglas del OpenAPI; el servidor decide igualmente.
 */

export const SOURCE_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;
export const SOURCE_AUTHORITY_MAX = 100;
export const LICENSE_NAME_MAX = 200;
export const LICENSE_URL_MAX = 400;
export const ATTRIBUTION_MAX = 500;
export const EVIDENCE_MAX = 400;
export const COUNTRY_NAME_MAX = 200;

export type TextIssue = { readonly kind: 'required' } | { readonly kind: 'too_long'; readonly max: number };
export type SourceIssue = TextIssue | { readonly kind: 'code_format' } | { readonly kind: 'taken' } | { readonly kind: 'url_invalid' };

/** Mayúsculas y guion bajo en lugar de espacios: «indec ar» se guarda como `INDEC_AR`. */
export function normalizeSourceCode(text: string): string {
  return text.trim().toUpperCase().replace(/\s+/g, '_');
}

/**
 * ¿Es una URL absoluta `http:` o `https:`? Es lo único que la interfaz acepta y lo único que pinta como enlace
 * (ADR-0165 P-SEC-05): `javascript:` u otro esquema se muestra como texto.
 */
export function isWebUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function required(value: string, max: number): TextIssue | null {
  const clean = value.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > max ? { kind: 'too_long', max } : null;
}

function optional(value: string, max: number): TextIssue | null {
  return value.trim().length > max ? { kind: 'too_long', max } : null;
}

function urlIssue(value: string): SourceIssue | null {
  const clean = value.trim();
  if (clean === '') return null;
  if (clean.length > LICENSE_URL_MAX) return { kind: 'too_long', max: LICENSE_URL_MAX };
  return isWebUrl(clean) ? null : { kind: 'url_invalid' };
}

function blankAsNull(value: string): string | null {
  const clean = value.trim();
  return clean === '' ? null : clean;
}

function only<F extends string, I>(entries: ReadonlyArray<readonly [F, I | null]>): Readonly<Partial<Record<F, I>>> {
  // Aserción justificada: las claves salen de `entries`, tipadas `F`, y los valores filtrados son `I`; `fromEntries`
  // devuelve `{ [k: string]: I }` porque no conserva el tipo de las claves.
  return Object.fromEntries(entries.filter((entry): entry is readonly [F, I] => entry[1] !== null)) as Readonly<Partial<Record<F, I>>>;
}

// --- Nueva fuente (SL-02) ---

export interface NewSourceDraft {
  readonly code: string;
  readonly authority: string;
  readonly licenseName: string;
  readonly licenseUrl: string;
  readonly attributionText: string;
}

export type NewSourceField = keyof NewSourceDraft;

export const EMPTY_SOURCE_DRAFT: NewSourceDraft = { code: '', authority: '', licenseName: '', licenseUrl: '', attributionText: '' };

function sourceCodeIssue(code: string, takenCodes: readonly string[]): SourceIssue | null {
  const normalized = normalizeSourceCode(code);
  if (normalized === '') return { kind: 'required' };
  if (!SOURCE_CODE_PATTERN.test(normalized)) return { kind: 'code_format' };
  return takenCodes.includes(normalized) ? { kind: 'taken' } : null;
}

export function validateNewSource(draft: NewSourceDraft, takenCodes: readonly string[]): Readonly<Partial<Record<NewSourceField, SourceIssue>>> {
  return only<NewSourceField, SourceIssue>([
    ['code', sourceCodeIssue(draft.code, takenCodes)],
    ['authority', required(draft.authority, SOURCE_AUTHORITY_MAX)],
    ['licenseName', required(draft.licenseName, LICENSE_NAME_MAX)],
    ['licenseUrl', urlIssue(draft.licenseUrl)],
    ['attributionText', optional(draft.attributionText, ATTRIBUTION_MAX)],
  ]);
}

export function toRegisterSourceRequest(draft: NewSourceDraft): RegisterSourceRequest {
  return {
    code: normalizeSourceCode(draft.code),
    authority: draft.authority.trim(),
    licenseName: draft.licenseName.trim(),
    licenseUrl: blankAsNull(draft.licenseUrl),
    attributionText: blankAsNull(draft.attributionText),
  };
}

// --- Cambio de licencia (SL-04) ---

export interface LicenseDraft {
  readonly licenseName: string;
  readonly licenseUrl: string;
  readonly redistribution: Redistribution;
  readonly attributionText: string;
  /** `AAAA-MM-DD` o `''`. */
  readonly confirmedOn: string;
  readonly evidenceRef: string;
}

export type LicenseField = keyof LicenseDraft;
export type LicenseIssue = SourceIssue | { readonly kind: 'evidence_required' } | { readonly kind: 'date_future' };

export function licenseDraftFrom(source: Source): LicenseDraft {
  return {
    licenseName: source.licenseName,
    licenseUrl: source.licenseUrl ?? '',
    redistribution: source.redistribution,
    attributionText: source.attributionText ?? '',
    confirmedOn: source.confirmedOn ?? '',
    evidenceRef: source.evidenceRef ?? '',
  };
}

/** Pasar a redistribuible exige fecha de confirmación y evidencia (`geo.source.evidence_required`). */
export function needsEvidence(redistribution: Redistribution): boolean {
  return redistribution !== 'InternalOnly';
}

export function validateLicense(draft: LicenseDraft, today: string): Readonly<Partial<Record<LicenseField, LicenseIssue>>> {
  const evidence = needsEvidence(draft.redistribution);
  const dateIssue = (): LicenseIssue | null => {
    if (draft.confirmedOn === '') return evidence ? { kind: 'evidence_required' } : null;
    return draft.confirmedOn > today ? { kind: 'date_future' } : null;
  };
  const evidenceIssue = (): LicenseIssue | null => {
    if (draft.evidenceRef.trim() === '') return evidence ? { kind: 'evidence_required' } : null;
    return optional(draft.evidenceRef, EVIDENCE_MAX);
  };
  return only<LicenseField, LicenseIssue>([
    ['licenseName', required(draft.licenseName, LICENSE_NAME_MAX)],
    ['licenseUrl', urlIssue(draft.licenseUrl)],
    ['attributionText', optional(draft.attributionText, ATTRIBUTION_MAX)],
    ['confirmedOn', dateIssue()],
    ['evidenceRef', evidenceIssue()],
  ]);
}

export function toUpdateLicenseRequest(draft: LicenseDraft): UpdateLicenseRequest {
  return {
    licenseName: draft.licenseName.trim(),
    licenseUrl: blankAsNull(draft.licenseUrl),
    redistribution: draft.redistribution,
    attributionText: blankAsNull(draft.attributionText),
    confirmedOn: draft.confirmedOn === '' ? null : draft.confirmedOn,
    evidenceRef: blankAsNull(draft.evidenceRef),
  };
}

// --- Nombre del país (CO-04) ---

export interface CountryNamesDraft {
  readonly officialName: string;
  readonly englishName: string;
}

export type CountryNamesField = keyof CountryNamesDraft;

export function validateCountryNames(draft: CountryNamesDraft): Readonly<Partial<Record<CountryNamesField, TextIssue>>> {
  return only<CountryNamesField, TextIssue>([
    ['officialName', required(draft.officialName, COUNTRY_NAME_MAX)],
    ['englishName', optional(draft.englishName, COUNTRY_NAME_MAX)],
  ]);
}

export function toUpdateCountryRequest(draft: CountryNamesDraft): UpdateCountryRequest {
  return { officialName: draft.officialName.trim(), englishName: blankAsNull(draft.englishName) };
}
