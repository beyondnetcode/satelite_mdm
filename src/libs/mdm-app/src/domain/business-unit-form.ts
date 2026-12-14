import {
  BUSINESS_UNIT_DESCRIPTION_MAX,
  BUSINESS_UNIT_NAME_MAX,
  isValidBusinessUnitCode,
  normalizeBusinessUnitCode,
  type BusinessUnit,
  type BusinessUnitInput,
  type CreateBusinessUnitRequest,
} from '@mdm/contracts';

/**
 * Formulario de alta y edición de una unidad de negocio (P-MDM-10; C-28, C-29; PROP-MDM-006 §3.6). Mismo patrón que los
 * tipos de contacto: el código se normaliza, es inmutable y no se reutiliza.
 */
export interface BusinessUnitDraft {
  /** Solo en el alta. */
  readonly code: string;
  readonly name: string;
  readonly description: string;
}

export const BUSINESS_UNIT_FIELDS = ['code', 'name', 'description'] as const;
export type BusinessUnitField = (typeof BUSINESS_UNIT_FIELDS)[number];

export type BusinessUnitIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** No cumple el patrón (`business_unit.code_invalid`). */
  | { readonly kind: 'code_format' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`business_unit.code_duplicate`). */
  | { readonly kind: 'taken' };

export type BusinessUnitIssues = Partial<Record<BusinessUnitField, BusinessUnitIssue>>;

export function emptyBusinessUnitDraft(): BusinessUnitDraft {
  return { code: '', name: '', description: '' };
}

export function draftFromBusinessUnit(unit: BusinessUnit): BusinessUnitDraft {
  return { code: unit.code, name: unit.name, description: unit.description ?? '' };
}

export function isBusinessUnitDraftDirty(initial: BusinessUnitDraft, draft: BusinessUnitDraft): boolean {
  return BUSINESS_UNIT_FIELDS.some((key) => initial[key] !== draft[key]);
}

export interface BusinessUnitRules {
  readonly creating: boolean;
  /** Códigos del catálogo cargado, activos e inactivos. */
  readonly takenCodes: readonly string[];
}

function checkCode(code: string, rules: BusinessUnitRules): BusinessUnitIssue | undefined {
  if (!rules.creating) return undefined;
  const normalized = normalizeBusinessUnitCode(code);
  if (normalized === '') return { kind: 'required' };
  if (!isValidBusinessUnitCode(normalized)) return { kind: 'code_format' };
  return rules.takenCodes.includes(normalized) ? { kind: 'taken' } : undefined;
}

function checkName(name: string): BusinessUnitIssue | undefined {
  const clean = name.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > BUSINESS_UNIT_NAME_MAX ? { kind: 'too_long' } : undefined;
}

export function validateBusinessUnitDraft(draft: BusinessUnitDraft, rules: BusinessUnitRules): BusinessUnitIssues {
  const issues: Record<BusinessUnitField, BusinessUnitIssue | undefined> = {
    code: checkCode(draft.code, rules),
    name: checkName(draft.name),
    description: draft.description.trim().length > BUSINESS_UNIT_DESCRIPTION_MAX ? { kind: 'too_long' } : undefined,
  };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

export function toBusinessUnitInput(draft: BusinessUnitDraft): BusinessUnitInput {
  const description = draft.description.trim();
  return { name: draft.name.trim(), description: description === '' ? null : description };
}

export function toCreateBusinessUnitRequest(draft: BusinessUnitDraft): CreateBusinessUnitRequest {
  return { ...toBusinessUnitInput(draft), code: normalizeBusinessUnitCode(draft.code) };
}
