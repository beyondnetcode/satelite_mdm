import {
  CONTACT_TYPE_DESCRIPTION_MAX,
  CONTACT_TYPE_NAME_MAX,
  isValidContactTypeCode,
  normalizeContactTypeCode,
  type ContactType,
  type ContactTypeInput,
  type CreateContactTypeRequest,
} from '@mdm/contracts';

/**
 * Formulario de alta y edición de un tipo de contacto (P-MDM-09; C-20, C-21; API-MDM-002 0.20.0 §3.11). Mismo patrón
 * que los tipos de rol (D-046): el código se normaliza, es inmutable y no se reutiliza.
 */
export interface ContactTypeDraft {
  /** Solo en el alta. */
  readonly code: string;
  readonly name: string;
  readonly description: string;
}

export const CONTACT_TYPE_FIELDS = ['code', 'name', 'description'] as const;
export type ContactTypeField = (typeof CONTACT_TYPE_FIELDS)[number];

export type ContactTypeIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** No cumple el patrón (`contact_type.code_invalid`). */
  | { readonly kind: 'code_format' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`contact_type.code_duplicate`). */
  | { readonly kind: 'taken' };

export type ContactTypeIssues = Partial<Record<ContactTypeField, ContactTypeIssue>>;

export function emptyContactTypeDraft(): ContactTypeDraft {
  return { code: '', name: '', description: '' };
}

export function draftFromContactType(type: ContactType): ContactTypeDraft {
  return { code: type.code, name: type.name, description: type.description ?? '' };
}

export function isContactTypeDraftDirty(initial: ContactTypeDraft, draft: ContactTypeDraft): boolean {
  return CONTACT_TYPE_FIELDS.some((key) => initial[key] !== draft[key]);
}

export interface ContactTypeRules {
  readonly creating: boolean;
  /** Códigos del catálogo cargado, activos e inactivos. */
  readonly takenCodes: readonly string[];
}

function checkCode(code: string, rules: ContactTypeRules): ContactTypeIssue | undefined {
  if (!rules.creating) return undefined;
  const normalized = normalizeContactTypeCode(code);
  if (normalized === '') return { kind: 'required' };
  if (!isValidContactTypeCode(normalized)) return { kind: 'code_format' };
  return rules.takenCodes.includes(normalized) ? { kind: 'taken' } : undefined;
}

function checkName(name: string): ContactTypeIssue | undefined {
  const clean = name.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > CONTACT_TYPE_NAME_MAX ? { kind: 'too_long' } : undefined;
}

export function validateContactTypeDraft(draft: ContactTypeDraft, rules: ContactTypeRules): ContactTypeIssues {
  const issues: Record<ContactTypeField, ContactTypeIssue | undefined> = {
    code: checkCode(draft.code, rules),
    name: checkName(draft.name),
    description: draft.description.trim().length > CONTACT_TYPE_DESCRIPTION_MAX ? { kind: 'too_long' } : undefined,
  };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

export function toContactTypeInput(draft: ContactTypeDraft): ContactTypeInput {
  const description = draft.description.trim();
  return { name: draft.name.trim(), description: description === '' ? null : description };
}

export function toCreateContactTypeRequest(draft: ContactTypeDraft): CreateContactTypeRequest {
  return { ...toContactTypeInput(draft), code: normalizeContactTypeCode(draft.code) };
}
