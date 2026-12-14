import {
  CONTACT_FULL_NAME_MAX,
  CONTACT_JOB_TITLE_MAX,
  CONTACT_TYPE_DESCRIPTION_MAX,
  CONTACT_TYPE_NAME_MAX,
  isValidContactEmail,
  isValidContactTypeCode,
  isValidE164Phone,
  normalizeContactTypeCode,
  type ContactFilter,
  type ContactInput,
  type ContactType,
  type ContactTypeCreatedResponse,
  type ContactTypeFilter,
  type ContactTypeInput,
  type CreateContactTypeRequest,
  type CreatedResponse,
  type PartyContact,
  type ReasonRequest,
  type WriteResult,
} from '@mdm/contracts';
import { isWithin } from './clock.ts';
import {
  assertActive,
  checkReason,
  findParty,
  found,
  optionalDate,
  optionalText,
  requireDate,
  requireOrderedValidity,
  requireText,
  writeParty,
  type MockContext,
  type PartyPart,
} from './context.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';
import type { ContactTypeRecord, PartyContactRecord, PartyRecord } from './store.ts';

/*
 * Contactos de la organización (P-26 a P-29) y su catálogo (C-19 a C-23), API-MDM-002 0.20.0 §3.10 y §3.11 (ADR-0294).
 * Orden de evaluación del contrato (§2.2): `400` → `404` → `412` → `422` → `409`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lo personal que se omite a quien no tiene `party.read_contact` (ADR-0294 D4.1); el mock lo devuelve `null`. */
const PERSONAL_FIELDS = ['fullName', 'jobTitle', 'email', 'phone'] as const;

export function toContact(record: PartyContactRecord, today: string, readable = true): PartyContact {
  const contact = { ...record, isCurrent: record.status === 'Active' && isWithin(record.validFrom, record.validTo, today) };
  return readable ? contact : { ...contact, fullName: null, jobTitle: null, email: null, phone: null, redactedFields: [...PERSONAL_FIELDS] };
}

/** Orden de P-26: tipo, el principal activo primero, nombre e id. */
function byListingOrder(a: PartyContactRecord, b: PartyContactRecord): number {
  const primary = (contact: PartyContactRecord) => (contact.isPrimary && contact.status === 'Active' ? 0 : 1);
  return a.contactTypeCode.localeCompare(b.contactTypeCode) || primary(a) - primary(b) || a.fullName.localeCompare(b.fullName, 'es') || a.id.localeCompare(b.id);
}

/**
 * P-26: los contactos de la organización (`404` si no existe). Basta `party.read`; sin `party.read_contact` (`readable`) se
 * omiten nombre, cargo, correo y teléfono y se listan en `redactedFields`, como en `mdm-api`.
 */
export function listContacts(context: MockContext, partyId: string, filter: ContactFilter, readable = true): readonly PartyContact[] {
  findParty(context, partyId);
  const today = context.clock.today();
  return [...context.store.contacts.values()]
    .filter((contact) => contact.partyId === partyId)
    .filter((contact) => filter.status === null || (filter.status === 'active') === (contact.status === 'Active'))
    .filter((contact) => filter.contactTypeCode === null || contact.contactTypeCode === filter.contactTypeCode)
    .toSorted(byListingOrder)
    .map((contact) => toContact(contact, today, readable));
}

/** Lo editable ya comprobado en su forma (`400`). */
type CheckedContact = Omit<ContactInput, 'replacesPrimary' | 'validFrom'> & { readonly validFrom: string };

/** Vacío tras recortar es `null`. */
function blankAsNull(value: string | null): string | null {
  const clean = value?.trim() ?? '';
  return clean === '' ? null : clean;
}

/** Canales (`400`): al menos uno; correo `local@dominio` y teléfono en E.164. */
function checkChannels(input: Pick<ContactInput, 'email' | 'phone'>): Pick<ContactInput, 'email' | 'phone'> {
  const email = blankAsNull(input.email);
  const phone = blankAsNull(input.phone);
  if (email === null && phone === null) invalid('email', 'validation.contact_channel_required');
  if (email !== null && !isValidContactEmail(email)) invalid('email', 'validation.email_invalid');
  if (phone !== null && !isValidE164Phone(phone)) invalid('phone', 'validation.phone_invalid');
  return { email, phone };
}

/** Vigencia (`400`): «desde» por defecto hoy en Lima y «hasta» ≥ «desde». */
function checkValidity(input: Pick<ContactInput, 'validFrom' | 'validTo'>, today: string): { readonly validFrom: string; readonly validTo: string | null } {
  const validFrom = requireDate('validFrom', input.validFrom, today);
  const validTo = optionalDate('validTo', input.validTo);
  requireOrderedValidity(validFrom, validTo);
  return { validFrom, validTo };
}

/** Forma del cuerpo de P-27 y P-28 (`400` `validation.failed`): reglas sin estado, un campo por error. */
function checkContactShape(input: ContactInput, today: string): CheckedContact {
  const contactTypeCode = requireText('contactTypeCode', input.contactTypeCode, 50, 'contact_type_code');
  const fullName = requireText('fullName', input.fullName, CONTACT_FULL_NAME_MAX, 'full_name');
  const jobTitle = optionalText('jobTitle', input.jobTitle, CONTACT_JOB_TITLE_MAX, 'job_title');
  const channels = checkChannels(input);
  if (input.establishmentId !== null && !UUID.test(input.establishmentId)) invalid('establishmentId', 'validation.establishment_id_invalid');
  if (input.replacesPrimary && !input.isPrimary) invalid('replacesPrimary', 'validation.replaces_primary_requires_primary');
  return { contactTypeCode, fullName, jobTitle, ...channels, establishmentId: input.establishmentId, isPrimary: input.isPrimary, ...checkValidity(input, today) };
}

/** `422`: solo organizaciones, tipo del catálogo y sede de la misma Party (el mismo código si es de otra, para no revelarla). */
function checkReferences(context: MockContext, party: PartyRecord, input: CheckedContact): void {
  if (party.type !== 'ORGANIZATION') unprocessable('party_contact.party_type_not_allowed');
  if (!context.store.contactTypes.has(input.contactTypeCode)) unprocessable('party_contact.type_unknown');
  if (input.establishmentId !== null && !party.establishments.some((item) => item.id === input.establishmentId)) unprocessable('party_contact.establishment_not_found');
}

/** `409`: tipo desactivado y sede cerrada, solo si se eligen ahora (lo ya guardado se conserva, §3.10). */
function checkChosenReferences(context: MockContext, party: PartyRecord, input: CheckedContact, current: PartyContactRecord | null): void {
  if (input.contactTypeCode !== current?.contactTypeCode && context.store.contactTypes.get(input.contactTypeCode)?.isActive !== true) conflict('party_contact.type_inactive');
  const establishment = party.establishments.find((item) => item.id === input.establishmentId);
  if (establishment?.isClosed === true && input.establishmentId !== current?.establishmentId) conflict('party_contact.establishment_closed');
}

/** Principales activos del mismo tipo en la organización, salvo el propio. */
function otherPrimaries(context: MockContext, party: PartyRecord, contactTypeCode: string, exceptId: string | null): PartyContactRecord[] {
  return [...context.store.contacts.values()].filter(
    (contact) => contact.partyId === party.id && contact.id !== exceptId && contact.status === 'Active' && contact.isPrimary && contact.contactTypeCode === contactTypeCode,
  );
}

/** `409`: referencias elegidas y principal único por tipo entre los activos (`INV-PTY-18`), salvo con `replacesPrimary`. */
function checkConflicts(context: MockContext, party: PartyRecord, input: CheckedContact & Pick<ContactInput, 'replacesPrimary'>, current: PartyContactRecord | null): void {
  checkChosenReferences(context, party, input, current);
  if (input.isPrimary && !input.replacesPrimary && otherPrimaries(context, party, input.contactTypeCode, current?.id ?? null).length > 0) conflict('party_contact.primary_exists');
}

/** Con `replacesPrimary`, el principal anterior del mismo tipo deja de serlo en la misma escritura (como P-09). */
function demotePrevious(context: MockContext, party: PartyRecord, input: CheckedContact, exceptId: string): void {
  if (!input.isPrimary) return;
  for (const contact of otherPrimaries(context, party, input.contactTypeCode, exceptId)) {
    Object.assign(contact, { isPrimary: false, updatedAt: context.clock.now(), updatedBy: context.actor });
  }
}

function contactOf(context: MockContext, party: PartyRecord, contactId: string): PartyContactRecord {
  const contact = context.store.contacts.get(contactId);
  return found(contact?.partyId === party.id ? contact : undefined);
}

/** P-27: exige la Party `Active` (§6.2: suspendida no admite altas). */
export function addContact(context: MockContext, partyId: string, request: ContactInput, ifMatch: number): CreatedResponse {
  const input = checkContactShape(request, context.clock.today());
  const id = context.store.newId();
  const { version } = writeParty(context, partyId, ifMatch, {
    validate: (party) => checkReferences(context, party, input),
    apply: (party) => {
      assertActive(party);
      checkConflicts(context, party, { ...input, replacesPrimary: request.replacesPrimary }, null);
      demotePrevious(context, party, input, id);
      const now = context.clock.now();
      context.store.contacts.set(id, {
        id,
        partyId,
        ...input,
        status: 'Active',
        deactivatedAt: null,
        deactivatedBy: null,
        deactivationReason: null,
        createdAt: now,
        createdBy: context.actor,
        updatedAt: null,
        updatedBy: null,
      });
    },
  });
  return { id, version };
}

/** P-28: reemplaza lo editable. Suspendida, sí (§6.2); sobre un contacto inactivo, `409`. */
export function changeContact(context: MockContext, part: PartyPart, request: ContactInput, ifMatch: number): WriteResult {
  const input = checkContactShape(request, context.clock.today());
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => contactOf(context, party, part.id),
    validate: (party) => checkReferences(context, party, input),
    apply: (party) => {
      const contact = contactOf(context, party, part.id);
      if (contact.status !== 'Active') conflict('party_contact.inactive');
      checkConflicts(context, party, { ...input, replacesPrimary: request.replacesPrimary }, contact);
      demotePrevious(context, party, input, contact.id);
      Object.assign(contact, input, { updatedAt: context.clock.now(), updatedBy: context.actor });
    },
  });
}

/** P-29: `Active` → `Inactive`, sin reactivación. Desactivar el principal no promueve a otro. */
export function deactivateContact(context: MockContext, part: PartyPart, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => contactOf(context, party, part.id),
    apply: (party) => {
      const contact = contactOf(context, party, part.id);
      if (contact.status !== 'Active') conflict('party_contact.already_inactive');
      const now = context.clock.now();
      const reason = request.reason?.trim() ?? '';
      Object.assign(contact, { status: 'Inactive', deactivatedAt: now, deactivatedBy: context.actor, deactivationReason: reason === '' ? null : reason, updatedAt: now, updatedBy: context.actor });
    },
  });
}

// --- Catálogo de tipos de contacto (C-19 a C-23): mismo patrón que los tipos de rol (D-046). ---

export function toContactType(record: ContactTypeRecord): ContactType {
  return { ...record };
}

/** C-19: el catálogo completo, por código. */
export function listContactTypes(context: MockContext, filter: ContactTypeFilter): readonly ContactType[] {
  return [...context.store.contactTypes.values()]
    .filter((type) => filter.includeInactive || type.isActive)
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .map(toContactType);
}

/** C-34 (0.28.0): la ficha de un tipo por su código exacto, activo o no; `404` si no existe. */
export function getContactType(context: MockContext, code: string): ContactType {
  return toContactType(found(context.store.contactTypes.get(code)));
}

function checkTypeShape(request: ContactTypeInput): ContactTypeInput {
  return {
    name: requireText('name', request.name, CONTACT_TYPE_NAME_MAX, 'name'),
    description: optionalText('description', request.description, CONTACT_TYPE_DESCRIPTION_MAX, 'description'),
  };
}

/** C-20: alta. Sin `If-Match`: crea el agregado. */
export function createContactType(context: MockContext, request: CreateContactTypeRequest): ContactTypeCreatedResponse {
  const code = normalizeContactTypeCode(requireText('code', request.code, 100, 'code'));
  const input = checkTypeShape(request);
  if (!isValidContactTypeCode(code)) unprocessable('contact_type.code_invalid');
  if (context.store.contactTypes.has(code)) conflict('contact_type.code_duplicate');
  context.store.contactTypes.set(code, { code, ...input, isActive: true, version: 1, createdAt: context.clock.now(), createdBy: context.actor, updatedAt: null, updatedBy: null });
  return { code, version: 1 };
}

function locateType(context: MockContext, code: string, ifMatch: number): ContactTypeRecord {
  const record = found(context.store.contactTypes.get(code));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

function touch(record: ContactTypeRecord, context: MockContext): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** C-21: nombre y descripción; también sobre un tipo desactivado. */
export function changeContactType(context: MockContext, code: string, request: ContactTypeInput, ifMatch: number): WriteResult {
  const input = checkTypeShape(request);
  const record = locateType(context, code, ifMatch);
  Object.assign(record, input);
  return touch(record, context);
}

/** C-22: desactiva; los contactos que lo usan se conservan. */
export function deactivateContactType(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locateType(context, code, ifMatch);
  if (!record.isActive) conflict('contact_type.already_inactive');
  record.isActive = false;
  return touch(record, context);
}

/** C-23: reactiva. */
export function activateContactType(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locateType(context, code, ifMatch);
  if (record.isActive) conflict('contact_type.already_active');
  record.isActive = true;
  return touch(record, context);
}
