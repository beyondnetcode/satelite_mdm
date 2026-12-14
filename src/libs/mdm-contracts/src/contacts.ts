import type { CatalogPage } from './catalogs.ts';
import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import { absentAsNull, array, boolean, civilDate, instant, integer, isRecord, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { actor, auditShape, catalogCode, version, type Audit } from './party.ts';
import type { ReasonRequest } from './requests.ts';
import { ROLE_TYPE_CODE_PATTERN } from './role-types.ts';

/**
 * Contactos de la organización (P-26 a P-29) y catálogo de tipos de contacto (C-19 a C-23): API-MDM-002 0.20.0 §3.10,
 * §3.11 y §5.9, desbloqueados por la aceptación de organizacion_arch#ADR-0294 (datos personales en los maestros). Un contacto
 * es dato personal de una persona natural (Ley 29733): vive en el agregado de la Party, no tiene versión propia y cada
 * escritura sube la `version` de la Party. P-03 no lo incluye: se lee solo con P-26 y su permiso propio.
 */

export const CONTACT_STATUSES = ['Active', 'Inactive'] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

/** Filtro `status` de P-26; `null` (ausente) son todos. */
export type ContactStatusFilter = 'active' | 'inactive';

/** Longitudes y formatos del contrato (§5.9 y §3.11). */
export const CONTACT_FULL_NAME_MAX = 200;
export const CONTACT_JOB_TITLE_MAX = 100;
export const CONTACT_EMAIL_MAX = 254;
/** E.164: `+`, un dígito de 1 a 9 y hasta 14 dígitos más; sin espacios ni guiones (la interfaz normaliza antes de enviar). */
export const PHONE_E164_PATTERN = /^\+[1-9][0-9]{1,14}$/;
export const CONTACT_TYPE_NAME_MAX = 200;
export const CONTACT_TYPE_DESCRIPTION_MAX = 500;
/** Mismo patrón que el código de un tipo de rol (§3.11). */
export const CONTACT_TYPE_CODE_PATTERN = ROLE_TYPE_CODE_PATTERN;

/**
 * Forma `local@dominio.tld` comprobada con una expresión LINEAL: cada tramo es una clase sin el separador que la
 * cierra, así que no hay dos formas de repartir la entrada (sin retroceso catastrófico, como exige §3.10). La longitud se
 * comprueba antes.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

/** Correo recortado; vacío es `null`. */
export function normalizeContactEmail(value: string): string | null {
  const clean = value.trim();
  return clean === '' ? null : clean;
}

/** ¿El correo, ya normalizado, tiene la forma `local@dominio` y cabe en 254 caracteres (`validation.email_invalid`)? */
export function isValidContactEmail(normalized: string): boolean {
  return normalized.length <= CONTACT_EMAIL_MAX && EMAIL_PATTERN.test(normalized);
}

/**
 * Teléfono como lo escribe una persona («+51 999 999 999», «+51 (1) 555-0000») a E.164: se quitan espacios, guiones,
 * puntos y paréntesis, y el prefijo internacional `00` pasa a `+`. Vacío es `null`. No inventa el código de país.
 */
export function normalizeContactPhone(value: string): string | null {
  const compact = value.replace(/[\s().-]/g, '');
  if (compact === '') return null;
  return compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
}

/** ¿El teléfono, ya normalizado, está en E.164 (`validation.phone_invalid`)? */
export function isValidE164Phone(normalized: string): boolean {
  return PHONE_E164_PATTERN.test(normalized);
}

/** Código del tipo de contacto normalizado como el de un tipo de rol: recorte, mayúsculas y espacios o guiones por `_`. */
export function normalizeContactTypeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

/** ¿El código, ya normalizado, cumple el patrón (`contact_type.code_invalid` si no)? */
export function isValidContactTypeCode(normalized: string): boolean {
  return CONTACT_TYPE_CODE_PATTERN.test(normalized);
}

/** Tipo de contacto (C-19): agregado propio con versión; el código es inmutable y no se reutiliza. */
export interface ContactType extends Audit {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly isActive: boolean;
  /** Versión propia del tipo: la que exige `If-Match` en C-21 a C-23. */
  readonly version: number;
}

export interface ContactTypeFilter {
  readonly includeInactive: boolean;
}

/** C-21 (y base de C-20): lo editable. */
export interface ContactTypeInput {
  readonly name: string;
  readonly description: string | null;
}

/** C-20: el código se normaliza en el servidor. */
export interface CreateContactTypeRequest extends ContactTypeInput {
  readonly code: string;
}

/** `201` de C-20. */
export interface ContactTypeCreatedResponse {
  readonly code: string;
  readonly version: number;
}

/**
 * Contacto de la organización en lectura (P-26, §5.9). `fullName`, `jobTitle`, `email` y `phone` son dato personal: el
 * servidor los OMITE (y los lista en `redactedFields`) a quien no tiene `party.read_contact`, y omite un opcional sin valor;
 * aquí, ausente se lee `null`. La interfaz solo muestra la pestaña a quien puede leerlos.
 */
export interface PartyContact extends Audit {
  readonly id: string;
  readonly partyId: string;
  readonly contactTypeCode: string;
  /** `null` solo si el servidor lo omitió por permiso (`redactedFields`). */
  readonly fullName: string | null;
  readonly jobTitle: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly establishmentId: string | null;
  readonly isPrimary: boolean;
  readonly status: ContactStatus;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** `Active` y dentro de su vigencia hoy (fecha de Lima): la vigencia no es el estado. */
  readonly isCurrent: boolean;
  readonly deactivatedAt: string | null;
  readonly deactivatedBy: string | null;
  /** Motivo de la desactivación (P-29), sin datos personales. */
  readonly deactivationReason: string | null;
  /** Campos que la vista mínima omitió (portador `act` sin `party.read_personal`); nunca en la interfaz web. */
  readonly redactedFields?: readonly string[];
}

/** Cuerpo de P-27 y P-28: P-28 reemplaza el contacto entero. */
export interface ContactInput {
  readonly contactTypeCode: string;
  readonly fullName: string;
  readonly jobTitle: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly establishmentId: string | null;
  readonly isPrimary: boolean;
  /** Solo con `isPrimary`: el principal anterior del mismo tipo deja de serlo en la misma transacción (como P-09). */
  readonly replacesPrimary: boolean;
  /** Por defecto, hoy en Lima. */
  readonly validFrom: string | null;
  /** Inclusivo; `null` es indefinido. */
  readonly validTo: string | null;
}

/** Filtros de P-26: colección acotada por la Party, sin filtro mínimo ni paginación. */
export interface ContactFilter {
  readonly status: ContactStatusFilter | null;
  readonly contactTypeCode: string | null;
}

export const parseContactType: Parser<ContactType> = object<ContactType>({
  ...auditShape,
  code: catalogCode,
  name: text({ min: 1, max: CONTACT_TYPE_NAME_MAX }),
  description: nullable(text({ max: CONTACT_TYPE_DESCRIPTION_MAX })),
  isActive: boolean,
  version,
});

export const parseContactTypeCreatedResponse: Parser<ContactTypeCreatedResponse> = object<ContactTypeCreatedResponse>({ code: catalogCode, version: integer(1) });

/** El servidor OMITE lo personal sin permiso y lo opcional sin valor: ausente se lee como `null` (lector tolerante). */
const personal = (parser: Parser<string>): Parser<string | null> => absentAsNull(parser);

const parseContactFields = object<Omit<PartyContact, 'redactedFields'>>({
  ...auditShape,
  id: uuid,
  partyId: uuid,
  contactTypeCode: catalogCode,
  fullName: personal(text({ min: 1, max: CONTACT_FULL_NAME_MAX })),
  jobTitle: personal(text({ max: CONTACT_JOB_TITLE_MAX })),
  email: personal(text({ min: 3, max: CONTACT_EMAIL_MAX })),
  phone: personal(text({ max: 16, pattern: PHONE_E164_PATTERN })),
  establishmentId: nullable(uuid),
  isPrimary: boolean,
  status: oneOf(CONTACT_STATUSES),
  validFrom: civilDate,
  validTo: nullable(civilDate),
  isCurrent: boolean,
  deactivatedAt: nullable(instant),
  deactivatedBy: nullable(actor),
  // 0.22.0: lector tolerante; un servidor que aún no lo emite es `null`.
  deactivationReason: absentAsNull(text({ max: 500 })),
});

export const parsePartyContact: Parser<PartyContact> = (input, path) => {
  const result = parseContactFields(input, path);
  if (!result.ok || !isRecord(input) || input.redactedFields === undefined) return result;
  const fields = array(oneOf(['fullName', 'jobTitle', 'email', 'phone'] as const), 4)(input.redactedFields, `${path}.redactedFields`);
  return fields.ok ? { ok: true, value: { ...result.value, redactedFields: fields.value } } : fields;
};

/** P-26 de una Party: además de la forma, que cada contacto sea de esa Party. */
export function parsePartyContactsOf(partyId: string): Parser<readonly PartyContact[]> {
  return (input, path) => {
    const result = array(parsePartyContact)(input, path);
    if (!result.ok) return result;
    const foreign = result.value.findIndex((contact) => contact.partyId !== partyId);
    return foreign === -1 ? result : { ok: false, path: `${path}[${foreign}].partyId`, expected: 'el id de la Party' };
  };
}

/**
 * Puerto de los contactos y de su catálogo. Las escrituras de contactos llevan la versión de la Party (`If-Match`) y la
 * suben; las del catálogo, la del tipo. Leer contactos exige `party.read_contact`; escribirlos, `party.maintain_contact`;
 * administrar el catálogo, `party.catalog_admin` (§8.1, supuesto).
 */
export interface ContactGateway {
  /** P-26: los contactos de la organización. */
  listContacts(partyId: string, filter: ContactFilter, options?: ReadOptions): Promise<readonly PartyContact[]>;
  /** P-27: alta; exige la Party `Active`. */
  addContact(partyId: string, request: ContactInput, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  /** P-28: reemplaza lo editable; el id no cambia. */
  changeContact(partyId: string, contactId: string, request: ContactInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** P-29: desactiva (sin reactivación); cuerpo opcional con el motivo. */
  deactivateContact(partyId: string, contactId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** C-19. */
  listContactTypes(filter: ContactTypeFilter, options?: ReadOptions): Promise<CatalogPage<ContactType>>;
  /** C-34 (0.28.0): ficha por código exacto, activo o no; `404` si no existe. */
  getContactType(code: string, options?: ReadOptions): Promise<ContactType>;
  /** C-20: nace activo y con versión 1. */
  createContactType(request: CreateContactTypeRequest): Promise<ContactTypeCreatedResponse>;
  /** C-21: nombre y descripción. */
  changeContactType(code: string, request: ContactTypeInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** C-22: desactiva (reversible). Sin cuerpo. */
  deactivateContactType(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** C-23: reactiva. Sin cuerpo. */
  activateContactType(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
}
