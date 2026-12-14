import {
  GISIS_NUMBER_PATTERN,
  PORT_INSTITUTION_CODE_PATTERN,
  PORT_INSTITUTION_DESCRIPTION_MAX,
  PORT_INSTITUTION_SUFFIX_MAX,
  composePortInstitutionCode,
  defaultPortInstitutionDescription,
  normalizePortInstitutionCode,
  proposePortInstitutionSuffix,
  startsWithPort,
  type ChangePortInstitutionRequest,
  type CreatePortInstitutionRequest,
  type PortInstitution,
} from '@mdm/contracts';

/**
 * Formularios de «Nueva asociación» y «Editar» (PROP-MDM-008 §6; PI-02 y PI-04). El código es `{UN/LOCODE}-{sufijo}`: el
 * prefijo lo fija el puerto y el sufijo se propone desde `Party.Code` con la regla del servidor (§3.3), editable solo en el
 * alta. La interfaz anticipa lo que sabe inválido; el servidor decide igualmente.
 */

/** El puerto elegido en el combobox (TL-01 con función portuaria). */
export interface PickedPort {
  readonly placeId: string;
  readonly unLocode: string;
  readonly name: string;
}

/** La institución elegida en el combobox (P-01 con `roleTypeCode=PORT_INSTITUTION`, activas). */
export interface PickedInstitution {
  readonly partyId: string;
  /** `Party.Code`. */
  readonly code: string;
  /** Nombre comercial o, si no hay, razón social. */
  readonly name: string;
}

export interface NewPortInstitutionDraft {
  readonly port: PickedPort | null;
  readonly institution: PickedInstitution | null;
  /** Lo que va tras `{UN/LOCODE}-`. */
  readonly suffix: string;
  readonly description: string;
  readonly gisisNumber: string;
}

export const EMPTY_PORT_INSTITUTION_DRAFT: NewPortInstitutionDraft = { port: null, institution: null, suffix: '', description: '', gisisNumber: '' };

export const PORT_INSTITUTION_FIELDS = ['port', 'institution', 'suffix', 'description', 'gisisNumber'] as const;
export type PortInstitutionField = (typeof PORT_INSTITUTION_FIELDS)[number];

export type PortInstitutionIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** No cumple el patrón del código o del GISIS. */
  | { readonly kind: 'format' }
  /** El GISIS no empieza por el UN/LOCODE del puerto (INV-PI-08). */
  | { readonly kind: 'port_mismatch'; readonly unLocode: string };

export type PortInstitutionIssues = Partial<Record<PortInstitutionField, PortInstitutionIssue>>;

/** Sufijo propuesto para la institución (§3.3): la regla del servidor sobre `Party.Code`. */
export function proposedSuffix(institution: PickedInstitution): string {
  return proposePortInstitutionSuffix(institution.code);
}

/** Descripción propuesta: «{nombre del puerto} – {nombre de la institución}», la que generaría el servidor. */
export function proposedDescription(port: PickedPort, institution: PickedInstitution): string {
  return defaultPortInstitutionDescription(port.name, institution.name);
}

/**
 * Al elegir puerto o institución: si los dos están, se completan el sufijo y la descripción propuestos (editables). Lo que la
 * persona ya cambió a mano no se pisa: solo se reemplaza lo que seguía siendo la propuesta anterior (o estaba vacío).
 */
export function withPicked(draft: NewPortInstitutionDraft, change: Pick<NewPortInstitutionDraft, 'port'> | Pick<NewPortInstitutionDraft, 'institution'>): NewPortInstitutionDraft {
  const next = { ...draft, ...change };
  const before = proposalOf(draft);
  const after = proposalOf(next);
  if (after === null) return next;
  return {
    ...next,
    suffix: draft.suffix === '' || draft.suffix === before?.suffix ? after.suffix : draft.suffix,
    description: draft.description === '' || draft.description === before?.description ? after.description : draft.description,
  };
}

function proposalOf(draft: NewPortInstitutionDraft): { readonly suffix: string; readonly description: string } | null {
  if (draft.port === null || draft.institution === null) return null;
  return { suffix: proposedSuffix(draft.institution), description: proposedDescription(draft.port, draft.institution) };
}

/** Lo que se teclea en el sufijo: mayúsculas, solo letras sin tilde, dígitos y guion, hasta 14. */
export function normalizeSuffixInput(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, PORT_INSTITUTION_SUFFIX_MAX);
}

/** El código completo del borrador, o `null` sin puerto. */
export function draftCode(draft: Pick<NewPortInstitutionDraft, 'port' | 'suffix'>): string | null {
  return draft.port === null ? null : composePortInstitutionCode(draft.port.unLocode, draft.suffix);
}

/** Marcador del GISIS: `PECLL-0000`. */
export function gisisPlaceholder(unLocode: string | null): string {
  return `${unLocode ?? 'PECLL'}-0000`;
}

/** INV-PI-08: vacío vale; si no, patrón y prefijo del puerto. */
export function gisisIssue(raw: string, unLocode: string | null): PortInstitutionIssue | undefined {
  const gisis = normalizePortInstitutionCode(raw);
  if (gisis === '') return undefined;
  if (!GISIS_NUMBER_PATTERN.test(gisis)) return { kind: 'format' };
  return unLocode !== null && !startsWithPort(gisis, unLocode) ? { kind: 'port_mismatch', unLocode } : undefined;
}

function suffixIssue(draft: NewPortInstitutionDraft): PortInstitutionIssue | undefined {
  if (draft.suffix.trim() === '') return { kind: 'required' };
  const code = draftCode(draft);
  return code !== null && !PORT_INSTITUTION_CODE_PATTERN.test(normalizePortInstitutionCode(code)) ? { kind: 'format' } : undefined;
}

/** Lo que la interfaz anticipa del alta (PI-02). La descripción vacía la genera el servidor. */
export function validateNewPortInstitution(draft: NewPortInstitutionDraft): PortInstitutionIssues {
  const issues: PortInstitutionIssues = {};
  if (draft.port === null) issues.port = { kind: 'required' };
  if (draft.institution === null) issues.institution = { kind: 'required' };
  const suffix = suffixIssue(draft);
  if (suffix !== undefined) issues.suffix = suffix;
  if (draft.description.trim().length > PORT_INSTITUTION_DESCRIPTION_MAX) issues.description = { kind: 'too_long' };
  const gisis = gisisIssue(draft.gisisNumber, draft.port?.unLocode ?? null);
  if (gisis !== undefined) issues.gisisNumber = gisis;
  return issues;
}

/** Cuerpo de PI-02: el código siempre viaja (el que se ve en el formulario); lo vacío, como `null`. */
export function createRequestOf(draft: NewPortInstitutionDraft, port: PickedPort, institution: PickedInstitution): CreatePortInstitutionRequest {
  const description = draft.description.trim();
  const gisis = normalizePortInstitutionCode(draft.gisisNumber);
  return {
    portPlaceId: port.placeId,
    institutionPartyId: institution.partyId,
    code: normalizePortInstitutionCode(composePortInstitutionCode(port.unLocode, draft.suffix)),
    description: description === '' ? null : description,
    gisisNumber: gisis === '' ? null : gisis,
  };
}

/** Borrador de «Editar»: descripción y GISIS (puerto, institución y código son de solo lectura, INV-PI-09). */
export interface PortInstitutionChangeDraft {
  readonly description: string;
  readonly gisisNumber: string;
}

export function changeDraftOf(item: Pick<PortInstitution, 'description' | 'gisisNumber'>): PortInstitutionChangeDraft {
  return { description: item.description, gisisNumber: item.gisisNumber ?? '' };
}

export function validatePortInstitutionChange(draft: PortInstitutionChangeDraft, unLocode: string): PortInstitutionIssues {
  const issues: PortInstitutionIssues = {};
  const description = draft.description.trim();
  if (description === '') issues.description = { kind: 'required' };
  else if (description.length > PORT_INSTITUTION_DESCRIPTION_MAX) issues.description = { kind: 'too_long' };
  const gisis = gisisIssue(draft.gisisNumber, unLocode);
  if (gisis !== undefined) issues.gisisNumber = gisis;
  return issues;
}

/** Cuerpo de PI-04: repite el código; el GISIS vacío lo quita (`null`). */
export function changeRequestOf(code: string, draft: PortInstitutionChangeDraft): ChangePortInstitutionRequest {
  const gisis = normalizePortInstitutionCode(draft.gisisNumber);
  return { code, description: draft.description.trim(), gisisNumber: gisis === '' ? null : gisis };
}
