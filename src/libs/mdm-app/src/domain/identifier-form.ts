import { RUC_SCHEME_CODE, normalizeIdentifierValue, type AddIdentifierRequest, type IdentifierScheme, type PartyIdentifier } from '@mdm/contracts';
import { checkDate, checkIdentifierValue, type FieldIssue } from './field-rules.ts';

/** Borrador de D-MDM-02 «Agregar identificador» (US-MDM-006). */
export interface IdentifierDraft {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
  readonly validFrom: string;
  readonly isPrimary: boolean;
  readonly replacesPrimary: boolean;
}

export type IdentifierDraftField = 'countryCode' | 'schemeCode' | 'value' | 'validFrom' | 'isPrimary';
export const IDENTIFIER_DRAFT_FIELDS: readonly IdentifierDraftField[] = ['countryCode', 'schemeCode', 'value', 'validFrom', 'isPrimary'];

/** País y esquema que se precargan al abrir un formulario de identificador. */
export interface IdentifierChoice {
  readonly countryCode: string;
  readonly schemeCode: string;
}

/**
 * Lo que se precarga de un catálogo activo (0.7.0): Perú y su RUC solo si existen y están activos; si no, el país del
 * primer esquema activo (y su esquema, si es el único del país), o nada. El catálogo es administrable: no se asume.
 */
export function defaultIdentifierChoice(schemes: readonly IdentifierScheme[], preferredCountry: string | null = null): IdentifierChoice {
  const active = schemes.filter((scheme) => scheme.isActive);
  // D-1056: en la ficha, el país de la organización va primero si el catálogo tiene esquemas activos para él.
  const preferred = preferredCountry === null ? [] : active.filter((scheme) => scheme.countryCode === preferredCountry);
  if (preferredCountry !== null && preferred.length > 0) return { countryCode: preferredCountry, schemeCode: schemeIn(preferred) };
  if (active.some((scheme) => scheme.code === RUC_SCHEME_CODE && scheme.countryCode === 'PE')) return { countryCode: 'PE', schemeCode: RUC_SCHEME_CODE };
  const first = active[0];
  if (first === undefined) return { countryCode: '', schemeCode: '' };
  const inCountry = active.filter((scheme) => scheme.countryCode === first.countryCode);
  return { countryCode: first.countryCode, schemeCode: inCountry.length === 1 ? first.code : '' };
}

/** Esquema que se precarga dentro de un país: el RUC si es de ese país; si no, el único, o ninguno. */
function schemeIn(inCountry: readonly IdentifierScheme[]): string {
  if (inCountry.some((scheme) => scheme.code === RUC_SCHEME_CODE)) return RUC_SCHEME_CODE;
  const [only, ...rest] = inCountry;
  return only !== undefined && rest.length === 0 ? only.code : '';
}

export function emptyIdentifierDraft(today: string, choice: IdentifierChoice = { countryCode: '', schemeCode: '' }): IdentifierDraft {
  return {
    countryCode: choice.countryCode,
    schemeCode: choice.schemeCode,
    value: '',
    validFrom: today,
    isPrimary: false,
    replacesPrimary: false,
  };
}

/** Problemas locales: obligatorios, patrón del esquema, dígito del RUC y fecha. */
export function validateIdentifierDraft(draft: IdentifierDraft, schemes: readonly IdentifierScheme[]): Partial<Record<IdentifierDraftField, FieldIssue>> {
  const scheme = schemes.find((item) => item.code === draft.schemeCode && item.countryCode === draft.countryCode);
  const found: Array<readonly [IdentifierDraftField, FieldIssue | null]> = [
    ['countryCode', draft.countryCode === '' ? { kind: 'required' } : null],
    ['schemeCode', scheme === undefined ? { kind: 'required' } : null],
    ['value', checkIdentifierValue(draft.value, scheme)],
    ['validFrom', checkDate(draft.validFrom, { required: false, notBefore: null })],
  ];
  return Object.fromEntries(found.filter(([, issue]) => issue !== null));
}

/** Cuerpo de P-09. «Reemplaza» solo viaja con «Es primario» (`validation.replaces_primary_requires_primary`). */
export function toAddIdentifierRequest(draft: IdentifierDraft): AddIdentifierRequest {
  return {
    countryCode: draft.countryCode,
    schemeCode: draft.schemeCode,
    value: normalizeIdentifierValue(draft.value),
    validFrom: draft.validFrom === '' ? null : draft.validFrom,
    isPrimary: draft.isPrimary,
    replacesPrimary: draft.isPrimary && draft.replacesPrimary,
  };
}

/** D-MDM-03: «Vence el» (vacío es hoy) no puede ser anterior al «desde» del identificador (P-10). */
export function checkExpiryDate(value: string, identifier: Pick<PartyIdentifier, 'validFrom'>): FieldIssue | null {
  return checkDate(value, { required: false, notBefore: identifier.validFrom });
}
