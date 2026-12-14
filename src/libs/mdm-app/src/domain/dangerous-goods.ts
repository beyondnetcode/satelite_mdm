import {
  DANGEROUS_GOODS_DESCRIPTION_MAX,
  DANGEROUS_GOODS_DIVISION_CODE_PATTERN,
  DANGEROUS_GOODS_NAME_MAX,
  isDangerousGoodsSelectable,
  isLogisticsCurrent,
  normalizeDangerousGoodsCode,
  type DangerousGoodsClass,
  type DangerousGoodsClassChange,
  type DangerousGoodsDivision,
  type DangerousGoodsDivisionInput,
  type LogisticsCatalogItem,
} from '@mdm/contracts';
import { isPendingValidation, type CatalogIssue } from './logistics-catalog.ts';

/**
 * Clases IMO en la interfaz (API-MDM-005 0.6.0 §3.7 y §3.8): los indicadores de la cabecera, el código propuesto para un
 * IMO nuevo y los formularios de la categoría y del IMO. Las reglas anticipan las del contrato; el servidor decide
 * igualmente. Devuelven el problema, no el texto.
 */

// --- Indicadores de la cabecera ---

type Validity = Pick<LogisticsCatalogItem, 'validFrom' | 'validTo'>;

/** ¿La vigencia del IMO se sale de la de su categoría? Sin fecha es «desde siempre» o «sin fin». */
export function isOutsideClassValidity(division: Validity, cls: Validity): boolean {
  const startsBefore = cls.validFrom !== null && (division.validFrom === null || division.validFrom < cls.validFrom);
  const endsAfter = cls.validTo !== null && (division.validTo === null || division.validTo > cls.validTo);
  return startsBefore || endsAfter;
}

/** Activo cuya vigencia ya terminó: se sigue ofreciendo como activo, pero ningún sistema lo acepta hoy. */
function isExpired(item: LogisticsCatalogItem, today: string): boolean {
  return item.status === 'Active' && item.validTo !== null && item.validTo < today;
}

export interface IndicatorCount {
  readonly classes: number;
  readonly divisions: number;
}

export interface DangerousGoodsIndicators {
  /** Activos y vigentes; el IMO, además, con su categoría activa y vigente (lo que un consumidor ofrece, IC-07). */
  readonly complete: IndicatorCount;
  /** Sembrados que nadie validó todavía (su primera activación). */
  readonly pending: IndicatorCount;
  /** Activos con la vigencia vencida, o IMO activos cuya vigencia se sale de la de su categoría. */
  readonly observed: IndicatorCount;
}

export function dangerousGoodsIndicators(classes: readonly DangerousGoodsClass[], divisions: readonly DangerousGoodsDivision[], today: string): DangerousGoodsIndicators {
  const classOf = new Map(classes.map((cls) => [cls.code, cls]));
  const divisionComplete = (division: DangerousGoodsDivision): boolean => {
    const cls = classOf.get(division.classCode);
    return cls !== undefined && isDangerousGoodsSelectable({ ...division, class: cls }, today);
  };
  const divisionObserved = (division: DangerousGoodsDivision): boolean => {
    const cls = classOf.get(division.classCode);
    return isExpired(division, today) || (division.status === 'Active' && cls !== undefined && isOutsideClassValidity(division, cls));
  };
  return {
    complete: { classes: classes.filter((cls) => cls.status === 'Active' && isLogisticsCurrent(cls, today)).length, divisions: divisions.filter(divisionComplete).length },
    pending: { classes: classes.filter(isPendingValidation).length, divisions: divisions.filter(isPendingValidation).length },
    observed: { classes: classes.filter((cls) => isExpired(cls, today)).length, divisions: divisions.filter(divisionObserved).length },
  };
}

/** Motivo por el que una fila está observada, o `null`. */
export type ObservedReason = 'expired' | 'outsideClass';

export function observedReason(division: DangerousGoodsDivision, cls: DangerousGoodsClass | undefined, today: string): ObservedReason | null {
  if (isExpired(division, today)) return 'expired';
  return division.status === 'Active' && cls !== undefined && isOutsideClassValidity(division, cls) ? 'outsideClass' : null;
}

// --- Código propuesto ---

/** §3.8 regla 4: con divisiones, el IMO es `n.m` y se propone `n.`; sin ellas, es el código de la categoría. */
export function suggestedDivisionCode(cls: Pick<DangerousGoodsClass, 'code' | 'hasDivisions'>): string {
  return cls.hasDivisions ? `${cls.code}.` : cls.code;
}

// --- Formularios ---

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(value: string): boolean {
  return CIVIL_DATE.test(value) && Number.isFinite(Date.parse(value));
}

const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

function nameIssue(name: string): CatalogIssue | null {
  const clean = name.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > DANGEROUS_GOODS_NAME_MAX ? { kind: 'too_long', max: DANGEROUS_GOODS_NAME_MAX } : null;
}

function descriptionIssue(description: string): CatalogIssue | null {
  return description.trim().length > DANGEROUS_GOODS_DESCRIPTION_MAX ? { kind: 'too_long', max: DANGEROUS_GOODS_DESCRIPTION_MAX } : null;
}

/** La siembra oficial no fija vigencia: las dos fechas son opcionales. */
function validFromIssue(value: string): CatalogIssue | null {
  return value === '' || isDate(value) ? null : { kind: 'date_invalid' };
}

function validToIssue(validFrom: string, validTo: string): CatalogIssue | null {
  if (validTo === '') return null;
  if (!isDate(validTo)) return { kind: 'date_invalid' };
  return isDate(validFrom) && validTo < validFrom ? { kind: 'before' } : null;
}

function collect<F extends string>(issues: ReadonlyArray<readonly [F, CatalogIssue | null]>): Partial<Readonly<Record<F, CatalogIssue>>> {
  const found: Partial<Record<F, CatalogIssue>> = {};
  for (const [field, issue] of issues) if (issue !== null) found[field] = issue;
  return found;
}

// Categoría (DG-03): sin alta; el código y `hasDivisions` no cambian.

export interface DangerousGoodsClassDraft {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly validFrom: string;
  readonly validTo: string;
}

export type DangerousGoodsClassField = 'name' | 'description' | 'validFrom' | 'validTo';

export function draftFromDangerousGoodsClass(item: DangerousGoodsClass): DangerousGoodsClassDraft {
  return { code: item.code, name: item.name, description: item.description ?? '', validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

export function validateDangerousGoodsClassDraft(draft: DangerousGoodsClassDraft): Partial<Readonly<Record<DangerousGoodsClassField, CatalogIssue>>> {
  return collect<DangerousGoodsClassField>([
    ['name', nameIssue(draft.name)],
    ['description', descriptionIssue(draft.description)],
    ['validFrom', validFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de DG-03: repite el código; `hasDivisions` no viaja. */
export function toDangerousGoodsClassChange(draft: DangerousGoodsClassDraft): DangerousGoodsClassChange {
  return { code: draft.code, name: draft.name.trim(), description: orNull(draft.description), validFrom: orNull(draft.validFrom), validTo: orNull(draft.validTo) };
}

// IMO (DD-02 y DD-04).

export interface DangerousGoodsDivisionDraft {
  readonly code: string;
  /** `''` sin elegir. */
  readonly classCode: string;
  readonly name: string;
  readonly description: string;
  readonly validFrom: string;
  readonly validTo: string;
}

export type DangerousGoodsDivisionField = 'classCode' | 'code' | 'name' | 'description' | 'validFrom' | 'validTo';

export function emptyDangerousGoodsDivisionDraft(): DangerousGoodsDivisionDraft {
  return { code: '', classCode: '', name: '', description: '', validFrom: '', validTo: '' };
}

export function draftFromDangerousGoodsDivision(item: DangerousGoodsDivision): DangerousGoodsDivisionDraft {
  return { code: item.code, classCode: item.classCode, name: item.name, description: item.description ?? '', validFrom: item.validFrom ?? '', validTo: item.validTo ?? '' };
}

interface DivisionRules {
  readonly creating: boolean;
  /** Códigos de IMO cargados, activos e inactivos: un código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly classes: ReadonlyArray<Pick<DangerousGoodsClass, 'code' | 'hasDivisions'>>;
}

/** Reglas 1, 3, 4 y 5 de §3.8, en ese orden; la 2 (categoría) es del campo «Categoría». */
function divisionCodeIssue(draft: DangerousGoodsDivisionDraft, rules: DivisionRules): CatalogIssue | null {
  if (!rules.creating) return null;
  const code = normalizeDangerousGoodsCode(draft.code);
  if (code === '') return { kind: 'required' };
  if (!DANGEROUS_GOODS_DIVISION_CODE_PATTERN.test(code)) return { kind: 'imo_format' };
  const cls = rules.classes.find((item) => item.code === draft.classCode);
  if (cls !== undefined && code.slice(0, 1) !== cls.code) return { kind: 'class_mismatch', classCode: cls.code };
  if (cls !== undefined && cls.hasDivisions !== code.includes('.')) return { kind: 'shape_mismatch', classCode: cls.code, hasDivisions: cls.hasDivisions };
  return rules.takenCodes.includes(code) ? { kind: 'taken' } : null;
}

export function validateDangerousGoodsDivisionDraft(draft: DangerousGoodsDivisionDraft, rules: DivisionRules): Partial<Readonly<Record<DangerousGoodsDivisionField, CatalogIssue>>> {
  return collect<DangerousGoodsDivisionField>([
    ['classCode', rules.creating && draft.classCode === '' ? { kind: 'required' } : null],
    ['code', divisionCodeIssue(draft, rules)],
    ['name', nameIssue(draft.name)],
    ['description', descriptionIssue(draft.description)],
    ['validFrom', validFromIssue(draft.validFrom)],
    ['validTo', validToIssue(draft.validFrom, draft.validTo)],
  ]);
}

/** Cuerpo de DD-02 y DD-04: el `PUT` repite `code` y `classCode`. */
export function toDangerousGoodsDivisionInput(draft: DangerousGoodsDivisionDraft): DangerousGoodsDivisionInput {
  return {
    code: normalizeDangerousGoodsCode(draft.code),
    classCode: draft.classCode,
    name: draft.name.trim(),
    description: orNull(draft.description),
    validFrom: orNull(draft.validFrom),
    validTo: orNull(draft.validTo),
  };
}
