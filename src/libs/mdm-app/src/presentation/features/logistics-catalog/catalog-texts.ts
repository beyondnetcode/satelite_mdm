import { formatCivilDate, formatInstant } from '@suite/ui';
import type { CatalogIssue } from '../../../domain/logistics-catalog.ts';

/**
 * Microcopy común de los catálogos pequeños de operación logística: P-CEX-01 «Tipos de operación» con «Regímenes» y
 * P-CEX-03 «Contenedores», con sus confirmaciones D-CEX-04, D-CEX-07 y D-CEX-08 (UX-MDM-005 §3.0, §5.2 y §6).
 * Propuesta sin validar con usuarios (SU-CEX-23).
 */

/** Lo común de las listas de P-CEX-01 a P-CEX-03 (§5.2 y RC-01). */
export const CATALOG_TEXTS = {
  showInactive: 'Mostrar inactivos',
  search: 'Buscar por código o nombre',
  pendingChip: (count: number) => `Pendientes de validar (${count})`,
  validateSelected: (count: number) => (count === 0 ? 'Validar y activar' : `Validar y activar (${count})`),
  validateNone: 'Elige al menos un valor para validarlo.',
  select: (code: string) => `Elegir ${code} para validarlo`,
  selectColumn: 'Elegir',
  rowActions: 'Acciones',
  edit: 'Editar',
  activate: 'Activar',
  deactivate: 'Desactivar',
  reactivate: 'Reactivar',
  noValidity: 'Sin vigencia',
  /** Etiqueta de la vigencia en la hoja de detalles, si el catálogo no la tiene como columna. */
  validityHeading: 'Vigencia',
  validity: (from: string | null, to: string | null) =>
    from === null ? (to === null ? 'Sin vigencia' : `Hasta ${formatCivilDate(to)}`) : to === null ? `Desde ${formatCivilDate(from)}` : `${formatCivilDate(from)} – ${formatCivilDate(to)}`,
  activatedBy: (by: string, at: string) => `Validado por ${by} el ${formatInstant(at)}`,
} as const;

/** Estado visible (RC-04 y RC-06): con icono y texto, nunca solo el color. */
export const CATALOG_STATE_TEXTS = {
  unactivated: 'Sin activar',
  pendingValidation: 'Pendiente de validar',
  active: 'Activo',
  inactive: 'Inactivo',
  outOfValidity: 'Fuera de vigencia',
  starts: (date: string) => `empieza el ${formatCivilDate(date)}`,
  ended: (date: string) => `venció el ${formatCivilDate(date)}`,
} as const;

/** Campos comunes de D-CEX-01 a D-CEX-06. */
export const CATALOG_FORM_TEXTS = {
  create: 'Crear',
  save: 'Guardar',
  confirmSave: 'Confirmar y guardar',
  code: 'Código',
  codeHelp: 'Letras sin tilde, números y guiones, hasta 20. No se puede cambiar después.',
  codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
  codeTaken: (name: string) => `Este código ya identifica a ${name}. Un código no se reutiliza, aunque esté inactivo.`,
  codeFixed: (code: string) => `Código: ${code}. El código no se puede cambiar.`,
  name: 'Nombre',
  nameHelp: 'Con tildes, tal como se escribe.',
  validFrom: 'Vigente desde',
  validFromHelp: 'Por defecto, hoy.',
  validFromOptional: 'Vigente desde (opcional)',
  validFromOptionalHelp: 'Vacía: sin fecha de inicio.',
  validTo: 'Vigente hasta (opcional)',
  validToHelp: 'Vacía: sin fecha de fin.',
  /** Periodo opcional (D-1062): los dos extremos vacíos son «sin vigencia». */
  period: 'Periodo (opcional)',
  periodToggle: 'Definir periodo de vigencia',
  periodToggleHelp: 'Apagado: vigente siempre, sin fecha de inicio ni de fin.',
  periodFrom: 'Vigente desde',
  periodFromHelp: 'Vacía: vigente desde siempre.',
  periodTo: 'Vigente hasta',
  periodToHelp: 'Vacía: no caduca.',
  activateNow: 'Activar ahora',
  saved: 'Cambios guardados.',
  pendingStays: 'Corregirlo no lo valida: sigue «Pendiente de validar» hasta activarlo.',
} as const;

/** Interruptor «Activo» del formulario de alta y edición (D-1062). */
export const ACTIVE_SWITCH_TEXTS = {
  label: 'Activo',
  help: 'Encendido, los sistemas de la suite lo aceptan en registros nuevos. Apagado, no se ofrece, pero lo que ya lo usa no cambia.',
  validates: 'Es de la carga inicial: encenderlo lo valida y confirma que sus datos son correctos.',
  locked: 'Es de la carga inicial y está pendiente de validar: solo el responsable de MDM puede activarlo.',
  savedAndActivated: (code: string) => `${code} guardado y activado.`,
  savedAndDeactivated: (code: string) => `${code} guardado y desactivado.`,
} as const;

/** D-CEX-04, D-CEX-07 y D-CEX-08 (§6.3) y avisos de éxito (§6.4). */
export const TOGGLE_TEXTS = {
  activateTitle: (code: string) => `¿Activar ${code}?`,
  activateBody: 'Empezará a aceptarse en registros nuevos de los sistemas de la suite.',
  validateBody: 'Es un valor de la carga inicial: al activarlo confirmas que es correcto y queda validado.',
  activateConfirm: 'Activar',
  activated: (code: string) => `${code} activado.`,
  deactivateTitle: (name: string) => `¿Desactivar ${name}?`,
  deactivateBody: 'Dejará de aceptarse en registros nuevos de los sistemas de la suite en unos minutos. Los registros que ya lo usan no cambian.',
  deactivateTail: 'Puedes reactivarlo cuando quieras.',
  deactivateConfirm: 'Desactivar',
  deactivated: (name: string) => `${name} desactivado.`,
  undo: 'Deshacer',
  reactivateTitle: (name: string) => `¿Reactivar ${name}?`,
  reactivateBody: 'Vuelve a aceptarse en registros nuevos de los sistemas de la suite.',
  reactivateConfirm: 'Reactivar',
  reactivated: (code: string) => `${code} vuelve a ofrecerse en registros nuevos.`,
  toggleConflict: 'Este elemento cambió mientras lo veías.',
  validateTitle: (count: number) => (count === 1 ? '¿Validar y activar 1 valor?' : `¿Validar y activar ${count} valores?`),
  validateManyBody: 'Confirmas que son correctos —código, nombre y sus datos propios— y se empezarán a aceptar en registros nuevos.',
  validateConfirm: 'Validar y activar',
  validated: (count: number) => (count === 1 ? '1 valor validado.' : `${count} valores validados.`),
  validateSummary: (done: number, total: number) => `Se validaron ${done} de ${total}. Los demás siguen pendientes:`,
  validateClose: 'Cerrar',
  failedRegime: 'Asigna o activa su régimen antes de validarlo.',
  failedChanged: 'Cambió mientras validabas: revísalo y vuelve a intentarlo.',
  failedAlready: 'Ya estaba activo.',
  failedForbidden: 'No tienes permiso para activarlo. Si lo necesitas, pídelo al responsable de MDM.',
  failedClassInactive: 'Activa antes su categoría.',
  failedOther: 'No se pudo activar.',
} as const;

const FIELD_NAMES = {
  code: 'el código',
  name: 'el nombre',
  regimeCode: 'el régimen',
  sunatCode: 'el código SUNAT',
  countryCode: 'el país',
  axis: 'el eje',
  validFrom: 'la fecha de inicio',
  validTo: 'la fecha de fin',
  feet: 'los pies',
  isReefer: '«Refrigerado»',
  classCode: 'la categoría',
  description: 'la descripción',
  modality: 'la modalidad',
} as const;

export type CatalogField = keyof typeof FIELD_NAMES;

/** Un campo que se elige de una lista se «elige»; el resto se «indica». */
function requiredText(field: CatalogField): string {
  const chosen: readonly CatalogField[] = ['regimeCode', 'countryCode', 'axis', 'classCode', 'modality'];
  return chosen.includes(field) ? `Elige ${FIELD_NAMES[field]}.` : `Indica ${FIELD_NAMES[field]}.`;
}

/** Mensaje de un problema de campo (UX-MDM-005 §6.2): dice qué pasó y cómo corregirlo. */
export function catalogIssueText(field: CatalogField, issue: CatalogIssue): string {
  switch (issue.kind) {
    case 'required':
      return requiredText(field);
    case 'too_long':
      return `Usa como máximo ${issue.max} caracteres.`;
    case 'code_format':
      return 'Usa letras sin tilde, números y guiones, hasta 20 caracteres.';
    case 'taken':
      return 'Este código ya existe en el catálogo. Un código no se reutiliza, aunque esté inactivo.';
    case 'date_invalid':
      return 'Escribe una fecha válida (dd/mm/aaaa).';
    case 'before':
      return '«Vigente hasta» no puede ser anterior a «Vigente desde».';
    case 'feet_range':
      return 'Escribe los pies como número entero entre 10 y 60, por ejemplo 40.';
    default:
      return dangerousGoodsIssueText(issue);
  }
}

/** Los problemas propios del código de un IMO (API-MDM-005 §3.8). */
function dangerousGoodsIssueText(issue: Extract<CatalogIssue, { readonly kind: 'imo_format' | 'class_mismatch' | 'shape_mismatch' }>): string {
  switch (issue.kind) {
    case 'imo_format':
      return 'Escribe la clase (de 1 a 9) o una división n.m con m de 1 a 6, por ejemplo 2.1.';
    case 'class_mismatch':
      return `El IMO debe empezar por su categoría, ${issue.classCode}.`;
    case 'shape_mismatch':
      return issue.hasDivisions
        ? `La categoría ${issue.classCode} tiene divisiones: escribe ${issue.classCode}.1, ${issue.classCode}.2…`
        : `La categoría ${issue.classCode} no tiene divisiones: el IMO es ${issue.classCode}.`;
  }
}
