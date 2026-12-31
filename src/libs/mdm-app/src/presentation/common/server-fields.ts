import { problemFrom } from '@mdm/contracts';
import type { FieldIssue } from '../../domain/field-rules.ts';

/** Campo del cuerpo que nombra un `400` `validation.failed` y su problema, si se reconoce. */
export interface ServerFieldIssue {
  /** Nombre del campo en el contrato (`legalName`, `primaryIdentifier.value`, `roles[0].validTo`). */
  readonly field: string;
  readonly issue: FieldIssue;
}

/**
 * Forma mal escrita: `validation.tax_establishment_code_invalid`, `validation.ubigeo_invalid`,
 * `validation.country_code_invalid` y la genérica `validation.pattern_mismatch` (API-MDM-005; los códigos UN/ECE y
 * tributarios de la unidad de medida en API-MDM-004).
 */
function isFormatCode(code: string): boolean {
  return code.endsWith('_invalid') || code === 'validation.pattern_mismatch';
}

/**
 * `400` `validation.failed` (API-MDM-002 §2): un solo campo con sus códigos `validation.*`. Los códigos concretos
 * no los fija el contrato (los del mock son supuestos): se reconocen por su forma. Lo que no se reconoce cae al
 * aviso genérico «Revisa los campos marcados.».
 */
export function serverFieldIssue(error: unknown): ServerFieldIssue | null {
  const problem = problemFrom(error);
  if (problem?.code !== 'validation.failed') return null;
  const [entry] = Object.entries(problem.errors);
  if (entry === undefined) return null;
  const [field, codes] = entry;
  const code = codes[0] ?? '';
  // `validation.required` (p. ej., el `PUT` de S-04 sin `isIntegratedLogisticsService`) es la forma genérica.
  if (code.endsWith('_required') || code === 'validation.required') return { field, issue: { kind: 'required' } };
  if (code.endsWith('_too_long')) return { field, issue: { kind: 'too_long' } };
  if (code === 'validation.date_invalid') return { field, issue: { kind: 'date_invalid' } };
  if (isFormatCode(code)) return { field, issue: { kind: 'format' } };
  return null;
}
