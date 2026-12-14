import {
  PLACE_TYPES,
  PREFIX_RULES,
  REDISTRIBUTIONS,
  type CodeScheme,
  type CodeSchemeInput,
  type CreatedResponse,
  type ReasonRequest,
  type RegisterCodeSchemeRequest,
  type RegisterSourceRequest,
  type Source,
  type UpdateCountryRequest,
  type UpdateLicenseRequest,
  type WriteResult,
} from '@mdm/contracts';
import { addDays, isWithin } from './clock.ts';
import { checkReason, optionalDate, optionalText, requireText, type MockContext } from './context.ts';
import { conflict, invalid, notFound, preconditionFailed, unprocessable } from './errors.ts';
import { checkPlaceVersion } from './geo-writes.ts';

/*
 * Catálogos de la geografía y edición del país (API-MDM-003 §3.1 CO-04 y §3.9 SC-01 a SC-06, SL-01 a SL-04), con el
 * orden de evaluación de mdm-api: forma del cuerpo (`400`), versión (`412`), reglas (`409`/`422`). Cada esquema y cada
 * fuente es su propio agregado con su versión.
 */

const SCHEME_CODE = /^[A-Z][A-Z0-9-]{1,29}$/;
const SOURCE_CODE = /^[A-Z][A-Z0-9_]{1,19}$/;
const COUNTRY_CODE = /^[A-Z]{2}$/;

/** Códigos de lugares que usan el esquema, vigentes o vencidos (RN-GEO-01: con uno solo, su forma ya no cambia). */
function schemeCodeCount(context: MockContext, schemeCode: string): number {
  return [...context.store.geoPlaces.values()].reduce((count, place) => count + place.codes.filter((code) => code.schemeCode === schemeCode).length, 0);
}

/** SC-03: el esquema con su recuento de códigos, o `404`. */
export function getCodeScheme(context: MockContext, schemeCode: string): CodeScheme {
  const scheme = context.store.codeSchemes.get(schemeCode) ?? notFound();
  return { ...scheme, appliesTo: [...scheme.appliesTo], codeCount: schemeCodeCount(context, scheme.code) };
}

/** SL-03: la fuente, o `404`. */
export function getSource(context: MockContext, sourceCode: string): Source {
  const source = context.store.sources.get(sourceCode) ?? notFound();
  return { ...source };
}

function checkPattern(valuePattern: string): string {
  const pattern = requireText('valuePattern', valuePattern, 200, 'value_pattern');
  try {
    new RegExp(pattern);
  } catch {
    invalid('valuePattern', 'validation.pattern_invalid');
  }
  return pattern;
}

/** Forma de los valores del esquema (`400`): a qué aplica, patrón, longitud y regla de prefijo. */
function checkSchemeShape(input: CodeSchemeInput): string {
  if (input.appliesTo.length === 0) invalid('appliesTo', 'validation.applies_to_required');
  if (input.appliesTo.some((type) => !PLACE_TYPES.includes(type)) || new Set(input.appliesTo).size !== input.appliesTo.length) invalid('appliesTo', 'validation.value_invalid');
  const valuePattern = checkPattern(input.valuePattern);
  if (!Number.isInteger(input.maxLength) || input.maxLength < 1 || input.maxLength > 35) invalid('maxLength', 'validation.out_of_range');
  if (!PREFIX_RULES.includes(input.prefixRule)) invalid('prefixRule', 'validation.value_invalid');
  return valuePattern;
}

/** `CodeSchemeInput` validado en forma (`400`), como `CodeSchemeInputValidator` de mdm-api. */
function checkSchemeInput(input: CodeSchemeInput): CodeSchemeInput {
  const name = requireText('name', input.name, 200, 'name');
  const authority = requireText('authority', input.authority, 100, 'authority');
  if (input.countryCode !== null && !COUNTRY_CODE.test(input.countryCode)) invalid('countryCode', 'validation.country_code_invalid');
  const valuePattern = checkSchemeShape(input);
  if (!SOURCE_CODE.test(input.defaultSourceCode)) invalid('defaultSourceCode', 'validation.source_code_invalid');
  return { ...input, name, authority, valuePattern };
}

/** Fuente por defecto y país del esquema: `422` si no existen (en ese orden, como mdm-api). */
function checkSchemeReferences(context: MockContext, input: CodeSchemeInput): void {
  if (!context.store.sources.has(input.defaultSourceCode)) unprocessable('geo.source.unknown');
  if (input.countryCode !== null && !context.store.geoCountries.has(input.countryCode)) unprocessable('geo.scheme.country_unknown');
}

/** SC-02: alta de un esquema activo, versión 1. */
export function registerCodeScheme(context: MockContext, request: RegisterCodeSchemeRequest): CreatedResponse {
  requireText('code', request.code, 30, 'code');
  const input = checkSchemeInput(request);
  if (!SCHEME_CODE.test(request.code)) unprocessable('geo.scheme.code_invalid');
  checkSchemeReferences(context, input);
  if (context.store.codeSchemes.has(request.code)) conflict('geo.scheme.code_duplicate');
  context.store.codeSchemes.set(request.code, {
    code: request.code,
    name: input.name,
    authority: input.authority,
    description: null,
    countryCode: input.countryCode,
    appliesTo: [...input.appliesTo],
    valuePattern: input.valuePattern,
    maxLength: input.maxLength,
    prefixRule: input.prefixRule,
    isCanonical: input.isCanonical,
    defaultSourceCode: input.defaultSourceCode,
    isActive: true,
    codeCount: 0,
    version: 1,
  });
  return { id: context.store.newId(), version: 1 };
}

/** Esquema del sistema (D-1044): `MDM-INTERNAL` no se edita ni cambia de estado por SC-04 a SC-06. */
const SYSTEM_SCHEMES: readonly string[] = ['MDM-INTERNAL'];

function schemeAt(context: MockContext, schemeCode: string, ifMatch: number): CodeScheme {
  const scheme = context.store.codeSchemes.get(schemeCode) ?? notFound();
  if (scheme.version !== ifMatch) preconditionFailed();
  if (SYSTEM_SCHEMES.includes(schemeCode)) unprocessable('geo.scheme.system_managed');
  return scheme;
}

/** SC-04: con códigos, el patrón y la regla de prefijo no cambian y la longitud máxima no baja (`409` `geo.scheme.in_use`). */
export function updateCodeScheme(context: MockContext, schemeCode: string, request: CodeSchemeInput, ifMatch: number): WriteResult {
  const input = checkSchemeInput(request);
  const scheme = schemeAt(context, schemeCode, ifMatch);
  checkSchemeReferences(context, input);
  const shapeChanges = input.valuePattern !== scheme.valuePattern || input.prefixRule !== scheme.prefixRule || input.maxLength < scheme.maxLength;
  if (shapeChanges && schemeCodeCount(context, schemeCode) > 0) conflict('geo.scheme.in_use');
  const version = scheme.version + 1;
  context.store.codeSchemes.set(schemeCode, { ...scheme, ...input, appliesTo: [...input.appliesTo], version });
  return { version };
}

/** SC-05 y SC-06: desactiva o reactiva; la transición inválida es `409` `geo.scheme.already_*`. */
export function changeCodeSchemeStatus(context: MockContext, schemeCode: string, change: { readonly request: ReasonRequest; readonly ifMatch: number; readonly activate: boolean }): WriteResult {
  const { request, ifMatch, activate } = change;
  checkReason(request.reason);
  const scheme = schemeAt(context, schemeCode, ifMatch);
  if (scheme.isActive === activate) conflict(activate ? 'geo.scheme.already_active' : 'geo.scheme.already_inactive');
  const version = scheme.version + 1;
  context.store.codeSchemes.set(schemeCode, { ...scheme, isActive: activate, version });
  return { version };
}

function optionalUrl(field: string, value: string | null): string | null {
  const url = optionalText(field, value, 400, 'license_url');
  if (url === null) return null;
  try {
    new URL(url);
  } catch {
    invalid(field, 'validation.pattern_mismatch');
  }
  return url;
}

/** SL-02: la fuente nace `InternalOnly`, versión 1. */
export function registerSource(context: MockContext, request: RegisterSourceRequest): CreatedResponse {
  if (!SOURCE_CODE.test(request.code)) invalid('code', 'validation.source_code_invalid');
  const authority = requireText('authority', request.authority, 100, 'authority');
  const licenseName = requireText('licenseName', request.licenseName, 200, 'license_name');
  const licenseUrl = optionalUrl('licenseUrl', request.licenseUrl);
  const attributionText = optionalText('attributionText', request.attributionText, 500, 'attribution_text');
  if (context.store.sources.has(request.code)) conflict('geo.source.code_duplicate');
  context.store.sources.set(request.code, {
    code: request.code,
    authority,
    licenseName,
    licenseUrl,
    attributionText,
    redistribution: 'InternalOnly',
    confirmedOn: null,
    evidenceRef: null,
    version: 1,
  });
  return { id: context.store.newId(), version: 1 };
}

/** SL-04: redistribuible exige fecha de confirmación y evidencia (`422` `geo.source.evidence_required`). */
export function updateSourceLicense(context: MockContext, sourceCode: string, request: UpdateLicenseRequest, ifMatch: number): WriteResult {
  const licenseName = requireText('licenseName', request.licenseName, 200, 'license_name');
  const licenseUrl = optionalUrl('licenseUrl', request.licenseUrl);
  if (!REDISTRIBUTIONS.includes(request.redistribution)) invalid('redistribution', 'validation.value_invalid');
  const attributionText = optionalText('attributionText', request.attributionText, 500, 'attribution_text');
  const confirmedOn = optionalDate('confirmedOn', request.confirmedOn);
  const evidenceRef = optionalText('evidenceRef', request.evidenceRef, 400, 'evidence_ref');
  const source = context.store.sources.get(sourceCode) ?? notFound();
  if (source.version !== ifMatch) preconditionFailed();
  if (request.redistribution !== 'InternalOnly' && (confirmedOn === null || evidenceRef === null)) unprocessable('geo.source.evidence_required');
  const version = source.version + 1;
  context.store.sources.set(sourceCode, { ...source, licenseName, licenseUrl, redistribution: request.redistribution, attributionText, confirmedOn, evidenceRef, version });
  return { version };
}

/**
 * CO-04: el nombre oficial (en español) y el nombre en inglés del país, con la versión del lugar país. Como
 * `ChangeCountryNames` de mdm-api: un nombre que cambia cierra el vigente y abre otro; sin cambios, solo sube la versión.
 */
export function updateCountry(context: MockContext, countryCode: string, request: UpdateCountryRequest, ifMatch: number): WriteResult {
  const officialName = requireText('officialName', request.officialName, 200, 'place_name');
  const englishName = optionalText('englishName', request.englishName, 200, 'place_name');
  const country = context.store.geoCountries.get(countryCode) ?? notFound();
  const place = checkPlaceVersion(context, country.placeId, ifMatch);
  const today = context.clock.today();
  const replace = (languageCode: 'es' | 'en', kind: 'Official' | 'InternationalTrade', name: string | null): void => {
    const current = place.names.find((item) => item.languageCode === languageCode && item.kind === kind && isWithin(item.validFrom, item.validTo, today));
    if ((current?.name ?? null) === name) return;
    if (current !== undefined) {
      current.validTo = addDays(today, -1);
      current.isCurrent = false;
    }
    if (name === null) return;
    const source = current?.source ?? { code: 'ISO', version: null };
    place.names.push({
      nameId: context.store.newId(),
      name,
      languageCode,
      kind,
      isPreferred: kind === 'Official',
      validFrom: today,
      validTo: null,
      isCurrent: true,
      source: { ...source },
      license: { ...(current?.license ?? place.license) },
    });
  };
  replace('es', 'Official', officialName);
  replace('en', 'InternationalTrade', englishName);
  place.officialName = officialName;
  country.englishName = englishName;
  place.version += 1;
  place.updatedAt = context.clock.now();
  place.updatedBy = context.actor;
  return { version: place.version };
}
