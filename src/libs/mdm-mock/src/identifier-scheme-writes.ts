import {
  IDENTIFIER_ICD_PATTERN,
  IDENTIFIER_SCHEME_AUTHORITY_MAX,
  IDENTIFIER_SCHEME_EXAMPLE_MAX,
  IDENTIFIER_SCHEME_HINT_MAX,
  IDENTIFIER_SCHEME_NAME_MAX,
  IDENTIFIER_VALUE_MAX,
  PARTY_TYPES,
  checkSchemePattern,
  checkSchemeValue,
  isValidSchemeCode,
  normalizeIdentifierValue,
  normalizeSchemeCode,
  type CreateIdentifierSchemeRequest,
  type IdentifierScheme,
  type IdentifierSchemeCreatedResponse,
  type IdentifierSchemeFilter,
  type IdentifierSchemeInput,
  type PartyType,
  type WriteResult,
} from '@mdm/contracts';
import { found, optionalText, requireCountry, requireText, type MockContext } from './context.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';
import type { IdentifierSchemeRecord } from './store.ts';

/*
 * Catálogo de esquemas de identificador (C-14 a C-17, §3.8, 0.7.0). Cada esquema es su propio agregado, con versión
 * propia. El código y el país son inmutables; el código no se reutiliza; no hay borrado. Los esquemas nuevos se
 * validan solo de forma declarativa (patrón opcional y longitud). Orden del contrato (§2.2): C-14 `400` → `422` →
 * `409`; C-15 `400` → `404` → `412` → `422` → `409` (`in_use`).
 */

interface CheckedInput {
  readonly name: string;
  readonly issuingAuthority: string | null;
  readonly pattern: string | null;
  readonly minLength: number;
  readonly maxLength: number;
  readonly isFiscal: boolean;
  readonly allowedPartyTypes: readonly PartyType[];
  readonly formatHint: string | null;
  readonly example: string | null;
  readonly iso6523Icd: string | null;
}

function requireLength(field: string, value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : invalid(field, 'validation.length_required');
}

/** Forma (`400`) del cuerpo; las reglas de valor (`422`) van aparte. */
function checkInputShape(request: IdentifierSchemeInput): CheckedInput {
  const name = requireText('name', request.name, IDENTIFIER_SCHEME_NAME_MAX, 'name');
  const issuingAuthority = optionalText('issuingAuthority', request.issuingAuthority, IDENTIFIER_SCHEME_AUTHORITY_MAX, 'issuing_authority');
  const formatHint = optionalText('formatHint', request.formatHint, IDENTIFIER_SCHEME_HINT_MAX, 'format_hint');
  const example = optionalText('example', request.example, IDENTIFIER_SCHEME_EXAMPLE_MAX, 'example');
  const icd = optionalText('iso6523Icd', request.iso6523Icd, 4, 'iso6523_icd');
  if (icd !== null && !IDENTIFIER_ICD_PATTERN.test(icd)) invalid('iso6523Icd', 'validation.iso6523_icd_invalid');
  const minLength = requireLength('minLength', request.minLength);
  const maxLength = requireLength('maxLength', request.maxLength);
  if (typeof request.isFiscal !== 'boolean') invalid('isFiscal', 'validation.required');
  const allowed = new Set(request.allowedPartyTypes);
  if (allowed.size === 0) invalid('allowedPartyTypes', 'validation.allowed_party_types_required');
  if (allowed.size !== request.allowedPartyTypes.length) invalid('allowedPartyTypes', 'validation.allowed_party_types_duplicate');
  const pattern = request.pattern === null || request.pattern.trim() === '' ? null : request.pattern.trim();
  return {
    name,
    issuingAuthority,
    pattern,
    minLength,
    maxLength,
    isFiscal: request.isFiscal,
    // Orden canónico del contrato, sea cual sea el del cuerpo.
    allowedPartyTypes: PARTY_TYPES.filter((type) => allowed.has(type)),
    formatHint,
    example: example === null ? null : normalizeIdentifierValue(example),
    iso6523Icd: icd,
  };
}

/** `422`: longitud, patrón y ejemplo. */
function checkInputRules(input: CheckedInput): void {
  if (input.minLength < 1 || input.maxLength > IDENTIFIER_VALUE_MAX || input.minLength > input.maxLength) unprocessable('identifier_scheme.length_invalid');
  if (input.pattern !== null && checkSchemePattern(input.pattern) !== null) unprocessable('identifier_scheme.pattern_invalid');
  if (input.example !== null && checkSchemeValue(input, input.example) !== null) unprocessable('identifier_scheme.example_invalid');
}

export function toIdentifierScheme(record: IdentifierSchemeRecord): IdentifierScheme {
  return { ...record, allowedPartyTypes: [...record.allowedPartyTypes] };
}

/** C-01: el catálogo completo, filtrado, ordenado por código. */
export function listIdentifierSchemes(context: MockContext, filter: IdentifierSchemeFilter): readonly IdentifierScheme[] {
  return [...context.store.identifierSchemes.values()]
    .filter(
      (scheme) =>
        (filter.includeInactive || scheme.isActive) &&
        (filter.countryCode === null || scheme.countryCode === filter.countryCode) &&
        (filter.partyType === null || scheme.allowedPartyTypes.includes(filter.partyType)),
    )
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .map(toIdentifierScheme);
}

/** C-33 (0.28.0): la ficha de un esquema por su código exacto, activo o no; `404` si no existe. */
export function getIdentifierScheme(context: MockContext, code: string): IdentifierScheme {
  return toIdentifierScheme(found(context.store.identifierSchemes.get(code)));
}

/** ¿El país existe en Geografía y su lugar está activo? */
function isActiveCountry(context: MockContext, countryCode: string): boolean {
  const country = context.store.geoCountries.get(countryCode);
  return country !== undefined && context.store.geoPlaces.get(country.placeId)?.status === 'Active';
}

/** C-14: alta. Nace activo y con versión 1. */
export function createIdentifierScheme(context: MockContext, request: CreateIdentifierSchemeRequest): IdentifierSchemeCreatedResponse {
  const rawCode = requireText('code', request.code, 100, 'code');
  const countryCode = requireCountry('countryCode', request.countryCode);
  const input = checkInputShape(request);
  const code = normalizeSchemeCode(rawCode);
  if (!isValidSchemeCode(code, countryCode)) unprocessable('identifier_scheme.code_invalid');
  if (!isActiveCountry(context, countryCode)) unprocessable('identifier_scheme.country_unknown');
  checkInputRules(input);
  if (context.store.identifierSchemes.has(code)) conflict('identifier_scheme.code_duplicate');
  context.store.identifierSchemes.set(code, {
    code,
    countryCode,
    ...input,
    isActive: true,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { code, version: 1 };
}

function locate(context: MockContext, code: string, ifMatch: number): IdentifierSchemeRecord {
  const record = found(context.store.identifierSchemes.get(code));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

function touch(record: IdentifierSchemeRecord, context: MockContext): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** ¿Algún identificador registrado usa el esquema? */
function isInUse(context: MockContext, code: string): boolean {
  return [...context.store.parties.values()].some((party) => party.identifiers.some((identifier) => identifier.schemeCode === code));
}

/** En uso no se cambian el patrón, la longitud ni «es fiscal», ni se quitan tipos de Party. */
function changesRules(record: IdentifierSchemeRecord, input: CheckedInput): boolean {
  return (
    record.pattern !== input.pattern ||
    record.minLength !== input.minLength ||
    record.maxLength !== input.maxLength ||
    record.isFiscal !== input.isFiscal ||
    !record.allowedPartyTypes.every((type) => input.allowedPartyTypes.includes(type))
  );
}

/** C-15: cambia los datos. Se admite sobre un esquema desactivado. */
export function changeIdentifierScheme(context: MockContext, code: string, request: IdentifierSchemeInput, ifMatch: number): WriteResult {
  const input = checkInputShape(request);
  const record = locate(context, code, ifMatch);
  checkInputRules(input);
  if (isInUse(context, code) && changesRules(record, input)) conflict('identifier_scheme.in_use');
  Object.assign(record, input);
  return touch(record, context);
}

/** C-16: desactiva. Los identificadores existentes se conservan. */
export function deactivateIdentifierScheme(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context, code, ifMatch);
  if (!record.isActive) conflict('identifier_scheme.already_inactive');
  record.isActive = false;
  return touch(record, context);
}

/** C-17: reactiva. */
export function activateIdentifierScheme(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locate(context, code, ifMatch);
  if (record.isActive) conflict('identifier_scheme.already_active');
  record.isActive = true;
  return touch(record, context);
}
