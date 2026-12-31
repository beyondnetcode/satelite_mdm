import type { ChoiceField } from './reference-form.ts';
import {
  SERVICE_CODE_PATTERN,
  normalizeServiceCode,
  type CreateServiceRequest,
  type Service,
  type TaxTreatmentInput,
  type UpdateServiceRequest,
  type UsageInput,
  type UsageKind,
} from '@mdm/contracts';

/**
 * Formularios del maestro de servicios (UI-MDM-003 §3 y §4): borradores como texto de los campos, validación local
 * que anticipa al servidor y traducción a las peticiones del contrato (S-02, S-04, S-13 y S-18). El servidor decide
 * igualmente; los errores devuelven el problema, no el texto.
 */

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type ServiceIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long'; readonly max: number }
  /** El código normalizado no cumple el patrón (`SU-SRV-03`). */
  | { readonly kind: 'code_format' }
  | { readonly kind: 'date_invalid' }
  /** «Hasta» anterior a «desde» (`INV-SRV-09`). */
  | { readonly kind: 'before'; readonly from: string }
  /** Ningún uso marcado (`INV-SRV-02`). */
  | { readonly kind: 'usage_required' }
  /** Detracción sin afectación. */
  | { readonly kind: 'affectation_required' };

/** Los ocho campos descriptivos (S-04). */
export interface DescriptiveDraft {
  readonly name: string;
  readonly invoiceDescription: string;
  readonly categoryCode: string;
  readonly unitOfMeasureCode: string;
  readonly additionalDataProfileCode: string;
  /** «Es servicio integral logístico» (decisión del propietario del 2026-11-04; sustituye al paquete). */
  readonly isIntegratedLogisticsService: boolean;
  readonly validFrom: string;
  readonly validTo: string;
}

export type DescriptiveField = keyof DescriptiveDraft;

/** Tributación de un uso en el alta o al añadir un uso o un tratamiento. Afectación vacía: sin tratamiento. */
export interface TreatmentDraft {
  readonly countryCode: string;
  readonly taxAffectationTypeCode: string;
  readonly detractionCode: string;
  readonly validFrom: string;
}

export type TreatmentField = keyof TreatmentDraft;

export interface ServiceDraft extends DescriptiveDraft {
  readonly code: string;
  readonly sale: boolean;
  readonly purchase: boolean;
  /** Solo con «Compra». */
  readonly supplierRoleTypeCode: string;
  readonly saleTax: TreatmentDraft;
  readonly purchaseTax: TreatmentDraft;
}

/** Campo del alta: los descriptivos, el código, los usos y la tributación por uso (`saleTax.validFrom`). */
export type ServiceField = DescriptiveField | ChoiceField | 'code' | 'usages' | 'supplierRoleTypeCode' | `${'saleTax' | 'purchaseTax'}.${TreatmentField}`;

export interface Issue<F extends string> {
  readonly field: F;
  readonly issue: ServiceIssue;
}

/** Tributación por rellenar; el país con el que nace es el del tenant y la persona lo cambia. */
export function emptyTreatment(countryCode: string, validFrom: string): TreatmentDraft {
  return { countryCode, taxAffectationTypeCode: '', detractionCode: '', validFrom };
}

export function emptyServiceDraft(countryCode: string): ServiceDraft {
  return {
    code: '',
    name: '',
    invoiceDescription: '',
    categoryCode: '',
    unitOfMeasureCode: '',
    additionalDataProfileCode: '',
    isIntegratedLogisticsService: false,
    validFrom: '',
    validTo: '',
    sale: true,
    purchase: false,
    supplierRoleTypeCode: '',
    saleTax: emptyTreatment(countryCode, ''),
    purchaseTax: emptyTreatment(countryCode, ''),
  };
}

/** Borrador de edición con los datos de la ficha. */
export function descriptiveDraftOf(service: Service): DescriptiveDraft {
  return {
    name: service.name,
    invoiceDescription: service.invoiceDescription ?? '',
    categoryCode: service.categoryCode,
    unitOfMeasureCode: service.unitOfMeasureCode,
    additionalDataProfileCode: service.additionalDataProfileCode ?? '',
    isIntegratedLogisticsService: service.isIntegratedLogisticsService,
    validFrom: service.validFrom ?? '',
    validTo: service.validTo ?? '',
  };
}

function isDate(value: string): boolean {
  return CIVIL_DATE.test(value) && Number.isFinite(Date.parse(value));
}

function textIssue(value: string, max: number, required: boolean): ServiceIssue | null {
  const clean = value.trim();
  if (required && clean === '') return { kind: 'required' };
  return clean.length > max ? { kind: 'too_long', max } : null;
}

function dateIssues<F extends string>(fields: { readonly from: F; readonly to: F }, from: string, to: string): Array<Issue<F>> {
  const issues: Array<Issue<F>> = [];
  if (from !== '' && !isDate(from)) issues.push({ field: fields.from, issue: { kind: 'date_invalid' } });
  if (to !== '' && !isDate(to)) issues.push({ field: fields.to, issue: { kind: 'date_invalid' } });
  else if (to !== '' && isDate(from) && to < from) issues.push({ field: fields.to, issue: { kind: 'before', from } });
  return issues;
}

export function validateDescriptive(draft: DescriptiveDraft): Array<Issue<DescriptiveField>> {
  const issues: Array<Issue<DescriptiveField>> = [];
  const name = textIssue(draft.name, 200, true);
  if (name !== null) issues.push({ field: 'name', issue: name });
  const description = textIssue(draft.invoiceDescription, 250, false);
  if (description !== null) issues.push({ field: 'invoiceDescription', issue: description });
  if (draft.categoryCode === '') issues.push({ field: 'categoryCode', issue: { kind: 'required' } });
  if (draft.unitOfMeasureCode === '') issues.push({ field: 'unitOfMeasureCode', issue: { kind: 'required' } });
  return [...issues, ...dateIssues({ from: 'validFrom', to: 'validTo' }, draft.validFrom, draft.validTo)];
}

/** Un tratamiento opcional: con detracción exige afectación; la fecha, si la hay, válida. */
export function validateTreatment<F extends string>(draft: TreatmentDraft, field: (name: TreatmentField) => F, required = false): Array<Issue<F>> {
  const issues: Array<Issue<F>> = [];
  if (draft.taxAffectationTypeCode === '' && (required || draft.detractionCode !== '')) {
    issues.push({ field: field('taxAffectationTypeCode'), issue: required ? { kind: 'required' } : { kind: 'affectation_required' } });
  }
  if (draft.validFrom !== '' && !isDate(draft.validFrom)) issues.push({ field: field('validFrom'), issue: { kind: 'date_invalid' } });
  return issues;
}

export function validateServiceDraft(draft: ServiceDraft): Array<Issue<ServiceField>> {
  const issues: Array<Issue<ServiceField>> = [];
  const code = draft.code.trim();
  if (code === '') issues.push({ field: 'code', issue: { kind: 'required' } });
  else if (!SERVICE_CODE_PATTERN.test(normalizeServiceCode(code))) issues.push({ field: 'code', issue: { kind: 'code_format' } });
  issues.push(...validateDescriptive(draft));
  if (!draft.sale && !draft.purchase) issues.push({ field: 'usages', issue: { kind: 'usage_required' } });
  if (draft.sale) issues.push(...validateTreatment<ServiceField>(draft.saleTax, (name) => `saleTax.${name}`));
  if (draft.purchase) issues.push(...validateTreatment<ServiceField>(draft.purchaseTax, (name) => `purchaseTax.${name}`));
  return issues;
}

const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/** Tratamiento de entrada; `validFrom` vacío toma el inicio del servicio y, si tampoco hay, hoy (servidor). */
export function toTreatmentInput(draft: TreatmentDraft, fallbackFrom: string | null): TaxTreatmentInput {
  return {
    countryCode: draft.countryCode,
    taxAffectationTypeCode: draft.taxAffectationTypeCode,
    detractionCode: orNull(draft.detractionCode),
    validFrom: orNull(draft.validFrom) ?? fallbackFrom,
    validTo: null,
  };
}

function usageInput(kind: UsageKind, draft: ServiceDraft): UsageInput {
  const tax = kind === 'SALE' ? draft.saleTax : draft.purchaseTax;
  return {
    kind,
    requiredSupplierRoleTypeCode: kind === 'PURCHASE' ? orNull(draft.supplierRoleTypeCode) : null,
    taxTreatments: tax.taxAffectationTypeCode === '' ? [] : [toTreatmentInput(tax, orNull(draft.validFrom))],
  };
}

export function toUpdateRequest(draft: DescriptiveDraft): UpdateServiceRequest {
  return {
    name: draft.name.trim(),
    invoiceDescription: orNull(draft.invoiceDescription),
    categoryCode: draft.categoryCode,
    unitOfMeasureCode: draft.unitOfMeasureCode,
    additionalDataProfileCode: orNull(draft.additionalDataProfileCode),
    isIntegratedLogisticsService: draft.isIntegratedLogisticsService,
    validFrom: orNull(draft.validFrom),
    validTo: orNull(draft.validTo),
  };
}

export function toCreateRequest(draft: ServiceDraft): CreateServiceRequest {
  const kinds: UsageKind[] = [...(draft.sale ? (['SALE'] as const) : []), ...(draft.purchase ? (['PURCHASE'] as const) : [])];
  return { code: draft.code, ...toUpdateRequest(draft), usages: kinds.map((kind) => usageInput(kind, draft)) };
}

/** ¿Escribió algo? Cancelar con cambios pide confirmación. */
export function isServiceDraftTouched(initial: ServiceDraft, draft: ServiceDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(initial);
}
