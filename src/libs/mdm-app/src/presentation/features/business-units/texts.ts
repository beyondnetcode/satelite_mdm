import type { BusinessUnitField, BusinessUnitIssue } from '../../../domain/business-unit-form.ts';

/**
 * Microcopy de P-MDM-10 «Unidades de negocio» (PROP-MDM-006 §9.3; mismo patrón que «Tipos de contacto») y del visor de la
 * consulta transversal BU-06. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const BUSINESS_UNIT_TEXTS = {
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
} as const;

export const BUSINESS_UNIT_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  description: 'Descripción',
  status: 'Estado',
} as const;

/** Textos de los diálogos de P-MDM-10. */
export const BUSINESS_UNIT_DIALOG_TEXTS = {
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
  deactivateConfirm: 'Desactivar',
  deactivated: (name: string) => `Unidad de negocio ${name} desactivada.`,
  activateTitle: (name: string) => `¿Reactivar la unidad de negocio ${name}?`,
  activateBody: 'Se podrá asignar de nuevo a las empresas del grupo.',
  activateConfirm: 'Reactivar',
  activated: (name: string) => `Unidad de negocio ${name} reactivada.`,
  toggleConflict: 'Otra persona cambió esta unidad de negocio mientras la veías.',
} as const;

/** Visor de BU-06 (BU-UC-06 y BU-UC-07): quién opera una unidad o qué unidades usan un sistema, hoy. */
export const ASSIGNMENTS_TEXTS = {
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
} as const;

const MESSAGES: Readonly<Record<BusinessUnitField, Partial<Record<BusinessUnitIssue['kind'], string>>>> = {
  code: {
    required: 'Escribe un código.',
    code_format: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres. Por ejemplo, DEPOT.',
    taken: 'Ya existe una unidad de negocio con este código, aunque esté desactivada. Usa otro código.',
  },
  name: { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
  description: { too_long: 'La descripción admite hasta 500 caracteres.' },
};

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function businessUnitFieldMessage(field: BusinessUnitField, issue: BusinessUnitIssue): string {
  return MESSAGES[field][issue.kind] ?? 'Revisa este campo.';
}
