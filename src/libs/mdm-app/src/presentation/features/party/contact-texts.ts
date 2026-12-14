import type { PartyContact } from '@mdm/contracts';
import { formatCivilDate } from '@suite/ui';
import type { ContactField, ContactIssue } from '../../../domain/contact-form.ts';

/**
 * Microcopy de la pestaña «Contactos» de la ficha (P-MDM-02, API-MDM-002 0.20.0 §3.10, ADR-0294). Propuesta sin validar
 * con usuarios (SU-MDM-15).
 */
export const CONTACT_TEXTS = {
  tab: 'Contactos',
  heading: (code: string) => `Contactos de ${code}`,
  add: 'Agregar contacto',
  filter: 'Filtrar contactos',
  filters: { active: 'Activos', inactive: 'Inactivos', all: 'Todos' },
  noneActive: 'Esta organización no tiene contactos activos.',
  noneInactive: 'No hay contactos desactivados.',
  noneAll: 'Esta organización aún no tiene contactos.',
  loadingSubject: 'los contactos',
  /** Aviso discreto de dato personal (Ley 29733, ADR-0294). */
  privacy:
    'Datos personales (Ley 29733). Úsalos solo para la relación con esta organización y no los copies fuera de MDM. Si la persona deja el cargo, desactiva el contacto.',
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
  noEstablishment: 'Toda la organización',
  /** El servidor omitió el nombre por permiso (`redactedFields`): la pestaña no se ofrece a quien no puede leerlo. */
  redactedName: 'Contacto sin nombre visible',
  closedEstablishment: (name: string) => `${name} (cerrado)`,
  primary: 'Principal',
  notPrimary: 'No',
  active: 'Activo',
  inactive: 'Inactivo',
  notCurrent: 'Fuera de vigencia',
  validity: (from: string, to: string | null) => (to === null ? `Desde ${formatCivilDate(from)}` : `Del ${formatCivilDate(from)} al ${formatCivilDate(to)}`),
} as const;

/** Textos de los diálogos de contacto (UX-MDM-001 §5.6 y §6.2). */
export const CONTACT_DIALOG_TEXTS = {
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
  establishmentHelp: 'Déjalo vacío si el contacto es de toda la organización.',
  noEstablishment: 'Toda la organización',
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
    'Dejará de ofrecerse como contacto de la organización. No se puede reactivar: si la persona vuelve, se agrega como un contacto nuevo. Los datos se conservan según la política de datos personales.',
  deactivatePrimary: 'Es el contacto principal de su tipo: no se elige otro automáticamente.',
  deactivateConfirm: 'Desactivar',
  deactivated: (name: string) => `Contacto ${name} desactivado.`,
  loadingTypes: 'los tipos de contacto',
} as const;

const MESSAGES: Readonly<Record<ContactField, Partial<Record<ContactIssue['kind'], string>>>> = {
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
};

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function contactFieldMessage(field: ContactField, issue: ContactIssue): string {
  if (issue.kind === 'primary_taken') return `Ya hay un contacto principal de este tipo: ${issue.name}. Marca «Reemplaza al principal actual» o desmarca «Principal».`;
  if (issue.kind === 'before') return `La fecha de fin debe ser igual o posterior al ${formatCivilDate(issue.from)}.`;
  return MESSAGES[field][issue.kind] ?? 'Revisa este campo.';
}

/** Nombre con el que se muestra un contacto; si el servidor lo omitió por permiso, un texto neutro. */
export function contactName(contact: Pick<PartyContact, 'fullName'>): string {
  return contact.fullName ?? CONTACT_TEXTS.redactedName;
}
