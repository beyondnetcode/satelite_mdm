import {
  IDENTIFIER_ICD_PATTERN,
  IDENTIFIER_SCHEME_CODE_PATTERN,
  IDENTIFIER_SCHEME_AUTHORITY_MAX,
  IDENTIFIER_SCHEME_EXAMPLE_MAX,
  IDENTIFIER_SCHEME_HINT_MAX,
  IDENTIFIER_SCHEME_NAME_MAX,
  IDENTIFIER_VALUE_MAX,
  checkSchemePattern,
  checkSchemeValue,
  isValidSchemeCode,
  normalizeIdentifierValue,
  normalizeSchemeCode,
  type CreateIdentifierSchemeRequest,
  type IdentifierScheme,
  type IdentifierSchemeInput,
  type PartyType,
} from '@mdm/contracts';

/**
 * Formulario de alta y edición de un tipo de documento, es decir, un esquema de identificador (C-14, C-15, 0.7.0).
 * Las reglas anticipan las del contrato (§3.8); el servidor decide igualmente. Devuelven el problema, no el texto:
 * el texto es de la presentación.
 */
export interface IdentifierSchemeDraft {
  /** Solo en el alta: después el código y el país son inmutables. */
  readonly code: string;
  readonly countryCode: string;
  readonly name: string;
  readonly issuingAuthority: string;
  readonly pattern: string;
  /** Texto del campo numérico: se valida al enviar. */
  readonly minLength: string;
  readonly maxLength: string;
  readonly isFiscal: boolean;
  readonly organization: boolean;
  readonly person: boolean;
  readonly formatHint: string;
  readonly example: string;
  readonly iso6523Icd: string;
}

/** Campos con error, en el orden del formulario (el del resumen de errores). */
export const IDENTIFIER_SCHEME_FIELDS = [
  'countryCode',
  'code',
  'name',
  'issuingAuthority',
  'allowedPartyTypes',
  'minLength',
  'maxLength',
  'pattern',
  'formatHint',
  'example',
  'iso6523Icd',
] as const;
export type IdentifierSchemeField = (typeof IDENTIFIER_SCHEME_FIELDS)[number];

export type IdentifierSchemeIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** No cumple el patrón del código (`identifier_scheme.code_invalid`). */
  | { readonly kind: 'code_format' }
  /** El código no empieza por el país elegido (`identifier_scheme.code_invalid`). */
  | { readonly kind: 'country_mismatch' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`identifier_scheme.code_duplicate`). */
  | { readonly kind: 'taken' }
  /** El patrón no sirve (`identifier_scheme.pattern_invalid`). */
  | { readonly kind: 'pattern_invalid'; readonly reason: 'too_long' | 'not_anchored' | 'unsupported' | 'invalid_syntax' }
  /** Longitudes fuera de 1 a 50 o mínima mayor que la máxima (`identifier_scheme.length_invalid`). */
  | { readonly kind: 'length_invalid' }
  /** El ejemplo no cumple el propio esquema (`identifier_scheme.example_invalid`). */
  | { readonly kind: 'example_invalid' }
  | { readonly kind: 'icd_format' };

export type IdentifierSchemeIssues = Partial<Record<IdentifierSchemeField, IdentifierSchemeIssue>>;

const DRAFT_KEYS = [
  'code',
  'countryCode',
  'name',
  'issuingAuthority',
  'pattern',
  'minLength',
  'maxLength',
  'isFiscal',
  'organization',
  'person',
  'formatHint',
  'example',
  'iso6523Icd',
] as const satisfies ReadonlyArray<keyof IdentifierSchemeDraft>;

/** Un tipo de documento nuevo nace admitido para organizaciones, que es lo único que hoy se registra (G-534). */
export function emptyIdentifierSchemeDraft(countryCode = ''): IdentifierSchemeDraft {
  return {
    code: '',
    countryCode,
    name: '',
    issuingAuthority: '',
    pattern: '',
    minLength: '',
    maxLength: '',
    isFiscal: false,
    organization: true,
    person: false,
    formatHint: '',
    example: '',
    iso6523Icd: '',
  };
}

export function draftFromIdentifierScheme(scheme: IdentifierScheme): IdentifierSchemeDraft {
  return {
    code: scheme.code,
    countryCode: scheme.countryCode,
    name: scheme.name,
    issuingAuthority: scheme.issuingAuthority ?? '',
    pattern: scheme.pattern ?? '',
    minLength: String(scheme.minLength),
    maxLength: String(scheme.maxLength),
    isFiscal: scheme.isFiscal,
    organization: scheme.allowedPartyTypes.includes('ORGANIZATION'),
    person: scheme.allowedPartyTypes.includes('PERSON'),
    formatHint: scheme.formatHint ?? '',
    example: scheme.example ?? '',
    iso6523Icd: scheme.iso6523Icd ?? '',
  };
}

export function isIdentifierSchemeDraftDirty(initial: IdentifierSchemeDraft, draft: IdentifierSchemeDraft): boolean {
  return DRAFT_KEYS.some((key) => initial[key] !== draft[key]);
}

export interface IdentifierSchemeRules {
  readonly creating: boolean;
  /** Códigos del catálogo cargado, activos e inactivos: el código no se reutiliza. */
  readonly takenCodes: readonly string[];
}

/** Entero de un campo de texto; `null` si está vacío o no es un número entero. */
function wholeNumber(text: string): number | null {
  const clean = text.trim();
  return /^[0-9]{1,4}$/.test(clean) ? Number(clean) : null;
}

function checkCode(draft: IdentifierSchemeDraft, rules: IdentifierSchemeRules): IdentifierSchemeIssue | undefined {
  if (!rules.creating) return undefined;
  const normalized = normalizeSchemeCode(draft.code);
  if (normalized === '') return { kind: 'required' };
  if (!IDENTIFIER_SCHEME_CODE_PATTERN.test(normalized)) return { kind: 'code_format' };
  if (draft.countryCode !== '' && !isValidSchemeCode(normalized, draft.countryCode)) return { kind: 'country_mismatch' };
  return rules.takenCodes.includes(normalized) ? { kind: 'taken' } : undefined;
}

function checkText(text: string, max: number, required: boolean): IdentifierSchemeIssue | undefined {
  const clean = text.trim();
  if (clean === '') return required ? { kind: 'required' } : undefined;
  return clean.length > max ? { kind: 'too_long' } : undefined;
}

/** Una longitud sola: obligatoria, entera y de 1 a 50. */
function checkLength(text: string): IdentifierSchemeIssue | undefined {
  if (text.trim() === '') return { kind: 'required' };
  const value = wholeNumber(text);
  return value === null || value < 1 || value > IDENTIFIER_VALUE_MAX ? { kind: 'length_invalid' } : undefined;
}

function checkLengths(draft: IdentifierSchemeDraft): Pick<IdentifierSchemeIssues, 'minLength' | 'maxLength'> {
  const min = wholeNumber(draft.minLength);
  const max = wholeNumber(draft.maxLength);
  const swapped = min !== null && max !== null && min > max;
  const maxIssue = checkLength(draft.maxLength) ?? (swapped ? ({ kind: 'length_invalid' } as const) : undefined);
  const minIssue = checkLength(draft.minLength);
  return { ...(minIssue === undefined ? {} : { minLength: minIssue }), ...(maxIssue === undefined ? {} : { maxLength: maxIssue }) };
}

function checkPattern(pattern: string): IdentifierSchemeIssue | undefined {
  const clean = pattern.trim();
  if (clean === '') return undefined;
  const reason = checkSchemePattern(clean);
  return reason === null ? undefined : { kind: 'pattern_invalid', reason };
}

/** El ejemplo debe cumplir el propio esquema; se comprueba solo si el patrón y las longitudes ya son válidos. */
function checkExample(draft: IdentifierSchemeDraft, others: Partial<Record<IdentifierSchemeField, IdentifierSchemeIssue | undefined>>): IdentifierSchemeIssue | undefined {
  const base = checkText(draft.example, IDENTIFIER_SCHEME_EXAMPLE_MAX, false);
  if (base !== undefined || draft.example.trim() === '') return base;
  if (others.pattern !== undefined || others.minLength !== undefined || others.maxLength !== undefined) return undefined;
  const pattern = draft.pattern.trim();
  const scheme = { pattern: pattern === '' ? null : pattern, minLength: Number(draft.minLength), maxLength: Number(draft.maxLength) };
  return checkSchemeValue(scheme, normalizeIdentifierValue(draft.example)) === null ? undefined : { kind: 'example_invalid' };
}

export function validateIdentifierSchemeDraft(draft: IdentifierSchemeDraft, rules: IdentifierSchemeRules): IdentifierSchemeIssues {
  const icd = draft.iso6523Icd.trim();
  const lengths = checkLengths(draft);
  const issues: Record<IdentifierSchemeField, IdentifierSchemeIssue | undefined> = {
    countryCode: rules.creating && draft.countryCode === '' ? { kind: 'required' } : undefined,
    code: checkCode(draft, rules),
    name: checkText(draft.name, IDENTIFIER_SCHEME_NAME_MAX, true),
    issuingAuthority: checkText(draft.issuingAuthority, IDENTIFIER_SCHEME_AUTHORITY_MAX, false),
    allowedPartyTypes: draft.organization || draft.person ? undefined : { kind: 'required' },
    minLength: lengths.minLength,
    maxLength: lengths.maxLength,
    pattern: checkPattern(draft.pattern),
    formatHint: checkText(draft.formatHint, IDENTIFIER_SCHEME_HINT_MAX, false),
    iso6523Icd: icd !== '' && !IDENTIFIER_ICD_PATTERN.test(icd) ? { kind: 'icd_format' } : undefined,
    example: undefined,
  };
  issues.example = checkExample(draft, issues);
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

/** Cuerpo de C-15. */
export function toIdentifierSchemeInput(draft: IdentifierSchemeDraft): IdentifierSchemeInput {
  const allowed: PartyType[] = [];
  if (draft.organization) allowed.push('ORGANIZATION');
  if (draft.person) allowed.push('PERSON');
  const optional = (text: string) => (text.trim() === '' ? null : text.trim());
  const example = optional(draft.example);
  return {
    name: draft.name.trim(),
    issuingAuthority: optional(draft.issuingAuthority),
    pattern: optional(draft.pattern),
    minLength: Number(draft.minLength),
    maxLength: Number(draft.maxLength),
    isFiscal: draft.isFiscal,
    allowedPartyTypes: allowed,
    formatHint: optional(draft.formatHint),
    example: example === null ? null : normalizeIdentifierValue(example),
    iso6523Icd: optional(draft.iso6523Icd),
  };
}

/** Cuerpo de C-14. */
export function toCreateIdentifierSchemeRequest(draft: IdentifierSchemeDraft): CreateIdentifierSchemeRequest {
  return { ...toIdentifierSchemeInput(draft), code: normalizeSchemeCode(draft.code), countryCode: draft.countryCode };
}

/** Sugerencia de código: país, guion y las siglas que escribió la persona («AR-» + «cuit»). */
export function suggestSchemeCodePrefix(countryCode: string): string {
  return countryCode === '' ? '' : `${countryCode}-`;
}
