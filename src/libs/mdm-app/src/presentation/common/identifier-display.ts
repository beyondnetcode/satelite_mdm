import { problemFrom, type IdentifierScheme, type PartySummary } from '@mdm/contracts';
import { getLocale, type SelectOption } from '@suite/ui';
import { COMMON_TEXTS } from './common-texts.ts';
import { schemeFailureText } from './field-messages.ts';
import { PARTY_STATUS_DISPLAY } from './PartyStatusTag.tsx';
import { problemSentence } from './problem-text.ts';

/** Función «código de país → nombre»: la da Geografía (`useCountryName`); no se escriben nombres a mano. */
export type CountryNameOf = (code: string) => string;

/** Países con algún esquema en el catálogo, con su nombre de Geografía. */
export function countryOptions(schemes: readonly IdentifierScheme[], nameOf: CountryNameOf): SelectOption[] {
  return [...new Set(schemes.map((scheme) => scheme.countryCode))].map((code) => ({ id: code, name: nameOf(code) }));
}

/** Esquemas del país elegido (elegir país filtra sin enviar nada, WCAG 3.2.2). */
export function schemeOptions(schemes: readonly IdentifierScheme[], countryCode: string): SelectOption[] {
  return schemes
    .filter((scheme) => scheme.countryCode === countryCode)
    .map((scheme) => ({
      id: scheme.code,
      name: scheme.name,
    }));
}

export function findScheme(schemes: readonly IdentifierScheme[], countryCode: string, schemeCode: string): IdentifierScheme | undefined {
  return schemes.find((scheme) => scheme.code === schemeCode && scheme.countryCode === countryCode);
}

/** Campo al que pertenece un error `422` del identificador (UX-MDM-001 §6.1, columna «Dónde»). */
export function identifierProblemField(error: unknown): 'schemeCode' | 'value' | null {
  switch (problemFrom(error)?.code) {
    case 'party.identifier.scheme_unknown':
    case 'party.identifier.scheme_not_allowed':
      return 'schemeCode';
    case 'party.identifier.invalid_format':
    case 'party.identifier.check_digit_invalid':
      return 'value';
    default:
      return null;
  }
}

/** Mensaje de un error `422` del identificador, con el país y la pista del esquema elegidos. */
export function identifierProblemText(error: unknown, scheme: IdentifierScheme | undefined, country: string, nameOf: CountryNameOf): string {
  return problemSentence(error, {
    countryName: nameOf(country),
    ...(scheme === undefined
      ? {}
      : {
          scheme: {
            name: scheme.name,
            hint: schemeFailureText(scheme),
          },
        }),
  });
}

/**
 * `409` `party.identifier.duplicate` (UX-MDM-001 §6.1): «Este identificador ya pertenece a otra organización:
 * {código} · {razón social} ({estado}).». Sin la organización encontrada, la forma sin datos.
 */
export function duplicateText(owner: PartySummary | null): string {
  if (owner === null) return COMMON_TEXTS.identifierTaken;
  return COMMON_TEXTS.identifierTakenBy(owner.code, owner.legalName, PARTY_STATUS_DISPLAY[owner.status].text.toLocaleLowerCase(getLocale()));
}
