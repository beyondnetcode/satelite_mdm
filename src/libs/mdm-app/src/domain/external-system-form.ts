import {
  EXTERNAL_SYSTEM_DESCRIPTION_MAX,
  EXTERNAL_SYSTEM_NAME_MAX,
  isValidExternalEntryCode,
  isSuiteSystemCode,
  isValidExternalSystemCode,
  normalizeExternalEntryCode,
  normalizeExternalSystemCode,
  type CreateExternalSystemRequest,
  type ExternalObjectKind,
  type ExternalSystem,
  type ExternalSystemEntry,
  type ExternalSystemInput,
  type ExternalSystemObjectTypeInput,
  type SystemOrigin,
} from '@mdm/contracts';

/**
 * Formulario de alta y edición de un sistema externo (C-10, C-11, G-564). Las reglas anticipan las del contrato
 * (§3.7); el servidor decide igualmente. Devuelven el problema, no el texto: el texto es de la presentación.
 */
export interface EntryDraft {
  /** Identidad local de la fila (clave de React): no viaja. */
  readonly rowId: string;
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
  /** Ya existe en el servidor: su código no cambia y no se puede quitar, solo desactivar («nada se quita»). */
  readonly existing: boolean;
  /** Solo en un tipo de objeto (0.13.0, G-763): a qué objetos de MDM se aplica. En una instancia va vacío y no viaja. */
  readonly appliesTo: readonly ExternalObjectKind[];
}

export interface ExternalSystemDraft {
  /** Solo en el alta: después el código es inmutable. */
  readonly code: string;
  readonly name: string;
  readonly description: string;
  /**
   * Procedencia (PROP-MDM-006 §3.4, DA-18): `INTERNAL` solo con una sigla de la suite y no cambia; entre `GROUP` y `CUSTOMER`
   * se corrige al editar.
   */
  readonly origin: SystemOrigin;
  /** ¿Destino de una referencia externa (PROP-MDM-001 O-3)? Sin referencias, puede no tener tipos de objeto. */
  readonly acceptsReferences: boolean;
  readonly instances: readonly EntryDraft[];
  readonly objectTypes: readonly EntryDraft[];
}

export type EntryList = 'instances' | 'objectTypes';

export type ExternalSystemIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** No cumple el patrón del código (`external_system.*code_invalid`). */
  | { readonly kind: 'code_format' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`external_system.code_duplicate`). */
  | { readonly kind: 'taken' }
  /** Repetido dentro de su lista (`external_system.*_duplicate`). */
  | { readonly kind: 'duplicate' }
  /** Un tipo de objeto sin ningún objeto marcado en «Se aplica a» (0.13.0). */
  | { readonly kind: 'applies_required' }
  /** Un sistema activo que admite referencias sin ningún tipo de objeto activo (`external_system.object_type_required`, G-770). */
  | { readonly kind: 'type_required' }
  /** `INTERNAL` con un código que no es sigla de la suite (`external_system.internal_code_unknown`). */
  | { readonly kind: 'internal_code_unknown' };

/** Errores por clave: `code`, `name`, `description` y `instances.2.code`, `objectTypes.0.name`… */
export type ExternalSystemErrors = Readonly<Record<string, ExternalSystemIssue>>;

let rowSequence = 0;
function nextRowId(): string {
  rowSequence += 1;
  return `fila-${rowSequence}`;
}

export function newEntryDraft(): EntryDraft {
  return { rowId: nextRowId(), code: '', name: '', isActive: true, existing: false, appliesTo: [] };
}

/**
 * Un alta nace sin referencias externas ni tipos de objeto (G-1799): el mapeo de códigos con terceros pasa a XMS y la
 * pantalla ya no los ofrece. Sin referencias, el servidor no exige tipos de objeto (PROP-MDM-001 O-3).
 */
export function emptyExternalSystemDraft(): ExternalSystemDraft {
  return { code: '', name: '', description: '', origin: 'CUSTOMER', acceptsReferences: false, instances: [], objectTypes: [] };
}

function entryDraft(entry: ExternalSystemEntry & { readonly appliesTo?: readonly ExternalObjectKind[] }): EntryDraft {
  return { rowId: nextRowId(), code: entry.code, name: entry.name, isActive: entry.isActive, existing: true, appliesTo: entry.appliesTo ?? [] };
}

export function draftFromExternalSystem(system: ExternalSystem): ExternalSystemDraft {
  return {
    code: system.code,
    name: system.name,
    description: system.description ?? '',
    origin: system.origin,
    acceptsReferences: system.acceptsReferences,
    instances: system.instances.map(entryDraft),
    objectTypes: system.objectTypes.map(entryDraft),
  };
}

export interface ExternalSystemRules {
  readonly creating: boolean;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  /**
   * ¿El sistema estará activo al guardar? Un alta nace activa; una edición, según su estado. Solo entonces exige un tipo de
   * objeto activo (G-770); un sistema desactivado puede quedarse sin ellos.
   */
  readonly active: boolean;
}

function entryErrors(list: EntryList, entries: readonly EntryDraft[]): Record<string, ExternalSystemIssue> {
  const errors: Record<string, ExternalSystemIssue> = {};
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    if (!entry.existing) {
      const code = normalizeExternalEntryCode(entry.code);
      if (code === '') errors[`${list}.${index}.code`] = { kind: 'required' };
      else if (!isValidExternalEntryCode(code)) errors[`${list}.${index}.code`] = { kind: 'code_format' };
      else if (seen.has(code)) errors[`${list}.${index}.code`] = { kind: 'duplicate' };
    }
    seen.add(normalizeExternalEntryCode(entry.code));
    const name = entry.name.trim();
    if (name === '') errors[`${list}.${index}.name`] = { kind: 'required' };
    else if (name.length > EXTERNAL_SYSTEM_NAME_MAX) errors[`${list}.${index}.name`] = { kind: 'too_long' };
    if (list === 'objectTypes' && entry.appliesTo.length === 0) errors[`${list}.${index}.appliesTo`] = { kind: 'applies_required' };
  });
  return errors;
}

/** G-770: un sistema activo que admite referencias necesita al menos un tipo de objeto activo (O-3 lo relaja para el resto). */
function typeRequiredError(draft: ExternalSystemDraft, rules: ExternalSystemRules): Record<string, ExternalSystemIssue> {
  return rules.active && draft.acceptsReferences && !draft.objectTypes.some((entry) => entry.isActive) ? { objectTypes: { kind: 'type_required' } } : {};
}

/** Solo una sigla de la suite es `INTERNAL` (PROP-MDM-001 O-2, opción A). */
function originError(draft: ExternalSystemDraft, rules: ExternalSystemRules): Record<string, ExternalSystemIssue> {
  if (!rules.creating || draft.origin !== 'INTERNAL') return {};
  const code = normalizeExternalSystemCode(draft.code);
  return code !== '' && isValidExternalSystemCode(code) && !isSuiteSystemCode(code) ? { origin: { kind: 'internal_code_unknown' } } : {};
}

/** Orden del formulario: el del resumen de errores. */
export function validateExternalSystemDraft(draft: ExternalSystemDraft, rules: ExternalSystemRules): ExternalSystemErrors {
  const errors: Record<string, ExternalSystemIssue> = {};
  if (rules.creating) {
    const code = normalizeExternalSystemCode(draft.code);
    if (code === '') errors.code = { kind: 'required' };
    else if (!isValidExternalSystemCode(code)) errors.code = { kind: 'code_format' };
    else if (rules.takenCodes.includes(code)) errors.code = { kind: 'taken' };
  }
  Object.assign(errors, originError(draft, rules));
  const name = draft.name.trim();
  if (name === '') errors.name = { kind: 'required' };
  else if (name.length > EXTERNAL_SYSTEM_NAME_MAX) errors.name = { kind: 'too_long' };
  if (draft.description.trim().length > EXTERNAL_SYSTEM_DESCRIPTION_MAX) errors.description = { kind: 'too_long' };
  return { ...errors, ...entryErrors('instances', draft.instances), ...typeRequiredError(draft, rules), ...entryErrors('objectTypes', draft.objectTypes) };
}

function toEntryInput(entry: EntryDraft): { readonly code: string; readonly name: string; readonly isActive: boolean } {
  return { code: normalizeExternalEntryCode(entry.code), name: entry.name.trim(), isActive: entry.isActive };
}

function toObjectTypeInput(entry: EntryDraft): ExternalSystemObjectTypeInput {
  return { ...toEntryInput(entry), appliesTo: entry.appliesTo.toSorted() };
}

/** Cuerpo de C-11: con la procedencia y `acceptsReferences` (omitidos conservarían el valor; la web los envía siempre). */
export function toExternalSystemInput(draft: ExternalSystemDraft): ExternalSystemInput {
  const description = draft.description.trim();
  return {
    name: draft.name.trim(),
    description: description === '' ? null : description,
    instances: draft.instances.map(toEntryInput),
    objectTypes: draft.objectTypes.map(toObjectTypeInput),
    origin: draft.origin,
    acceptsReferences: draft.acceptsReferences,
  };
}

/** Cuerpo de C-10. */
export function toCreateExternalSystemRequest(draft: ExternalSystemDraft): CreateExternalSystemRequest {
  return { code: normalizeExternalSystemCode(draft.code), ...toExternalSystemInput(draft) };
}

/** ¿Hay cambios frente a como se abrió? Ignora la identidad local de las filas. */
export function isExternalSystemDraftDirty(initial: ExternalSystemDraft, current: ExternalSystemDraft): boolean {
  const entries = (list: readonly EntryDraft[]) => list.map((entry) => [entry.code, entry.name, entry.isActive, entry.existing, entry.appliesTo.toSorted()]);
  const plain = (draft: ExternalSystemDraft) =>
    JSON.stringify([draft.code, draft.name, draft.description, draft.origin, draft.acceptsReferences, entries(draft.instances), entries(draft.objectTypes)]);
  return plain(initial) !== plain(current);
}

/** Cuántas instancias y tipos activos tiene: para el resumen de la tabla. */
export function activeCount(entries: readonly ExternalSystemEntry[]): number {
  return entries.filter((entry) => entry.isActive).length;
}
