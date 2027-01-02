import { hasProblemCode, type IdentifierScheme } from '@mdm/contracts';
import type { OrganizationDraft, OrganizationField, OrganizationIssue } from '../../../domain/organization-form.ts';
import { ROLE_FIELDS, roleField } from '../../../domain/organization-form.ts';
import { fieldMessage, type FieldKind, type RoleNames } from '../../common/field-messages.ts';
import { findScheme, identifierProblemField, identifierProblemText, type CountryNameOf } from '../../common/identifier-display.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { locationRejection } from '../party/location-problems.ts';

export type OrganizationErrors = Partial<Record<OrganizationField, string>>;

const ROLE_FIELD = /^role-\d+-(roleTypeCode|companyPartyId|validFrom|validTo)$/;
const ROLE_KIND: Readonly<Record<string, FieldKind>> = {
  roleTypeCode: 'roleTypeCode',
  companyPartyId: 'organization',
  validFrom: 'date',
  validTo: 'validTo',
};
const FIXED_KIND: Readonly<Partial<Record<OrganizationField, FieldKind>>> = {
  code: 'code',
  legalName: 'legalName',
  tradeName: 'tradeName',
  countryCode: 'countryCode',
  schemeCode: 'schemeCode',
  value: 'value',
  validFrom: 'date',
  locationCountryCode: 'addressCountry',
  locationPlaceId: 'geoPlace',
};

/** Clase de mensaje de cada campo del formulario. */
export function kindOf(field: OrganizationField): FieldKind {
  const role = ROLE_FIELD.exec(field);
  return (role === null ? FIXED_KIND[field] : ROLE_KIND[role[1] ?? '']) ?? 'value';
}

export function messagesOf(issues: readonly OrganizationIssue[], roleNames: RoleNames): OrganizationErrors {
  const errors: OrganizationErrors = {};
  for (const { field, issue } of issues) errors[field] ??= fieldMessage(kindOf(field), issue, roleNames);
  return errors;
}

const SERVER_FIELD: Readonly<Record<string, OrganizationField>> = {
  code: 'code',
  legalName: 'legalName',
  tradeName: 'tradeName',
  'primaryIdentifier.countryCode': 'countryCode',
  'primaryIdentifier.schemeCode': 'schemeCode',
  'primaryIdentifier.value': 'value',
  'primaryIdentifier.validFrom': 'validFrom',
};

const SERVER_ROLE_FIELD = /^roles\[(\d+)\]\.(roleTypeCode|companyPartyId|validFrom|validTo)$/;

/** Campo del formulario que nombra el `errors` de un `400` (`roles[0].validTo` → la fila de ese rol). */
function formFieldOf(serverField: string, draft: OrganizationDraft): OrganizationField | null {
  const fixed = SERVER_FIELD[serverField];
  if (fixed !== undefined) return fixed;
  const role = SERVER_ROLE_FIELD.exec(serverField);
  const row = role === null ? undefined : draft.roles[Number(role[1])];
  const field = ROLE_FIELDS.find((item) => item === role?.[2]);
  return row === undefined || field === undefined ? null : roleField(row.key, field);
}

/** El servidor no dice de qué rol es la empresa que rechaza: solo se señala si todos los que llevan una llevan la misma. */
function companyRejection(error: unknown, { roles }: OrganizationDraft): OrganizationErrors | null {
  if (!hasProblemCode(error, 'party.role.company_invalid')) return null;
  const scoped = roles.filter((role) => role.companyPartyId !== '');
  if (new Set(scoped.map((role) => role.companyPartyId)).size !== 1) return null;
  return Object.fromEntries(scoped.map((role) => [roleField(role.key, 'companyPartyId'), problemSentence(error)]));
}

/**
 * Error del alta → campo y mensaje (UX-MDM-001 §4.2 y §6.1, «Dónde»). `null` si no tiene campo: va en el aviso del
 * formulario. El duplicado se trata aparte (aviso con la organización existente).
 */
export function rejectionErrors(error: unknown, draft: OrganizationDraft, schemes: readonly IdentifierScheme[], countryNameOf: CountryNameOf): OrganizationErrors | null {
  if (hasProblemCode(error, 'party.code_not_unique')) return { code: problemSentence(error) };
  const company = companyRejection(error, draft);
  if (company !== null) return company;
  // D-1057: los `422` y `400` de la ubicación, en su campo y con su texto.
  const location = locationRejection(error);
  if (location !== null) {
    return {
      ...(location.countryCode === undefined ? {} : { locationCountryCode: location.countryCode }),
      ...(location.placeId === undefined ? {} : { locationPlaceId: location.placeId }),
    };
  }
  const identifierField = identifierProblemField(error);
  if (identifierField !== null) {
    return {
      [identifierField]: identifierProblemText(error, findScheme(schemes, draft.countryCode, draft.schemeCode), draft.countryCode, countryNameOf),
    };
  }
  const invalid = serverFieldIssue(error);
  const field = invalid === null ? null : formFieldOf(invalid.field, draft);
  return invalid === null || field === null ? null : { [field]: fieldMessage(kindOf(field), invalid.issue) };
}
