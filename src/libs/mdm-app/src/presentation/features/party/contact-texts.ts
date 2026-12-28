import type { PartyContact } from '@mdm/contracts';
import { formatCivilDate, localized } from '@suite/ui';
import type { ContactField, ContactIssue } from '../../../domain/contact-form.ts';

/**
 * Microcopy de la pestaña «Contactos» de la ficha (P-MDM-02, API-MDM-002 0.20.0 §3.10, ADR-0294). Propuesta sin validar
 * con usuarios (SU-MDM-15).
 */
export const CONTACT_TEXTS = localized({
  es: {
    tab: 'Contactos',
    heading: (code: string) => `Contactos de ${code}`,
    add: 'Agregar contacto',
    filter: 'Filtrar contactos',
    filters: { active: 'Activos', inactive: 'Inactivos', all: 'Todos' },
    noneActive: 'Este socio de negocio no tiene contactos activos.',
    noneInactive: 'No hay contactos desactivados.',
    noneAll: 'Este socio de negocio aún no tiene contactos.',
    loadingSubject: 'los contactos',
    /** Aviso discreto de dato personal (Ley 29733, ADR-0294). */
    privacy:
      'Datos personales (Ley 29733). Úsalos solo para la relación con este socio de negocio y no los copies fuera de MDM. Si la persona deja el cargo, desactiva el contacto.',
    caption: (code: string, total: number) => `Contactos de ${code}, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    columns: {
      type: 'Tipo',
      name: 'Nombre',
      jobTitle: 'Cargo',
      email: 'Correo',
      phone: 'Teléfono',
      establishment: 'Establecimiento',
      primary: 'Principal',
      status: 'Estado',
      /** Solo en la hoja de detalles. */
      validity: 'Vigencia',
    },
    /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita el contacto). */
    viewTitle: (name: string) => `Contacto ${name}`,
    rowActions: 'Acciones',
    moreActions: (name: string) => `Más acciones del contacto ${name}`,
    edit: 'Editar',
    deactivate: 'Desactivar',
    none: 'Sin dato',
    noEstablishment: 'Todo el socio de negocio',
    /** El servidor omitió el nombre por permiso (`redactedFields`): la pestaña no se ofrece a quien no puede leerlo. */
    redactedName: 'Contacto sin nombre visible',
    closedEstablishment: (name: string) => `${name} (cerrado)`,
    primary: 'Principal',
    notPrimary: 'No',
    active: 'Activo',
    inactive: 'Inactivo',
    notCurrent: 'Fuera de vigencia',
    validity: (from: string, to: string | null) => (to === null ? `Desde ${formatCivilDate(from)}` : `Del ${formatCivilDate(from)} al ${formatCivilDate(to)}`),
  },
  en: {
    tab: 'Contacts',
    heading: (code: string) => `Contacts of ${code}`,
    add: 'Add contact',
    filter: 'Filter contacts',
    filters: { active: 'Active', inactive: 'Inactive', all: 'All' },
    noneActive: 'This business partner has no active contacts.',
    noneInactive: 'There are no deactivated contacts.',
    noneAll: "This business partner doesn't have contacts yet.",
    loadingSubject: 'the contacts',
    privacy:
      'Personal data (Law 29733). Use it only for the relationship with this business partner and do not copy it outside MDM. If the person leaves the position, deactivate the contact.',
    caption: (code: string, total: number) => `Contacts of ${code}, ${total} ${total === 1 ? 'result' : 'results'}`,
    columns: {
      type: 'Type',
      name: 'Name',
      jobTitle: 'Job title',
      email: 'Email',
      phone: 'Phone',
      establishment: 'Establishment',
      primary: 'Primary',
      status: 'Status',
      validity: 'Validity',
    },
    viewTitle: (name: string) => `Contact ${name}`,
    rowActions: 'Actions',
    moreActions: (name: string) => `More actions for contact ${name}`,
    edit: 'Edit',
    deactivate: 'Deactivate',
    none: 'No data',
    noEstablishment: 'Whole business partner',
    redactedName: 'Contact without visible name',
    closedEstablishment: (name: string) => `${name} (closed)`,
    primary: 'Primary',
    notPrimary: 'No',
    active: 'Active',
    inactive: 'Inactive',
    notCurrent: 'Not in effect',
    validity: (from: string, to: string | null) => (to === null ? `From ${formatCivilDate(from)}` : `From ${formatCivilDate(from)} to ${formatCivilDate(to)}`),
  },
});

/** Textos de los diálogos de contacto (UX-MDM-001 §5.6 y §6.2). */
export const CONTACT_DIALOG_TEXTS = localized({
  es: {
    addTitle: 'Agregar contacto',
    editTitle: (name: string) => `Editar el contacto ${name}`,
    addSubmit: 'Agregar',
    save: 'Guardar',
    contactType: 'Tipo de contacto',
    contactTypeHelp: 'Para qué se le escribe o llama: comercial, operaciones, cobranza, aduanas…',
    inactiveType: 'Este tipo está desactivado: se conserva en el contacto, pero no se elige en contactos nuevos.',
    fullName: 'Nombre completo',
    jobTitle: 'Cargo',
    channelsGroup: 'Cómo comunicarse (al menos uno)',
    email: 'Correo electrónico',
    emailHelp: 'Por ejemplo, nombre@empresa.pe.',
    phone: 'Teléfono',
    phoneHelp: 'Con el código de país, por ejemplo +51 999 999 999. Se guarda sin espacios: +51999999999.',
    phonePreview: (phone: string) => `Se guardará como ${phone}.`,
    establishment: 'Establecimiento (opcional)',
    establishmentHelp: 'Déjalo vacío si el contacto es de todo el socio de negocio.',
    noEstablishment: 'Todo el socio de negocio',
    isPrimary: 'Contacto principal de este tipo',
    isPrimaryHelp: 'Solo puede haber un principal activo por tipo.',
    replacesPrimary: 'Reemplaza al principal actual',
    replacesPrimaryHelp: (name: string) => `El principal actual es ${name}. Al guardar, dejará de serlo y seguirá como contacto.`,
    validFrom: 'Vigente desde',
    validFromHelp: 'Vacío: desde hoy.',
    validTo: 'Vigente hasta (opcional)',
    validToHelp: 'Vacío: sin fecha de fin.',
    added: (name: string) => `Contacto ${name} agregado.`,
    saved: 'Cambios guardados.',
    deactivateTitle: (name: string) => `¿Desactivar el contacto ${name}?`,
    deactivateBody:
      'Dejará de ofrecerse como contacto del socio de negocio. No se puede reactivar: si la persona vuelve, se agrega como un contacto nuevo. Los datos se conservan según la política de datos personales.',
    deactivatePrimary: 'Es el contacto principal de su tipo: no se elige otro automáticamente.',
    deactivateConfirm: 'Desactivar',
    deactivated: (name: string) => `Contacto ${name} desactivado.`,
    loadingTypes: 'los tipos de contacto',
  },
  en: {
    addTitle: 'Add contact',
    editTitle: (name: string) => `Edit contact ${name}`,
    addSubmit: 'Add',
    save: 'Save',
    contactType: 'Contact type',
    contactTypeHelp: 'What they are contacted for: sales, operations, collections, customs…',
    inactiveType: "This type is deactivated: it's kept on the contact, but can't be chosen for new contacts.",
    fullName: 'Full name',
    jobTitle: 'Job title',
    channelsGroup: 'How to reach them (at least one)',
    email: 'Email',
    emailHelp: 'For example, name@company.pe.',
    phone: 'Phone',
    phoneHelp: "With the country code, for example +51 999 999 999. It's saved without spaces: +51999999999.",
    phonePreview: (phone: string) => `It will be saved as ${phone}.`,
    establishment: 'Establishment (optional)',
    establishmentHelp: 'Leave it empty if the contact is for the whole business partner.',
    noEstablishment: 'Whole business partner',
    isPrimary: 'Primary contact for this type',
    isPrimaryHelp: 'There can be only one active primary per type.',
    replacesPrimary: 'Replaces the current primary',
    replacesPrimaryHelp: (name: string) => `The current primary is ${name}. When you save, they will stop being primary and remain a contact.`,
    validFrom: 'Valid from',
    validFromHelp: 'Empty: from today.',
    validTo: 'Valid to (optional)',
    validToHelp: 'Empty: no end date.',
    added: (name: string) => `Contact ${name} added.`,
    saved: 'Changes saved.',
    deactivateTitle: (name: string) => `Deactivate contact ${name}?`,
    deactivateBody:
      "It will no longer be offered as a contact of the business partner. It can't be reactivated: if the person comes back, add them as a new contact. The data is kept according to the personal data policy.",
    deactivatePrimary: "It's the primary contact for its type: no other one is chosen automatically.",
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `Contact ${name} deactivated.`,
    loadingTypes: 'the contact types',
  },
});

const MESSAGES = localized<Readonly<Record<ContactField, Partial<Record<ContactIssue['kind'], string>>>>>({
  es: {
    contactTypeCode: { required: 'Elige el tipo de contacto.' },
    fullName: { required: 'Escribe el nombre completo.', too_long: 'El nombre admite hasta 200 caracteres.' },
    jobTitle: { too_long: 'El cargo admite hasta 100 caracteres.' },
    email: {
      channel_required: 'Escribe un correo o un teléfono: el contacto necesita al menos uno.',
      email_format: 'Escribe un correo con la forma nombre@empresa.pe.',
      too_long: 'El correo admite hasta 254 caracteres.',
    },
    phone: { phone_format: 'Escribe el teléfono con el código de país, por ejemplo +51 999 999 999.' },
    establishmentId: {},
    isPrimary: {},
    validFrom: { date_invalid: 'Escribe una fecha válida, por ejemplo 04/11/2026.' },
    validTo: { date_invalid: 'Escribe una fecha válida, por ejemplo 04/11/2026.' },
  },
  en: {
    contactTypeCode: { required: 'Choose the contact type.' },
    fullName: { required: 'Enter the full name.', too_long: 'The name can be up to 200 characters.' },
    jobTitle: { too_long: 'The job title can be up to 100 characters.' },
    email: {
      channel_required: 'Enter an email or a phone: the contact needs at least one.',
      email_format: 'Enter an email like name@company.pe.',
      too_long: 'The email can be up to 254 characters.',
    },
    phone: { phone_format: 'Enter the phone with the country code, for example +51 999 999 999.' },
    establishmentId: {},
    isPrimary: {},
    validFrom: { date_invalid: 'Enter a valid date, for example 04/11/2026.' },
    validTo: { date_invalid: 'Enter a valid date, for example 04/11/2026.' },
  },
});

const FIELD_TEXTS = localized({
  es: {
    primaryTaken: (name: string) => `Ya hay un contacto principal de este tipo: ${name}. Marca «Reemplaza al principal actual» o desmarca «Principal».`,
    before: (from: string) => `La fecha de fin debe ser igual o posterior al ${formatCivilDate(from)}.`,
    fallback: 'Revisa este campo.',
  },
  en: {
    primaryTaken: (name: string) => `There is already a primary contact of this type: ${name}. Check «Replaces the current primary» or uncheck «Primary».`,
    before: (from: string) => `The end date must be on or after ${formatCivilDate(from)}.`,
    fallback: 'Check this field.',
  },
});

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function contactFieldMessage(field: ContactField, issue: ContactIssue): string {
  if (issue.kind === 'primary_taken') return FIELD_TEXTS.primaryTaken(issue.name);
  if (issue.kind === 'before') return FIELD_TEXTS.before(issue.from);
  return MESSAGES[field][issue.kind] ?? FIELD_TEXTS.fallback;
}

/** Nombre con el que se muestra un contacto; si el servidor lo omitió por permiso, un texto neutro. */
export function contactName(contact: Pick<PartyContact, 'fullName'>): string {
  return contact.fullName ?? CONTACT_TEXTS.redactedName;
}
