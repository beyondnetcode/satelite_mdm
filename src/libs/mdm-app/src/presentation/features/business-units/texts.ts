import type { BusinessUnitField, BusinessUnitIssue } from '../../../domain/business-unit-form.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de P-MDM-10 «Unidades de negocio» (PROP-MDM-006 §9.3; mismo patrón que «Tipos de contacto») y del visor de la
 * consulta transversal BU-06. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const BUSINESS_UNIT_TEXTS = localized({
  es: {
    title: 'Unidades de negocio',
    noPermission: 'Las unidades de negocio las mantiene quien administra los catálogos de MDM. Si necesitas una nueva, pídesela a tu responsable de MDM.',
    showInactive: 'Mostrar inactivas',
    newBusinessUnit: 'Nueva unidad de negocio',
    loading: 'las unidades de negocio',
    count: (total: number) => (total === 1 ? '1 unidad de negocio' : `${total} unidades de negocio`),
    caption: (total: number) => `Unidades de negocio, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'No hay unidades de negocio activas.',
    noneAtAll: 'Aún no hay unidades de negocio.',
    moreActions: (name: string) => `Más acciones de la unidad de negocio ${name}`,
    rowActions: 'Acciones',
    active: 'Activa',
    inactive: 'Inactiva',
    noDescription: 'Sin descripción',
    edit: 'Editar',
    deactivate: 'Desactivar',
    activate: 'Reactivar',
    viewCompanies: 'Ver empresas',
  },
  en: {
    title: 'Business units',
    noPermission: 'Business units are maintained by whoever manages the MDM catalogs. If you need a new one, ask your MDM owner.',
    showInactive: 'Show inactive',
    newBusinessUnit: 'New business unit',
    loading: 'the business units',
    count: (total: number) => (total === 1 ? '1 business unit' : `${total} business units`),
    caption: (total: number) => `Business units, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active business units.',
    noneAtAll: 'There are no business units yet.',
    moreActions: (name: string) => `More actions for business unit ${name}`,
    rowActions: 'Actions',
    active: 'Active',
    inactive: 'Inactive',
    noDescription: 'No description',
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
    viewCompanies: 'View companies',
  },
});

export const BUSINESS_UNIT_COLUMNS = localized({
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

/** Textos de los diálogos de P-MDM-10. */
export const BUSINESS_UNIT_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nueva unidad de negocio',
    editTitle: (name: string) => `Editar la unidad de negocio ${name}`,
    create: 'Crear',
    save: 'Guardar',
    code: 'Código',
    codeHelp: 'Mayúsculas, números y guion bajo, por ejemplo DEPOT. No se puede cambiar después.',
    codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
    codeFixed: (code: string) => `Código: ${code}. No se puede cambiar.`,
    name: 'Nombre',
    description: 'Descripción (opcional)',
    created: (code: string) => `Unidad de negocio ${code} creada.`,
    saved: 'Cambios guardados.',
    conflict: 'Otra persona cambió esta unidad de negocio mientras editabas. Tus cambios siguen aquí.',
    deactivateTitle: (name: string) => `¿Desactivar la unidad de negocio ${name}?`,
    deactivateBody: 'Ya no se podrá asignar a otras empresas. Las empresas que ya la tienen la conservan, con un aviso. Podrás reactivarla.',
    deactivateCount: (total: number) =>
      total === 0 ? 'Ninguna empresa del grupo la tiene vigente.' : total === 1 ? 'Una empresa del grupo la tiene vigente.' : `${String(total)} empresas del grupo la tienen vigente.`,
    deactivateCountHidden: 'No puedes ver cuántas empresas la tienen: hace falta permiso para ver organizaciones.',
    deactivateConfirm: 'Desactivar',
    deactivated: (name: string) => `Unidad de negocio ${name} desactivada.`,
    activateTitle: (name: string) => `¿Reactivar la unidad de negocio ${name}?`,
    activateBody: 'Se podrá asignar de nuevo a las empresas del grupo.',
    activateConfirm: 'Reactivar',
    activated: (name: string) => `Unidad de negocio ${name} reactivada.`,
    toggleConflict: 'Otra persona cambió esta unidad de negocio mientras la veías.',
    checkField: 'Revisa este campo.',
  },
  en: {
    createTitle: 'New business unit',
    editTitle: (name: string) => `Edit business unit ${name}`,
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codeHelp: 'Uppercase letters, numbers and underscore, for example DEPOT. It cannot be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    codeFixed: (code: string) => `Code: ${code}. It cannot be changed.`,
    name: 'Name',
    description: 'Description (optional)',
    created: (code: string) => `Business unit ${code} created.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this business unit while you were editing. Your changes are still here.',
    deactivateTitle: (name: string) => `Deactivate business unit ${name}?`,
    deactivateBody: 'It can no longer be assigned to other companies. Companies that already have it keep it, with a warning. You can reactivate it.',
    deactivateCount: (total: number) =>
      total === 0 ? 'No group company currently holds it.' : total === 1 ? 'One group company currently holds it.' : `${String(total)} group companies currently hold it.`,
    deactivateCountHidden: "You can't see how many companies have it: that requires permission to view organizations.",
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `Business unit ${name} deactivated.`,
    activateTitle: (name: string) => `Reactivate business unit ${name}?`,
    activateBody: 'It can be assigned to group companies again.',
    activateConfirm: 'Reactivate',
    activated: (name: string) => `Business unit ${name} reactivated.`,
    toggleConflict: 'Someone else changed this business unit while you were viewing it.',
    checkField: 'Check this field.',
  },
});

/** Visor de BU-06 (BU-UC-06 y BU-UC-07): quién opera una unidad o qué unidades usan un sistema, hoy. */
export const ASSIGNMENTS_TEXTS = localized({
  es: {
    byUnitTitle: (name: string) => `Empresas que operan ${name}`,
    bySystemTitle: (name: string) => `Unidades de negocio que usan ${name}`,
    intro: 'Asignaciones vigentes y efectivas hoy.',
    loading: 'las asignaciones',
    none: 'Ninguna empresa del grupo la opera hoy.',
    noneBySystem: 'Ninguna unidad de negocio lo usa hoy.',
    more: 'Cargar más',
    close: 'Cerrar',
    caption: (total: number) => `Asignaciones, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    columns: { company: 'Empresa', unit: 'Unidad de negocio', systems: 'Sistemas en uso' },
  },
  en: {
    byUnitTitle: (name: string) => `Companies that operate ${name}`,
    bySystemTitle: (name: string) => `Business units that use ${name}`,
    intro: 'Assignments in force and effective today.',
    loading: 'the assignments',
    none: 'No group company operates it today.',
    noneBySystem: 'No business unit uses it today.',
    more: 'Load more',
    close: 'Close',
    caption: (total: number) => `Assignments, ${total} ${total === 1 ? 'result' : 'results'}`,
    columns: { company: 'Company', unit: 'Business unit', systems: 'Systems in use' },
  },
});

const MESSAGES = localized<Readonly<Record<BusinessUnitField, Partial<Record<BusinessUnitIssue['kind'], string>>>>>({
  es: {
    code: {
      required: 'Escribe un código.',
      code_format: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres. Por ejemplo, DEPOT.',
      taken: 'Ya existe una unidad de negocio con este código, aunque esté desactivada. Usa otro código.',
    },
    name: { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
    description: { too_long: 'La descripción admite hasta 500 caracteres.' },
  },
  en: {
    code: {
      required: 'Enter a code.',
      code_format: 'The code starts with a letter and has only letters, numbers and underscore, 2 to 50 characters. For example, DEPOT.',
      taken: 'A business unit with this code already exists, even if deactivated. Use another code.',
    },
    name: { required: 'Enter the name.', too_long: 'The name allows up to 200 characters.' },
    description: { too_long: 'The description allows up to 500 characters.' },
  },
});

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function businessUnitFieldMessage(field: BusinessUnitField, issue: BusinessUnitIssue): string {
  return MESSAGES[field][issue.kind] ?? BUSINESS_UNIT_DIALOG_TEXTS.checkField;
}
