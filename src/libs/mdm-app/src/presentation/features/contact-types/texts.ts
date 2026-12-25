import type { ContactTypeField, ContactTypeIssue } from '../../../domain/contact-type-form.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de P-MDM-09 «Tipos de contacto» (API-MDM-002 0.20.0 §3.11; mismo patrón que «Tipos de rol»). Propuesta sin
 * validar con usuarios (SU-MDM-15).
 */
export const CONTACT_TYPE_TEXTS = localized({
  es: {
    title: 'Tipos de contacto',
    noPermission: 'Los tipos de contacto los mantiene quien administra los catálogos de MDM. Si necesitas uno nuevo, pídeselo a tu responsable de MDM.',
    showInactive: 'Mostrar inactivos',
    newContactType: 'Nuevo tipo de contacto',
    loading: 'los tipos de contacto',
    count: (total: number) => (total === 1 ? '1 tipo de contacto' : `${total} tipos de contacto`),
    caption: (total: number) => `Tipos de contacto, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'No hay tipos de contacto activos.',
    noneAtAll: 'Aún no hay tipos de contacto.',
    moreActions: (name: string) => `Más acciones del tipo de contacto ${name}`,
    rowActions: 'Acciones',
    active: 'Activo',
    inactive: 'Inactivo',
    noDescription: 'Sin descripción',
    edit: 'Editar',
    deactivate: 'Desactivar',
    activate: 'Reactivar',
  },
  en: {
    title: 'Contact types',
    noPermission: 'Contact types are maintained by whoever manages the MDM catalogs. If you need a new one, ask your MDM owner.',
    showInactive: 'Show inactive',
    newContactType: 'New contact type',
    loading: 'the contact types',
    count: (total: number) => (total === 1 ? '1 contact type' : `${total} contact types`),
    caption: (total: number) => `Contact types, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active contact types.',
    noneAtAll: 'There are no contact types yet.',
    moreActions: (name: string) => `More actions for contact type ${name}`,
    rowActions: 'Actions',
    active: 'Active',
    inactive: 'Inactive',
    noDescription: 'No description',
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
  },
});

export const CONTACT_TYPE_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    description: 'Descripción',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    description: 'Description',
    status: 'Status',
  },
});

/** Textos de los diálogos de P-MDM-09 (UX-MDM-001 §5.6 y §6.2). */
export const CONTACT_TYPE_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nuevo tipo de contacto',
    editTitle: (name: string) => `Editar el tipo de contacto ${name}`,
    create: 'Crear',
    save: 'Guardar',
    code: 'Código',
    codeHelp: 'Mayúsculas, números y guion bajo, por ejemplo LEGAL. No se puede cambiar después.',
    codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
    codeFixed: (code: string) => `Código: ${code}. No se puede cambiar.`,
    name: 'Nombre',
    description: 'Descripción (opcional)',
    created: (code: string) => `Tipo de contacto ${code} creado.`,
    saved: 'Cambios guardados.',
    conflict: 'Otra persona cambió este tipo de contacto mientras editabas. Tus cambios siguen aquí.',
    deactivateTitle: (name: string) => `¿Desactivar el tipo de contacto ${name}?`,
    deactivateBody: 'Ya no se podrá elegir en contactos nuevos ni al cambiar el tipo de uno existente. Los contactos que ya lo usan se conservan. Podrás reactivarlo.',
    deactivateConfirm: 'Desactivar',
    deactivated: (name: string) => `Tipo de contacto ${name} desactivado.`,
    activateTitle: (name: string) => `¿Reactivar el tipo de contacto ${name}?`,
    activateBody: 'Se podrá elegir de nuevo en los contactos de los socios de negocio.',
    activateConfirm: 'Reactivar',
    activated: (name: string) => `Tipo de contacto ${name} reactivado.`,
    toggleConflict: 'Otra persona cambió este tipo de contacto mientras lo veías.',
    checkField: 'Revisa este campo.',
  },
  en: {
    createTitle: 'New contact type',
    editTitle: (name: string) => `Edit contact type ${name}`,
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codeHelp: 'Uppercase letters, numbers and underscore, for example LEGAL. It cannot be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    codeFixed: (code: string) => `Code: ${code}. It cannot be changed.`,
    name: 'Name',
    description: 'Description (optional)',
    created: (code: string) => `Contact type ${code} created.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this contact type while you were editing. Your changes are still here.',
    deactivateTitle: (name: string) => `Deactivate contact type ${name}?`,
    deactivateBody: 'It can no longer be chosen for new contacts or when changing the type of an existing one. Contacts that already use it are kept. You can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `Contact type ${name} deactivated.`,
    activateTitle: (name: string) => `Reactivate contact type ${name}?`,
    activateBody: 'It can be chosen again in business partner contacts.',
    activateConfirm: 'Reactivate',
    activated: (name: string) => `Contact type ${name} reactivated.`,
    toggleConflict: 'Someone else changed this contact type while you were viewing it.',
    checkField: 'Check this field.',
  },
});

const MESSAGES = localized<Readonly<Record<ContactTypeField, Partial<Record<ContactTypeIssue['kind'], string>>>>>({
  es: {
    code: {
      required: 'Escribe un código.',
      code_format: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres. Por ejemplo, LEGAL.',
      taken: 'Ya existe un tipo de contacto con este código, aunque esté desactivado. Usa otro código.',
    },
    name: { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
    description: { too_long: 'La descripción admite hasta 500 caracteres.' },
  },
  en: {
    code: {
      required: 'Enter a code.',
      code_format: 'The code starts with a letter and has only letters, numbers and underscore, 2 to 50 characters. For example, LEGAL.',
      taken: 'A contact type with this code already exists, even if deactivated. Use another code.',
    },
    name: { required: 'Enter the name.', too_long: 'The name allows up to 200 characters.' },
    description: { too_long: 'The description allows up to 500 characters.' },
  },
});

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function contactTypeFieldMessage(field: ContactTypeField, issue: ContactTypeIssue): string {
  return MESSAGES[field][issue.kind] ?? CONTACT_TYPE_DIALOG_TEXTS.checkField;
}
