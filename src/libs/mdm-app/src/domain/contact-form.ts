import {
  CONTACT_EMAIL_MAX,
  CONTACT_FULL_NAME_MAX,
  CONTACT_JOB_TITLE_MAX,
  isValidContactEmail,
  isValidE164Phone,
  normalizeContactEmail,
  normalizeContactPhone,
  type ContactInput,
  type PartyContact,
} from '@mdm/contracts';
import { checkDate, isCivilDate } from './field-rules.ts';

/**
 * Formulario de alta y cambio de un contacto de la organización (P-27, P-28; API-MDM-002 0.20.0 §3.10 y §5.9, ADR-0294).
 * Las reglas anticipan las del contrato; el servidor decide igualmente. Devuelven el problema, no el texto.
 */
export interface ContactDraft {
  readonly contactTypeCode: string;
  readonly fullName: string;
  readonly jobTitle: string;
  readonly email: string;
  /** Como lo escribe la persona; se normaliza a E.164 al enviar. */
  readonly phone: string;
  /** `''`: sin establecimiento. */
  readonly establishmentId: string;
  readonly isPrimary: boolean;
  readonly replacesPrimary: boolean;
  /** `''`: hoy en Lima. */
  readonly validFrom: string;
  /** `''`: indefinido. */
  readonly validTo: string;
}

/** Campos con error, en el orden del formulario (el del resumen de errores). */
export const CONTACT_FIELDS = ['contactTypeCode', 'fullName', 'jobTitle', 'email', 'phone', 'establishmentId', 'isPrimary', 'validFrom', 'validTo'] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

export type ContactIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** Ni correo ni teléfono (`validation.contact_channel_required`). */
  | { readonly kind: 'channel_required' }
  /** El correo no tiene la forma `nombre@dominio.pe` (`validation.email_invalid`). */
  | { readonly kind: 'email_format' }
  /** El teléfono no queda en E.164 tras normalizarlo (`validation.phone_invalid`). */
  | { readonly kind: 'phone_format' }
  | { readonly kind: 'date_invalid' }
  /** «Hasta» antes de «desde». */
  | { readonly kind: 'before'; readonly from: string }
  /** Ya hay un principal activo del tipo y no se pidió reemplazarlo (`party_contact.primary_exists`, `INV-PTY-18`). */
  | { readonly kind: 'primary_taken'; readonly name: string };

export type ContactIssues = Partial<Record<ContactField, ContactIssue>>;

const DRAFT_KEYS = ['contactTypeCode', 'fullName', 'jobTitle', 'email', 'phone', 'establishmentId', 'isPrimary', 'replacesPrimary', 'validFrom', 'validTo'] as const;

export function emptyContactDraft(): ContactDraft {
  return { contactTypeCode: '', fullName: '', jobTitle: '', email: '', phone: '', establishmentId: '', isPrimary: false, replacesPrimary: false, validFrom: '', validTo: '' };
}

export function draftFromContact(contact: PartyContact): ContactDraft {
  return {
    contactTypeCode: contact.contactTypeCode,
    fullName: contact.fullName ?? '',
    jobTitle: contact.jobTitle ?? '',
    email: contact.email ?? '',
    phone: contact.phone ?? '',
    establishmentId: contact.establishmentId ?? '',
    isPrimary: contact.isPrimary,
    replacesPrimary: false,
    validFrom: contact.validFrom,
    validTo: contact.validTo ?? '',
  };
}

export function isContactDraftDirty(initial: ContactDraft, draft: ContactDraft): boolean {
  return DRAFT_KEYS.some((key) => initial[key] !== draft[key]);
}

/**
 * El principal activo del tipo, salvo el propio contacto: con él, marcar «Principal» exige reemplazarlo. Solo cuenta lo
 * cargado; si otra persona marcó uno después, el servidor responde `409` `party_contact.primary_exists`.
 */
export function currentPrimaryOf(contacts: readonly PartyContact[], contactTypeCode: string, exceptId: string | null): PartyContact | undefined {
  return contacts.find((contact) => contact.id !== exceptId && contact.status === 'Active' && contact.isPrimary && contact.contactTypeCode === contactTypeCode);
}

function checkLength(value: string, max: number, required: boolean): ContactIssue | undefined {
  const clean = value.trim();
  if (clean === '') return required ? { kind: 'required' } : undefined;
  return clean.length > max ? { kind: 'too_long' } : undefined;
}

function checkEmail(email: string, phone: string): ContactIssue | undefined {
  const normalized = normalizeContactEmail(email);
  if (normalized === null) return normalizeContactPhone(phone) === null ? { kind: 'channel_required' } : undefined;
  if (normalized.length > CONTACT_EMAIL_MAX) return { kind: 'too_long' };
  return isValidContactEmail(normalized) ? undefined : { kind: 'email_format' };
}

function checkPhone(phone: string): ContactIssue | undefined {
  const normalized = normalizeContactPhone(phone);
  return normalized === null || isValidE164Phone(normalized) ? undefined : { kind: 'phone_format' };
}

/** Fechas con el mismo criterio que un rol: «desde» vacío es hoy; «hasta» no antes de «desde». */
function checkDates(draft: ContactDraft, today: string): Pick<ContactIssues, 'validFrom' | 'validTo'> {
  const from = draft.validFrom === '' ? today : draft.validFrom;
  const validFrom = checkDate(draft.validFrom, { required: false, notBefore: null });
  const validTo = checkDate(draft.validTo, { required: false, notBefore: isCivilDate(from) ? from : null });
  return {
    ...(validFrom === null ? {} : { validFrom: { kind: 'date_invalid' } }),
    ...(validTo === null ? {} : { validTo: validTo.kind === 'before' ? validTo : { kind: 'date_invalid' } }),
  };
}

export interface ContactRules {
  readonly today: string;
  /** Principal activo cargado del tipo elegido (salvo el propio), con el nombre que se muestra. */
  readonly currentPrimary: { readonly name: string } | undefined;
}

export function validateContactDraft(draft: ContactDraft, rules: ContactRules): ContactIssues {
  const issues: Partial<Record<ContactField, ContactIssue | undefined>> = {
    contactTypeCode: draft.contactTypeCode === '' ? { kind: 'required' } : undefined,
    fullName: checkLength(draft.fullName, CONTACT_FULL_NAME_MAX, true),
    jobTitle: checkLength(draft.jobTitle, CONTACT_JOB_TITLE_MAX, false),
    email: checkEmail(draft.email, draft.phone),
    phone: checkPhone(draft.phone),
    establishmentId: undefined,
    isPrimary: draft.isPrimary && !draft.replacesPrimary && rules.currentPrimary !== undefined ? { kind: 'primary_taken', name: rules.currentPrimary.name } : undefined,
    ...checkDates(draft, rules.today),
  };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

/** Cuerpo de P-27 y P-28: lo vacío viaja como `null`; el teléfono, en E.164; `replacesPrimary` solo con «Principal». */
export function toContactInput(draft: ContactDraft): ContactInput {
  const jobTitle = draft.jobTitle.trim();
  return {
    contactTypeCode: draft.contactTypeCode,
    fullName: draft.fullName.trim(),
    jobTitle: jobTitle === '' ? null : jobTitle,
    email: normalizeContactEmail(draft.email),
    phone: normalizeContactPhone(draft.phone),
    establishmentId: draft.establishmentId === '' ? null : draft.establishmentId,
    isPrimary: draft.isPrimary,
    replacesPrimary: draft.isPrimary && draft.replacesPrimary,
    validFrom: draft.validFrom === '' ? null : draft.validFrom,
    validTo: draft.validTo === '' ? null : draft.validTo,
  };
}
