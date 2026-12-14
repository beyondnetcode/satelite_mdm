import {
  activeEntries,
  applicableObjectTypes,
  findExternalSystem,
  type Establishment,
  type ExternalObjectKind,
  type ExternalKeyFilter,
  type ExternalReference,
  type ExternalSystem,
  type LinkExternalReferenceRequest,
  type MdmObjectType,
} from '@mdm/contracts';
import { checkText, type FieldIssue } from './field-rules.ts';

/**
 * Borrador de D-MDM-07 «Vincular referencia externa» (US-MDM-012; UX-MDM-001 §4.5 y §5.6). Desde 0.6.0 (G-564), el
 * sistema, la instancia y el tipo de objeto se eligen del catálogo de sistemas externos (C-09), encadenados: la
 * instancia solo existe si el sistema las declara; la clave sigue siendo texto libre.
 */
export interface ReferenceDraft {
  /** `'PARTY'` o el id de un establecimiento no cerrado. */
  readonly target: string;
  readonly systemCode: string;
  /** Vacío si el sistema no declara instancias. */
  readonly systemInstance: string;
  readonly externalObjectType: string;
  readonly externalKey: string;
}

export const PARTY_TARGET = 'PARTY';

/** Los tres datos que salen del catálogo, en el orden de la cadena Sistema → Instancia → Tipo de objeto. */
export interface ExternalKeyChoice {
  readonly systemCode: string;
  readonly systemInstance: string;
  readonly externalObjectType: string;
}

export type ChoiceField = keyof ExternalKeyChoice;
export const CHOICE_FIELDS: readonly ChoiceField[] = ['systemCode', 'systemInstance', 'externalObjectType'];

export type ReferenceTextField = ChoiceField | 'externalKey';
export const REFERENCE_TEXT_FIELDS: readonly ReferenceTextField[] = ['systemCode', 'systemInstance', 'externalObjectType', 'externalKey'];

/** Longitud de la clave (OpenAPI, `LinkExternalReferenceRequest`). */
export const EXTERNAL_KEY_MAX = 100;

export const EMPTY_CHOICE: ExternalKeyChoice = { systemCode: '', systemInstance: '', externalObjectType: '' };

export function emptyReferenceDraft(): ReferenceDraft {
  return { target: PARTY_TARGET, ...EMPTY_CHOICE, externalKey: '' };
}

/** Sistemas que se ofrecen al vincular: solo los activos que admiten referencias (PROP-MDM-001 O-3). */
export function selectableSystems(systems: readonly ExternalSystem[]): readonly ExternalSystem[] {
  return systems.filter((system) => system.isActive && system.acceptsReferences);
}

/** Tras elegir una opción única no hay nada más que decidir: se elige sola. */
function onlyOne(codes: ReadonlyArray<{ readonly code: string }>): string {
  const [only, ...rest] = codes;
  return only !== undefined && rest.length === 0 ? only.code : '';
}

/**
 * Elegir un sistema reinicia lo que depende de él; si solo hay una instancia o un tipo aplicable activos, se eligen solos.
 * Desde 0.13.0 solo cuentan los tipos de objeto que se aplican al objeto de MDM que se vincula (`target`).
 */
export function chooseSystem(systems: readonly ExternalSystem[], systemCode: string, target: ExternalObjectKind): ExternalKeyChoice {
  const system = findExternalSystem(systems, systemCode);
  if (system === undefined) return EMPTY_CHOICE;
  return { systemCode, systemInstance: onlyOne(activeEntries(system.instances)), externalObjectType: onlyOne(applicableObjectTypes(system, target)) };
}

/**
 * Elección con la que se abre el formulario (decisión del propietario del 2026-11-05): si un solo sistema activo admite el objeto
 * que se vincula (tiene algún tipo de objeto activo aplicable), ya está elegido; si son varios, el sistema arranca vacío y hay
 * que elegirlo (es obligatorio). Sin sistema por defecto aunque uno sea «el ERP».
 */
export function initialChoice(systems: readonly ExternalSystem[], target: ExternalObjectKind): ExternalKeyChoice {
  const only = onlyOne(selectableSystems(systems).filter((system) => applicableObjectTypes(system, target).length > 0));
  return only === '' ? EMPTY_CHOICE : chooseSystem(systems, only, target);
}

/**
 * Cambiar el objeto que se vincula (la organización o una de sus sedes): el tipo de objeto elegido se conserva si también
 * se aplica al nuevo objeto; si no, se reinicia (o se elige solo si queda uno). Sin sistema elegido, se aplica la regla de
 * apertura al nuevo objeto.
 */
export function rechooseForTarget(systems: readonly ExternalSystem[], choice: ExternalKeyChoice, target: ExternalObjectKind): ExternalKeyChoice {
  if (choice.systemCode === '') return initialChoice(systems, target);
  const system = findExternalSystem(systems, choice.systemCode);
  if (system === undefined) return choice;
  const applicable = applicableObjectTypes(system, target);
  if (applicable.some((type) => type.code === choice.externalObjectType)) return choice;
  return { ...choice, externalObjectType: onlyOne(applicable) };
}

/** El objeto de MDM del borrador: la organización o una de sus sedes. */
export function targetKind(target: string): ExternalObjectKind {
  return target === PARTY_TARGET ? 'PARTY' : 'ESTABLISHMENT';
}

/** ¿El sistema elegido declara instancias? Si sí, la instancia es obligatoria (§3.7). */
export function declaresInstances(systems: readonly ExternalSystem[], systemCode: string): boolean {
  return (findExternalSystem(systems, systemCode)?.instances.length ?? 0) > 0;
}

/** Sistema, instancia (si el sistema las declara) y tipo de objeto elegidos. */
export function validateKeyChoice(systems: readonly ExternalSystem[], choice: ExternalKeyChoice): Partial<Record<ChoiceField, FieldIssue>> {
  const issues: Partial<Record<ChoiceField, FieldIssue>> = {};
  if (choice.systemCode === '') issues.systemCode = { kind: 'required' };
  if (declaresInstances(systems, choice.systemCode) && choice.systemInstance === '') issues.systemInstance = { kind: 'required' };
  if (choice.externalObjectType === '') issues.externalObjectType = { kind: 'required' };
  return issues;
}

/** Elección más clave (obligatoria). */
export function validateReferenceDraft(draft: ReferenceDraft, systems: readonly ExternalSystem[]): Partial<Record<ReferenceTextField, FieldIssue>> {
  const issues: Partial<Record<ReferenceTextField, FieldIssue>> = validateKeyChoice(systems, draft);
  const key = checkText(draft.externalKey, { required: true, max: EXTERNAL_KEY_MAX });
  if (key !== null) issues.externalKey = key;
  return issues;
}

/** La instancia que viaja: `null` si el sistema no las declara. */
export function instanceOf(choice: Pick<ExternalKeyChoice, 'systemInstance'>): string | null {
  const clean = choice.systemInstance.trim();
  return clean === '' ? null : clean;
}

/** Objetos a los que se puede vincular: la organización y sus establecimientos no cerrados (`INV-PTY-10`). */
export function linkableEstablishments(establishments: readonly Establishment[]): readonly Establishment[] {
  return establishments.filter((item) => !item.isClosed);
}

function targetOf(draft: ReferenceDraft, partyId: string): { readonly mdmObjectType: MdmObjectType; readonly mdmObjectId: string } {
  return draft.target === PARTY_TARGET ? { mdmObjectType: 'PARTY', mdmObjectId: partyId } : { mdmObjectType: 'ESTABLISHMENT', mdmObjectId: draft.target };
}

/** La clave completa, recortada: la que se envía y con la que se busca la dueña tras un duplicado. */
export function externalKeyOf(draft: ReferenceDraft): ExternalKeyFilter {
  return {
    systemCode: draft.systemCode.trim(),
    systemInstance: instanceOf(draft),
    externalObjectType: draft.externalObjectType.trim(),
    externalKey: draft.externalKey.trim(),
  };
}

/** Cuerpo de X-02. */
export function toLinkRequest(draft: ReferenceDraft, partyId: string): LinkExternalReferenceRequest {
  return { ...externalKeyOf(draft), ...targetOf(draft, partyId) };
}

/** Una referencia desvinculada es terminal: sin acciones (US-MDM-012). */
export function canUnlink(reference: Pick<ExternalReference, 'syncStatus'>): boolean {
  return reference.syncStatus !== 'Unlinked';
}

/** Vinculadas (no desvinculadas): las que cuentan como prerrequisito al cerrar un establecimiento (D-MDM-09). */
export function linkedCount(references: ReadonlyArray<Pick<ExternalReference, 'syncStatus'>>): number {
  return references.filter(canUnlink).length;
}

/**
 * ¿Hay que conciliarla (G-564)? Su clave no casa con el catálogo y sigue vinculada: una desvinculada es terminal y no
 * se corrige, así que no se avisa.
 */
export function needsReconciling(reference: Pick<ExternalReference, 'reconciled' | 'syncStatus'>): boolean {
  return !reference.reconciled && canUnlink(reference);
}

export function unreconciledCount(references: ReadonlyArray<Pick<ExternalReference, 'reconciled' | 'syncStatus'>>): number {
  return references.filter(needsReconciling).length;
}
