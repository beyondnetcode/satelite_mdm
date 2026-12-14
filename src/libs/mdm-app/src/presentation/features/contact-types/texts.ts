import type { ContactTypeField, ContactTypeIssue } from '../../../domain/contact-type-form.ts';

/**
 * Microcopy de P-MDM-09 «Tipos de contacto» (API-MDM-002 0.20.0 §3.11; mismo patrón que «Tipos de rol»). Propuesta sin
 * validar con usuarios (SU-MDM-15).
 */
export const CONTACT_TYPE_TEXTS = {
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
} as const;

export const CONTACT_TYPE_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  description: 'Descripción',
  status: 'Estado',
} as const;

/** Textos de los diálogos de P-MDM-09 (UX-MDM-001 §5.6 y §6.2). */
export const CONTACT_TYPE_DIALOG_TEXTS = {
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
  activateBody: 'Se podrá elegir de nuevo en los contactos de las organizaciones.',
  activateConfirm: 'Reactivar',
  activated: (name: string) => `Tipo de contacto ${name} reactivado.`,
  toggleConflict: 'Otra persona cambió este tipo de contacto mientras lo veías.',
} as const;

const MESSAGES: Readonly<Record<ContactTypeField, Partial<Record<ContactTypeIssue['kind'], string>>>> = {
  code: {
    required: 'Escribe un código.',
    code_format: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres. Por ejemplo, LEGAL.',
    taken: 'Ya existe un tipo de contacto con este código, aunque esté desactivado. Usa otro código.',
  },
  name: { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
  description: { too_long: 'La descripción admite hasta 500 caracteres.' },
};

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function contactTypeFieldMessage(field: ContactTypeField, issue: ContactTypeIssue): string {
  return MESSAGES[field][issue.kind] ?? 'Revisa este campo.';
}
