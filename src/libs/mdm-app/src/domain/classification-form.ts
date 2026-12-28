import type { ClassificationScheme, ClassifyPartyRequest, Party, PartyClassification } from '@mdm/contracts';
import { checkDate, type FieldIssue } from './field-rules.ts';

/* Clasificación del socio de negocio (D-074): lo que es, con vigencia; como mucho una vigente por esquema (`INV-PTY-35`). */

export interface ClassificationDraft {
  readonly schemeCode: string;
  readonly value: string;
  /** Vacío es hoy. */
  readonly validFrom: string;
}

export type ClassificationField = keyof ClassificationDraft;
export const CLASSIFICATION_FIELDS: readonly ClassificationField[] = ['schemeCode', 'value', 'validFrom'];

export function validateClassification(draft: ClassificationDraft): Partial<Record<ClassificationField, FieldIssue>> {
  const found: Array<readonly [ClassificationField, FieldIssue | null]> = [
    ['schemeCode', draft.schemeCode === '' ? { kind: 'required' } : null],
    ['value', draft.value === '' ? { kind: 'required' } : null],
    ['validFrom', checkDate(draft.validFrom, { required: false, notBefore: null })],
  ];
  return Object.fromEntries(found.filter(([, issue]) => issue !== null));
}

/** La del mismo esquema que sigue abierta o llega hasta la fecha: la nueva la reemplaza. */
export function replacedBy(draft: ClassificationDraft, classifications: Party['classifications'], today: string): PartyClassification | null {
  const from = draft.validFrom === '' ? today : draft.validFrom;
  return classifications.find((item) => item.schemeCode === draft.schemeCode && (item.validTo === null || item.validTo >= from)) ?? null;
}

export function toClassifyRequest(draft: ClassificationDraft, replaces: boolean): ClassifyPartyRequest {
  return { schemeCode: draft.schemeCode, value: draft.value, validFrom: draft.validFrom === '' ? null : draft.validFrom, replacesCurrent: replaces };
}

/** Pasada: su «hasta» ya venció. */
export function isPastClassification(item: Pick<PartyClassification, 'validTo'>, today: string): boolean {
  return item.validTo !== null && item.validTo < today;
}

/** Nombres del catálogo (C-37); sin él, los códigos. */
export function classificationNames(item: Pick<PartyClassification, 'schemeCode' | 'value'>, schemes: readonly ClassificationScheme[]): { readonly scheme: string; readonly value: string } {
  const scheme = schemes.find((candidate) => candidate.code === item.schemeCode);
  return { scheme: scheme?.name ?? item.schemeCode, value: scheme?.values.find((candidate) => candidate.code === item.value)?.name ?? item.value };
}
