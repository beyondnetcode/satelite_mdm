import type { IdentifierScheme } from './catalogs.ts';
import { integer, object, type Parser } from './parse.ts';
import { catalogCode } from './party.ts';
import type { PartyType } from './vocabulary.ts';

/**
 * Catálogo de esquemas de identificador, en pantalla «tipos de documento» (C-14 a C-17, API-MDM-002 §3.8, 0.7.0).
 * Cada esquema es su propio agregado, con versión propia; el código y el país son inmutables, el código no se
 * reutiliza y no hay borrado. La lectura es C-01. Los esquemas nuevos se validan solo de forma declarativa (patrón
 * opcional y longitud); el dígito verificador del RUC peruano sigue atado al código `PE-RUC` en el servidor.
 */

/** C-15 (y base de C-14): el código y el país no se cambian. */
export interface IdentifierSchemeInput {
  readonly name: string;
  readonly issuingAuthority: string | null;
  /** Expresión regular anclada (`^…$`) sobre el valor normalizado; `null` si solo se valida la longitud. */
  readonly pattern: string | null;
  readonly minLength: number;
  readonly maxLength: number;
  readonly isFiscal: boolean;
  readonly allowedPartyTypes: readonly PartyType[];
  readonly formatHint: string | null;
  readonly example: string | null;
  readonly iso6523Icd: string | null;
}

/** C-14. */
export interface CreateIdentifierSchemeRequest extends IdentifierSchemeInput {
  readonly code: string;
  readonly countryCode: string;
}

/** `201` de C-14. */
export interface IdentifierSchemeCreatedResponse {
  readonly code: string;
  readonly version: number;
}

/** Código ya normalizado: país, guion y un sufijo de letras, dígitos y `_` (`PE-RUC`, `AR-CUIT`). */
export const IDENTIFIER_SCHEME_CODE_PATTERN = /^[A-Z]{2}-[A-Z0-9_]{1,46}$/;

export const IDENTIFIER_SCHEME_NAME_MAX = 200;
export const IDENTIFIER_SCHEME_AUTHORITY_MAX = 200;
export const IDENTIFIER_SCHEME_HINT_MAX = 200;
export const IDENTIFIER_SCHEME_PATTERN_MAX = 200;
/** Tope del valor del identificador (y, por tanto, de `maxLength` y del ejemplo). */
export const IDENTIFIER_VALUE_MAX = 50;
export const IDENTIFIER_SCHEME_EXAMPLE_MAX = IDENTIFIER_VALUE_MAX;
export const IDENTIFIER_ICD_PATTERN = /^[0-9]{4}$/;

/** Código normalizado: recorte, mayúsculas y espacios por `_`; el guion se conserva. */
export function normalizeSchemeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '_');
}

/** ¿El código, ya normalizado, cumple el patrón y empieza por `país-` (`identifier_scheme.code_invalid` si no)? */
export function isValidSchemeCode(normalized: string, countryCode: string): boolean {
  return IDENTIFIER_SCHEME_CODE_PATTERN.test(normalized) && normalized.startsWith(`${countryCode}-`);
}

/** Motivo por el que un patrón no sirve (`identifier_scheme.pattern_invalid`); `null` si es admisible. */
export type SchemePatternIssue = 'too_long' | 'not_anchored' | 'unsupported' | 'invalid_syntax';

/**
 * Subconjunto portable entre .NET y JavaScript: anclado de punta a punta; clases, cuantificadores, grupos sin captura
 * y alternancia; sin lookaround, referencias inversas, grupos con nombre ni atajos (se usan clases como `[0-9]`). El servidor lo compila además con `NonBacktracking`.
 */
export function checkSchemePattern(pattern: string): SchemePatternIssue | null {
  if (pattern.length > IDENTIFIER_SCHEME_PATTERN_MAX) return 'too_long';
  if (!pattern.startsWith('^') || !pattern.endsWith('$') || pattern.endsWith('\\$')) return 'not_anchored';
  if (hasUnsupportedConstruct(pattern) || hasNestedRepetition(pattern)) return 'unsupported';
  try {
    new RegExp(pattern);
  } catch {
    return 'invalid_syntax';
  }
  return null;
}

/**
 * Referencias inversas (`\1`, `\k<n>`), atajos (`\d \w \s \b \p`, cuyo significado difiere entre motores), lookaround y
 * grupos con nombre (`(?` que no sea `(?:`). Dentro de una clase `[...]` solo cuentan los escapes.
 */
function hasUnsupportedConstruct(pattern: string): boolean {
  let inClass = false;
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '\\') {
      if (/[1-9kdDwWsSbBpP]/.test(pattern[index + 1] ?? '')) return true;
      index += 1;
    } else if (inClass) {
      inClass = char !== ']';
    } else if (char === '[') {
      inClass = true;
    } else if (char === '(' && pattern[index + 1] === '?' && pattern[index + 2] !== ':') {
      return true;
    }
  }
  return false;
}

/**
 * Repetición anidada, causa clásica de ReDoS en el motor de JavaScript (que valida cada tecleo en la web): un grupo que
 * contiene algo de longitud variable (`+ * ?`, `{n,}`, `{n,m}` o alternancia) y que a su vez se repite (`+ * {…}`),
 * como `^(?:a+)+$`. Se rechaza aunque el servidor (`NonBacktracking`) no la sufra, para que los tres motores coincidan.
 * Un grupo repetido de contenido fijo (`^(?:[0-9]{3}-){2}[0-9]{3}$`) sí se admite.
 */
function hasNestedRepetition(pattern: string): boolean {
  const groups: boolean[] = [];
  const skeleton = pattern.replace(/\\[\s\S]/g, 'x').replace(/\[\^?(?:[^\]]*)\]/g, 'x').replace(/\(\?:/g, '(');
  for (let index = 0; index < skeleton.length; index += 1) {
    const char = skeleton[index];
    if (char === '(') {
      groups.push(false);
    } else if (char === ')') {
      if (closeGroup(groups, skeleton[index + 1])) return true;
    } else if (isVariable(skeleton, index)) {
      markVariable(groups);
    }
  }
  return false;
}

/** Cierra un grupo; `true` si es variable y se repite. */
function closeGroup(groups: boolean[], next: string | undefined): boolean {
  const variable = groups.pop() ?? false;
  if (variable && (next === '+' || next === '*' || next === '{')) return true;
  if (variable) markVariable(groups);
  return false;
}

function isVariable(skeleton: string, index: number): boolean {
  const char = skeleton[index];
  return char === '|' || char === '+' || char === '*' || char === '?' || (char === '{' && /^\{[0-9]+,[0-9]*\}/.test(skeleton.slice(index)));
}

function markVariable(groups: boolean[]): void {
  if (groups.length > 0) groups[groups.length - 1] = true;
}

/** Forma que el servidor comprueba de un valor ya normalizado: `invalid_format` (patrón o longitud) o `null`. */
export type SchemeValueIssue = 'invalid_format';

export function checkSchemeValue(
  scheme: Pick<IdentifierScheme, 'pattern' | 'minLength' | 'maxLength'>,
  normalizedValue: string,
): SchemeValueIssue | null {
  if (normalizedValue.length < scheme.minLength || normalizedValue.length > scheme.maxLength) return 'invalid_format';
  if (scheme.pattern !== null && !new RegExp(scheme.pattern).test(normalizedValue)) return 'invalid_format';
  return null;
}

export const parseIdentifierSchemeCreatedResponse: Parser<IdentifierSchemeCreatedResponse> = object<IdentifierSchemeCreatedResponse>({
  code: catalogCode,
  version: integer(1),
});
