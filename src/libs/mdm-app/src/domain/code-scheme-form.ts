import { PLACE_TYPES, type CodeScheme, type CodeSchemeInput, type PlaceType, type PrefixRule, type RegisterCodeSchemeRequest } from '@mdm/contracts';

/*
 * Formulario de un esquema de código (D-GEO-15, API-MDM-003 SC-02 y SC-04): borrador, reglas locales y cuerpo. Las
 * reglas repiten las del OpenAPI para avisar antes de enviar; el servidor decide igualmente (`400`, `409`, `422`).
 */

export const SCHEME_CODE_PATTERN = /^[A-Z][A-Z0-9-]{1,29}$/;
export const SCHEME_NAME_MAX = 200;
export const SCHEME_AUTHORITY_MAX = 100;
export const SCHEME_PATTERN_MAX = 200;
export const SCHEME_LENGTH_MAX = 35;

export interface CodeSchemeDraft {
  readonly code: string;
  readonly name: string;
  readonly authority: string;
  /** `''`: esquema global. */
  readonly countryCode: string;
  readonly appliesTo: readonly PlaceType[];
  readonly valuePattern: string;
  readonly maxLength: string;
  readonly prefixRule: PrefixRule | '';
  readonly isCanonical: boolean;
  readonly defaultSourceCode: string;
}

export type CodeSchemeField = 'code' | 'name' | 'authority' | 'appliesTo' | 'valuePattern' | 'maxLength' | 'prefixRule' | 'defaultSourceCode';

export type CodeSchemeIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long'; readonly max: number }
  | { readonly kind: 'code_format' }
  | { readonly kind: 'taken' }
  | { readonly kind: 'pattern_invalid' }
  | { readonly kind: 'length_range' }
  /** Con códigos registrados, la longitud máxima solo crece (RN-GEO-01). */
  | { readonly kind: 'length_shrinks'; readonly min: number };

export interface CodeSchemeRules {
  readonly creating: boolean;
  /** Códigos del catálogo cargado, activos e inactivos: no se reutilizan. */
  readonly takenCodes: readonly string[];
  /** Longitud máxima vigente si el esquema ya tiene códigos; `null` si no hay límite inferior. */
  readonly minMaxLength: number | null;
}

/** Mayúsculas y guion en lugar de espacios: «ar indec» se guarda como `AR-INDEC`. */
export function normalizeCodeSchemeCode(text: string): string {
  return text.trim().toUpperCase().replace(/\s+/g, '-');
}

export function emptyCodeSchemeDraft(): CodeSchemeDraft {
  return { code: '', name: '', authority: '', countryCode: '', appliesTo: [], valuePattern: '', maxLength: '', prefixRule: 'None', isCanonical: false, defaultSourceCode: '' };
}

export function draftFromCodeScheme(scheme: CodeScheme): CodeSchemeDraft {
  return {
    code: scheme.code,
    name: scheme.name,
    authority: scheme.authority,
    countryCode: scheme.countryCode ?? '',
    appliesTo: scheme.appliesTo,
    valuePattern: scheme.valuePattern,
    maxLength: String(scheme.maxLength),
    prefixRule: scheme.prefixRule,
    isCanonical: scheme.isCanonical,
    defaultSourceCode: scheme.defaultSourceCode,
  };
}

/** ¿El patrón es una expresión regular que compila? El servidor usa el motor de .NET: lo que pase aquí aún puede ser `400`. */
export function isValidPattern(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

function textIssue(value: string, max: number): CodeSchemeIssue | null {
  const clean = value.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > max ? { kind: 'too_long', max } : null;
}

function lengthIssue(text: string, min: number | null): CodeSchemeIssue | null {
  if (text.trim() === '') return { kind: 'required' };
  const value = Number(text.trim());
  if (!Number.isInteger(value) || value < 1 || value > SCHEME_LENGTH_MAX) return { kind: 'length_range' };
  return min !== null && value < min ? { kind: 'length_shrinks', min } : null;
}

function codeIssue(code: string, rules: CodeSchemeRules): CodeSchemeIssue | null {
  if (!rules.creating) return null;
  const normalized = normalizeCodeSchemeCode(code);
  if (normalized === '') return { kind: 'required' };
  if (!SCHEME_CODE_PATTERN.test(normalized)) return { kind: 'code_format' };
  return rules.takenCodes.includes(normalized) ? { kind: 'taken' } : null;
}

function patternIssue(pattern: string): CodeSchemeIssue | null {
  const issue = textIssue(pattern, SCHEME_PATTERN_MAX);
  if (issue !== null) return issue;
  return isValidPattern(pattern.trim()) ? null : { kind: 'pattern_invalid' };
}

/** Los problemas del borrador por campo, en el orden del formulario. */
export function validateCodeSchemeDraft(draft: CodeSchemeDraft, rules: CodeSchemeRules): Readonly<Partial<Record<CodeSchemeField, CodeSchemeIssue>>> {
  const issues: Array<readonly [CodeSchemeField, CodeSchemeIssue | null]> = [
    ['code', codeIssue(draft.code, rules)],
    ['name', textIssue(draft.name, SCHEME_NAME_MAX)],
    ['authority', textIssue(draft.authority, SCHEME_AUTHORITY_MAX)],
    ['appliesTo', draft.appliesTo.length === 0 ? { kind: 'required' } : null],
    ['valuePattern', patternIssue(draft.valuePattern)],
    ['maxLength', lengthIssue(draft.maxLength, rules.minMaxLength)],
    ['prefixRule', draft.prefixRule === '' ? { kind: 'required' } : null],
    ['defaultSourceCode', draft.defaultSourceCode === '' ? { kind: 'required' } : null],
  ];
  return Object.fromEntries(issues.filter((entry): entry is readonly [CodeSchemeField, CodeSchemeIssue] => entry[1] !== null));
}

/** El cuerpo de SC-04. Solo se llama con un borrador sin problemas (`prefixRule` elegido, longitud numérica). */
export function toCodeSchemeInput(draft: CodeSchemeDraft): CodeSchemeInput {
  return {
    name: draft.name.trim(),
    authority: draft.authority.trim(),
    countryCode: draft.countryCode === '' ? null : draft.countryCode,
    // El orden del contrato, no el de los clics: el cuerpo es estable.
    appliesTo: PLACE_TYPES.filter((type) => draft.appliesTo.includes(type)),
    valuePattern: draft.valuePattern.trim(),
    maxLength: Number(draft.maxLength.trim()),
    prefixRule: draft.prefixRule === '' ? 'None' : draft.prefixRule,
    isCanonical: draft.isCanonical,
    defaultSourceCode: draft.defaultSourceCode,
  };
}

export function toRegisterCodeSchemeRequest(draft: CodeSchemeDraft): RegisterCodeSchemeRequest {
  return { code: normalizeCodeSchemeCode(draft.code), ...toCodeSchemeInput(draft) };
}

export function isCodeSchemeDraftDirty(initial: CodeSchemeDraft, draft: CodeSchemeDraft): boolean {
  return (Object.keys(initial) as Array<keyof CodeSchemeDraft>).some((key) =>
    key === 'appliesTo' ? initial.appliesTo.length !== draft.appliesTo.length || initial.appliesTo.some((type) => !draft.appliesTo.includes(type)) : initial[key] !== draft[key],
  );
}
