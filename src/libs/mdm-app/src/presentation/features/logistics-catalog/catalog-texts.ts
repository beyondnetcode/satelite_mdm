import { formatCivilDate, formatInstant, localized } from '@suite/ui';
import type { CatalogIssue } from '../../../domain/logistics-catalog.ts';

/**
 * Microcopy común de los catálogos pequeños de operación logística: P-CEX-01 «Tipos de operación» con «Regímenes» y
 * P-CEX-03 «Contenedores», con sus confirmaciones D-CEX-04, D-CEX-07 y D-CEX-08 (UX-MDM-005 §3.0, §5.2 y §6).
 * Propuesta sin validar con usuarios (SU-CEX-23). Español e inglés (G-703).
 */

/** Lo común de las listas de P-CEX-01 a P-CEX-03 (§5.2 y RC-01). */
export const CATALOG_TEXTS = localized({
  es: {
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
    /** Columnas y campos comunes de la lista y de la hoja de detalles. */
    code: 'Código',
    name: 'Nombre',
    status: 'Estado',
    /** Etiqueta de la vigencia en la hoja de detalles, si el catálogo no la tiene como columna. */
    validityHeading: 'Vigencia',
    validity: (from: string | null, to: string | null) =>
      from === null ? (to === null ? 'Sin vigencia' : `Hasta ${formatCivilDate(to)}`) : to === null ? `Desde ${formatCivilDate(from)}` : `${formatCivilDate(from)} – ${formatCivilDate(to)}`,
    activatedBy: (by: string, at: string) => `Validado por ${by} el ${formatInstant(at)}`,
  },
  en: {
    showInactive: 'Show inactive',
    search: 'Search by code or name',
    pendingChip: (count: number) => `Pending validation (${count})`,
    validateSelected: (count: number) => (count === 0 ? 'Validate and activate' : `Validate and activate (${count})`),
    validateNone: 'Pick at least one value to validate it.',
    select: (code: string) => `Select ${code} to validate it`,
    selectColumn: 'Select',
    rowActions: 'Actions',
    edit: 'Edit',
    activate: 'Activate',
    deactivate: 'Deactivate',
    reactivate: 'Reactivate',
    noValidity: 'No validity period',
    code: 'Code',
    name: 'Name',
    status: 'Status',
    validityHeading: 'Validity',
    validity: (from: string | null, to: string | null) =>
      from === null ? (to === null ? 'No validity period' : `Until ${formatCivilDate(to)}`) : to === null ? `From ${formatCivilDate(from)}` : `${formatCivilDate(from)} – ${formatCivilDate(to)}`,
    activatedBy: (by: string, at: string) => `Validated by ${by} on ${formatInstant(at)}`,
  },
});

/** Estado visible (RC-04 y RC-06): con icono y texto, nunca solo el color. */
export const CATALOG_STATE_TEXTS = localized({
  es: {
    unactivated: 'Sin activar',
    pendingValidation: 'Pendiente de validar',
    active: 'Activo',
    inactive: 'Inactivo',
    outOfValidity: 'Fuera de vigencia',
    starts: (date: string) => `empieza el ${formatCivilDate(date)}`,
    ended: (date: string) => `venció el ${formatCivilDate(date)}`,
  },
  en: {
    unactivated: 'Not activated',
    pendingValidation: 'Pending validation',
    active: 'Active',
    inactive: 'Inactive',
    outOfValidity: 'Out of validity',
    starts: (date: string) => `starts on ${formatCivilDate(date)}`,
    ended: (date: string) => `expired on ${formatCivilDate(date)}`,
  },
});

/** Campos comunes de D-CEX-01 a D-CEX-06. */
export const CATALOG_FORM_TEXTS = localized({
  es: {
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
  },
  en: {
    create: 'Create',
    save: 'Save',
    confirmSave: 'Confirm and save',
    code: 'Code',
    codeHelp: 'Unaccented letters, digits and hyphens, up to 20. It can\'t be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It can't be changed later.`,
    codeTaken: (name: string) => `This code already identifies ${name}. A code is never reused, even if inactive.`,
    codeFixed: (code: string) => `Code: ${code}. The code can't be changed.`,
    name: 'Name',
    nameHelp: 'With accents, as it is written.',
    validFrom: 'Valid from',
    validFromHelp: 'Defaults to today.',
    validFromOptional: 'Valid from (optional)',
    validFromOptionalHelp: 'Empty: no start date.',
    validTo: 'Valid until (optional)',
    validToHelp: 'Empty: no end date.',
    period: 'Period (optional)',
    periodToggle: 'Set a validity period',
    periodToggleHelp: 'Off: always valid, with no start or end date.',
    periodFrom: 'Valid from',
    periodFromHelp: 'Empty: valid since always.',
    periodTo: 'Valid until',
    periodToHelp: 'Empty: never expires.',
    activateNow: 'Activate now',
    saved: 'Changes saved.',
    pendingStays: 'Correcting it doesn\'t validate it: it stays «Pending validation» until activated.',
  },
});

/** Interruptor «Activo» del formulario de alta y edición (D-1062). */
export const ACTIVE_SWITCH_TEXTS = localized({
  es: {
    label: 'Activo',
    help: 'Encendido, los sistemas de la suite lo aceptan en registros nuevos. Apagado, no se ofrece, pero lo que ya lo usa no cambia.',
    validates: 'Es de la carga inicial: encenderlo lo valida y confirma que sus datos son correctos.',
    locked: 'Es de la carga inicial y está pendiente de validar: solo el responsable de MDM puede activarlo.',
    savedAndActivated: (code: string) => `${code} guardado y activado.`,
    savedAndDeactivated: (code: string) => `${code} guardado y desactivado.`,
  },
  en: {
    label: 'Active',
    help: 'On: suite systems accept it in new records. Off: it isn\'t offered, but what already uses it doesn\'t change.',
    validates: 'It comes from the initial load: turning it on validates it and confirms its data is correct.',
    locked: 'It comes from the initial load and is pending validation: only the MDM owner can activate it.',
    savedAndActivated: (code: string) => `${code} saved and activated.`,
    savedAndDeactivated: (code: string) => `${code} saved and deactivated.`,
  },
});

/** D-CEX-04, D-CEX-07 y D-CEX-08 (§6.3) y avisos de éxito (§6.4). */
export const TOGGLE_TEXTS = localized({
  es: {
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
  },
  en: {
    activateTitle: (code: string) => `Activate ${code}?`,
    activateBody: 'Suite systems will start accepting it in new records.',
    validateBody: 'It is a value from the initial load: activating it confirms it is correct and marks it as validated.',
    activateConfirm: 'Activate',
    activated: (code: string) => `${code} activated.`,
    deactivateTitle: (name: string) => `Deactivate ${name}?`,
    deactivateBody: 'Suite systems will stop accepting it in new records within a few minutes. Records that already use it don\'t change.',
    deactivateTail: 'You can reactivate it at any time.',
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `${name} deactivated.`,
    undo: 'Undo',
    reactivateTitle: (name: string) => `Reactivate ${name}?`,
    reactivateBody: 'Suite systems will accept it again in new records.',
    reactivateConfirm: 'Reactivate',
    reactivated: (code: string) => `${code} is offered again in new records.`,
    toggleConflict: 'This item changed while you were viewing it.',
    validateTitle: (count: number) => (count === 1 ? 'Validate and activate 1 value?' : `Validate and activate ${count} values?`),
    validateManyBody: 'You confirm they are correct —code, name and their own data— and they will start being accepted in new records.',
    validateConfirm: 'Validate and activate',
    validated: (count: number) => (count === 1 ? '1 value validated.' : `${count} values validated.`),
    validateSummary: (done: number, total: number) => `${done} of ${total} were validated. The rest are still pending:`,
    validateClose: 'Close',
    failedRegime: 'Assign or activate its regime before validating it.',
    failedChanged: 'It changed while you were validating: review it and try again.',
    failedAlready: 'It was already active.',
    failedForbidden: 'You don\'t have permission to activate it. If you need to, ask the MDM owner.',
    failedClassInactive: 'Activate its class first.',
    failedOther: 'It couldn\'t be activated.',
  },
});

const FIELD_NAMES_ES = {
  code: 'el código',
  name: 'el nombre',
  regimeCode: 'el régimen',
  customsCode: 'el código aduanero',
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

export type CatalogField = keyof typeof FIELD_NAMES_ES;

/** Ensanchado a `string` para que el inglés no tenga que repetir los literales del español. */
const FIELD_NAMES: Readonly<Record<CatalogField, string>> = FIELD_NAMES_ES;

const ISSUE_TEXTS = localized({
  es: {
    fieldNames: FIELD_NAMES,
    choose: (field: string) => `Elige ${field}.`,
    enter: (field: string) => `Indica ${field}.`,
    tooLong: (max: number) => `Usa como máximo ${max} caracteres.`,
    codeFormat: 'Usa letras sin tilde, números y guiones, hasta 20 caracteres.',
    taken: 'Este código ya existe en el catálogo. Un código no se reutiliza, aunque esté inactivo.',
    dateInvalid: 'Escribe una fecha válida (dd/mm/aaaa).',
    before: '«Vigente hasta» no puede ser anterior a «Vigente desde».',
    feetRange: 'Escribe los pies como número entero entre 10 y 60, por ejemplo 40.',
    imoFormat: 'Escribe la clase (de 1 a 9) o una división n.m con m de 1 a 6, por ejemplo 2.1.',
    classMismatch: (classCode: string) => `El IMO debe empezar por su categoría, ${classCode}.`,
    hasDivisions: (classCode: string) => `La categoría ${classCode} tiene divisiones: escribe ${classCode}.1, ${classCode}.2…`,
    noDivisions: (classCode: string) => `La categoría ${classCode} no tiene divisiones: el IMO es ${classCode}.`,
  },
  en: {
    fieldNames: {
      code: 'the code',
      name: 'the name',
      regimeCode: 'the regime',
      customsCode: 'the customs code',
      countryCode: 'the country',
      axis: 'the axis',
      validFrom: 'the start date',
      validTo: 'the end date',
      feet: 'the feet',
      isReefer: '«Reefer»',
      classCode: 'the class',
      description: 'the description',
      modality: 'the mode',
    },
    choose: (field: string) => `Pick ${field}.`,
    enter: (field: string) => `Enter ${field}.`,
    tooLong: (max: number) => `Use at most ${max} characters.`,
    codeFormat: 'Use unaccented letters, digits and hyphens, up to 20 characters.',
    taken: 'This code already exists in the catalog. A code is never reused, even if inactive.',
    dateInvalid: 'Enter a valid date (dd/mm/yyyy).',
    before: '«Valid until» can\'t be earlier than «Valid from».',
    feetRange: 'Enter the feet as a whole number between 10 and 60, for example 40.',
    imoFormat: 'Enter the class (1 to 9) or a division n.m with m from 1 to 6, for example 2.1.',
    classMismatch: (classCode: string) => `The IMO code must start with its class, ${classCode}.`,
    hasDivisions: (classCode: string) => `Class ${classCode} has divisions: enter ${classCode}.1, ${classCode}.2…`,
    noDivisions: (classCode: string) => `Class ${classCode} has no divisions: the IMO code is ${classCode}.`,
  },
});

/** Un campo que se elige de una lista se «elige»; el resto se «indica». */
function requiredText(field: CatalogField): string {
  const chosen: readonly CatalogField[] = ['regimeCode', 'countryCode', 'axis', 'classCode', 'modality'];
  const name = ISSUE_TEXTS.fieldNames[field];
  return chosen.includes(field) ? ISSUE_TEXTS.choose(name) : ISSUE_TEXTS.enter(name);
}

/** Mensaje de un problema de campo (UX-MDM-005 §6.2): dice qué pasó y cómo corregirlo. */
export function catalogIssueText(field: CatalogField, issue: CatalogIssue): string {
  switch (issue.kind) {
    case 'required':
      return requiredText(field);
    case 'too_long':
      return ISSUE_TEXTS.tooLong(issue.max);
    case 'code_format':
      return ISSUE_TEXTS.codeFormat;
    case 'taken':
      return ISSUE_TEXTS.taken;
    case 'date_invalid':
      return ISSUE_TEXTS.dateInvalid;
    case 'before':
      return ISSUE_TEXTS.before;
    case 'feet_range':
      return ISSUE_TEXTS.feetRange;
    default:
      return dangerousGoodsIssueText(issue);
  }
}

/** Los problemas propios del código de un IMO (API-MDM-005 §3.8). */
function dangerousGoodsIssueText(issue: Extract<CatalogIssue, { readonly kind: 'imo_format' | 'class_mismatch' | 'shape_mismatch' }>): string {
  switch (issue.kind) {
    case 'imo_format':
      return ISSUE_TEXTS.imoFormat;
    case 'class_mismatch':
      return ISSUE_TEXTS.classMismatch(issue.classCode);
    case 'shape_mismatch':
      return issue.hasDivisions ? ISSUE_TEXTS.hasDivisions(issue.classCode) : ISSUE_TEXTS.noDivisions(issue.classCode);
  }
}
