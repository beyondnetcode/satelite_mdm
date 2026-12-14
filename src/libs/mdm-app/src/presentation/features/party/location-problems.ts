import { problemFrom } from '@mdm/contracts';
import { validateLocationDraft, type LocationDraft, type LocationField } from '../../../domain/location-form.ts';
import { fieldMessage } from '../../common/field-messages.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { LOCATION_PROBLEM_TEXTS } from './texts.ts';

/** Mensajes de la ubicación propia de la organización (D-1057), comunes a «Editar ubicación» y al alta. */

type Errors = Partial<Record<LocationField, string>>;

function isLocationProblemCode(code: string): code is keyof typeof LOCATION_PROBLEM_TEXTS {
  return Object.hasOwn(LOCATION_PROBLEM_TEXTS, code);
}

/**
 * `422` de la ubicación (D-1057) → campo y texto propio («ubicación», no «dirección»); `400` de `location.*` → su
 * campo. `null` si no es de la ubicación: va al aviso del formulario.
 */
export function locationRejection(error: unknown, prefix = 'location.'): Errors | null {
  const code = problemFrom(error)?.code ?? '';
  if (isLocationProblemCode(code)) {
    const { field, text } = LOCATION_PROBLEM_TEXTS[code];
    return field === 'country' ? { countryCode: text } : { placeId: text };
  }
  const invalid = serverFieldIssue(error);
  if (invalid?.field === `${prefix}countryCode`) return { countryCode: fieldMessage('addressCountry', invalid.issue) };
  if (invalid?.field === `${prefix}placeId`) return { placeId: fieldMessage('geoPlace', invalid.issue) };
  return null;
}

/** Mensajes locales: país sin elegir es «sin ubicación»; con escalera, el último nivel es obligatorio. */
export function locationErrors(draft: LocationDraft, placeRequired: boolean): Errors {
  const issues = validateLocationDraft(draft, { placeRequired });
  return issues.placeId === undefined ? {} : { placeId: fieldMessage('geoPlace', issues.placeId) };
}

