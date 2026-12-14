import { formatCivilDate } from '@suite/ui';

/**
 * Microcopy de «Clases IMO» (API-MDM-005 0.6.0 §3.7 a §3.9): pestañas «Categorías» e «IMO», sus diálogos y la
 * importación en Excel. Propuesta sin validar con usuarios, como el resto de los catálogos pequeños (SU-CEX-23). Se
 * dice «categoría» para la clase de peligro y «IMO» para lo que se elige; lo común está en `logistics-catalog`.
 */

export const DANGEROUS_GOODS_PAGE_TEXTS = {
  title: 'Clases IMO',
  tabs: 'Clases IMO',
  classesTab: 'Categorías',
  divisionsTab: 'IMO',
  indicators: 'Estado del catálogo',
  complete: 'Completos',
  completeHelp: 'Activos y vigentes',
  pending: 'Pendientes de validar',
  pendingHelp: 'De la carga inicial, sin activar nunca',
  observed: 'Observados',
  observedHelp: 'Activos vencidos o fuera de la vigencia de su categoría',
  breakdown: (classes: number, divisions: number) => `${classes} ${classes === 1 ? 'categoría' : 'categorías'} · ${divisions} IMO`,
  importAction: 'Importar Excel',
  templateAction: 'Descargar plantilla',
  templateFile: 'plantilla-clases-imo.xlsx',
  templateFailed: 'No se pudo descargar la plantilla.',
} as const;

export const CLASS_TEXTS = {
  newItem: 'Nueva categoría',
  loading: 'las categorías IMO',
  count: (total: number) => (total === 1 ? '1 categoría' : `${total} categorías`),
  caption: (total: number) => `Categorías IMO, ${total}`,
  none: 'No hay categorías activas.',
  noneHint: 'Enciende «Mostrar inactivas» para ver las desactivadas.',
  noneAtAll: 'Aún no hay categorías IMO.',
  noneFound: 'Ninguna categoría coincide con la búsqueda.',
  nonePending: 'No hay categorías pendientes de validar.',
  moreActions: (name: string) => `Más acciones de la categoría ${name}`,
  viewTitle: (name: string) => `Categoría ${name}`,
  showInactive: 'Mostrar inactivas',
} as const;

export const DIVISION_TEXTS = {
  newItem: 'Nuevo IMO',
  loading: 'los IMO',
  count: (total: number) => `${total} IMO`,
  caption: (total: number) => `IMO, ${total}`,
  none: 'No hay IMO activos.',
  noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
  noneAtAll: 'Aún no hay IMO.',
  noneFound: 'Ningún IMO coincide con la búsqueda.',
  nonePending: 'No hay IMO pendientes de validar.',
  moreActions: (name: string) => `Más acciones del IMO ${name}`,
  viewTitle: (name: string) => `IMO ${name}`,
} as const;

export const DANGEROUS_GOODS_COLUMNS = {
  divisions: 'IMO activos',
  description: 'Descripción',
  category: 'Categoría',
} as const;

/** Estado de la fila (con icono y texto, nunca solo el color). La categoría se nombra en femenino. */
export const DANGEROUS_GOODS_STATE_TEXTS = {
  active: { feminine: 'Activa', masculine: 'Activo' },
  inactive: { feminine: 'Inactiva', masculine: 'Inactivo' },
  pending: 'Pendiente de validar',
  expired: (date: string) => `Observado: venció el ${formatCivilDate(date)}`,
  outsideClass: 'Observado: vigencia fuera de la de su categoría',
  starts: (date: string) => `Empieza el ${formatCivilDate(date)}`,
  reason: (reason: string) => `Motivo: ${reason}`,
  activeCount: (active: number, total: number) => `${active}/${total}`,
  activeCountLabel: (active: number, total: number) => `${active} de ${total} IMO activos. Ver sus IMO`,
} as const;

export const CATEGORY_FILTER_TEXTS = {
  label: 'Categoría',
  any: 'Todas',
  option: (code: string, name: string) => `${code} · ${name}`,
} as const;

export const CLASS_DIALOG_TEXTS = {
  inUse: 'No puedes desactivarla: tiene IMO activos. Desactívalos antes.',
  editTitle: (name: string) => `Editar la categoría ${name}`,
  codeFixed: (code: string) => `Categoría: ${code}. El código es oficial y no cambia.`,
  divisions: (hasDivisions: boolean) => (hasDivisions ? 'Con divisiones: sus IMO son n.m (por ejemplo 2.1).' : 'Sin divisiones: su único IMO es la propia categoría.'),
  divisionsFixed: 'Es parte de la clasificación oficial y no se puede cambiar.',
  description: 'Descripción (opcional)',
  descriptionHelp: 'Hasta 500 caracteres. Resume la definición oficial; no copies el texto del Código IMDG.',
  conflict: 'Esta categoría cambió mientras la editabas. Tus cambios siguen aquí.',
} as const;

export const DIVISION_DIALOG_TEXTS = {
  createTitle: 'Nuevo IMO',
  editTitle: (name: string) => `Editar el IMO ${name}`,
  category: 'Categoría',
  categoryEmpty: 'Elige una categoría',
  categoryHelp: 'El código del IMO empieza por ella.',
  categoryInactive: 'inactiva',
  activateClassFirst: (classCode: string) => `Activa antes su categoría ${classCode}: un IMO solo se activa con su categoría activa.`,
  categoryInactiveHint: 'La categoría está inactiva: el IMO nacerá sin activar y no se podrá activar hasta activarla.',
  categoryFixed: (label: string) => `Categoría: ${label}. No se puede cambiar.`,
  code: 'Código',
  codeHelpDivisions: (code: string) => `Con divisiones: escribe ${code}.1 a ${code}.6. No se puede cambiar después.`,
  codeHelpSingle: (code: string) => `Sin divisiones: el IMO es ${code}. No se puede cambiar después.`,
  codeHelp: 'Elige antes la categoría. No se puede cambiar después.',
  codeFixed: (code: string) => `Código: ${code}. El código no se puede cambiar.`,
  description: 'Descripción (opcional)',
  descriptionHelp: 'Hasta 500 caracteres.',
  created: (code: string) => `IMO ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
  conflict: 'Este IMO cambió mientras lo editabas. Tus cambios siguen aquí.',
  codeInvalid: 'Escribe la clase (de 1 a 9) o una división n.m con m de 1 a 6, por ejemplo 2.1.',
} as const;

/** Líneas propias de «Activar» y «Desactivar» (§6.3 de UX-MDM-005). */
export const DANGEROUS_GOODS_TOGGLE_TEXTS = {
  classDeactivateLine: 'Sus IMO no se desactivan solos: desactívalos antes.',
  classInUse: (count: number) => (count === 1 ? 'Tiene 1 IMO activo: no se puede desactivar hasta desactivarlo.' : `Tiene ${count} IMO activos: no se puede desactivar hasta desactivarlos.`),
  classInUseRejected: 'No se desactivó: la categoría tiene IMO activos.',
  classInUseHint: 'Desactiva antes sus IMO en la pestaña «IMO» y vuelve a intentarlo.',
  divisionDeactivateLine: 'Las solicitudes que ya lo usan conservan el código.',
  divisionClassInactive: (name: string) => `No se activó: su categoría, ${name}, está inactiva.`,
  divisionClassInactiveHint: 'Activa antes la categoría en la pestaña «Categorías».',
  reason: 'Motivo (opcional)',
  reasonHelp: 'Queda en la ficha, por ejemplo «Organización no opera material radiactivo».',
  validateClassesBody: 'Confirmas que son correctas —código, nombre y descripción— y sus IMO activos se empezarán a aceptar en registros nuevos.',
  validateDivisionsBody: 'Confirmas que son correctos —código, nombre y descripción—. Solo se activan los IMO con su categoría activa.',
} as const;

/** Avisos de éxito de la categoría, en femenino (§6.4 de UX-MDM-005). */
export const CLASS_DONE_TEXTS = {
  activated: (code: string) => `Categoría ${code} activada.`,
  reactivated: (code: string) => `La categoría ${code} vuelve a ofrecerse en registros nuevos.`,
  deactivated: (name: string) => `${name}: categoría desactivada.`,
} as const;

/** Importación en Excel (DI-01 a DI-03, §3.9). */
export const IMPORT_TEXTS = {
  title: 'Importar clases IMO',
  intro: 'Sube la plantilla de Excel completada. Primero verás qué cambiaría; nada se guarda hasta que confirmes.',
  rules: 'La importación no activa, no desactiva ni borra: lo nuevo nace sin activar y lo que no viene en el archivo no cambia.',
  excelWarning: 'Excel convierte «1.1» en una fecha: usa la plantilla, que guarda el código como texto, y no cambies el formato de esa columna.',
  file: 'Archivo',
  fileHelp: 'Libro .xlsx con la hoja «Clases IMO», hasta 1 MB y 500 filas.',
  fileRequired: 'Elige el archivo de Excel.',
  fileType: 'El archivo debe ser un libro de Excel (.xlsx).',
  fileTooLarge: 'El archivo supera 1 MB.',
  preview: 'Previsualizar',
  previewing: 'Analizando el archivo…',
  summary: 'Resultado de la previsualización',
  processed: 'Procesadas',
  created: 'Nuevas',
  updated: 'Con cambios',
  unchanged: 'Sin cambio',
  rejected: 'Rechazadas',
  skipped: 'Omitidas',
  rowsCaption: (count: number) => `Filas con cambios o rechazadas, ${count}`,
  line: 'Fila',
  kind: 'Tipo',
  code: 'Código',
  outcome: 'Resultado',
  detail: 'Detalle',
  kindLabel: (kind: string) => (kind === 'CLASS' ? 'Categoría' : kind === 'DIVISION' ? 'IMO' : kind === '' ? '—' : kind),
  outcomeLabel: { CREATE: 'Nueva', UPDATE: 'Con cambios', UNCHANGED: 'Sin cambio', REJECTED: 'Rechazada', SKIPPED: 'Omitida' },
  changes: (fields: readonly string[]) => `Cambia ${fields.join(', ')}.`,
  inField: (field: string) => `En ${field}: `,
  nothingToApply: 'No hay nada que importar: ninguna fila es nueva ni cambia.',
  confirm: 'Confirmar importación',
  applying: 'Importando…',
  another: 'Elegir otro archivo',
  stale: 'El catálogo o el archivo cambiaron desde la previsualización. No se importó nada: vuelve a previsualizar.',
  previewAgain: 'Previsualizar de nuevo',
  applied: (created: number, updated: number) => `Importación aplicada: ${created} ${created === 1 ? 'nueva' : 'nuevas'} y ${updated} con cambios. Lo nuevo queda sin activar.`,
  appliedSkipped: (skipped: number) => `${skipped} ${skipped === 1 ? 'fila se omitió' : 'filas se omitieron'} porque otra persona las cambió al mismo tiempo.`,
} as const;

/** Columnas del libro tal como se nombran en el resultado (`changes` y `field`). */
export const IMPORT_FIELD_NAMES: Readonly<Record<string, string>> = {
  name: 'el nombre',
  description: 'la descripción',
  validFrom: 'la fecha de inicio',
  validTo: 'la fecha de fin',
  kind: 'el tipo',
  code: 'el código',
  classCode: 'la categoría',
  hasDivisions: '«hasDivisions»',
};

/** Causa de una fila rechazada (§3.9): enumeración abierta; lo que no se conoce, con el `detail` del servidor. */
export const ROW_ERROR_TEXTS: Readonly<Record<string, string>> = {
  'logistics.dangerous_goods_import.kind_invalid': 'El tipo debe ser CLASS o DIVISION.',
  'logistics.dangerous_goods_import.duplicate_row': 'Repite el tipo y el código de una fila anterior.',
  'logistics.dangerous_goods_class.has_divisions_immutable': 'La categoría ya existe y «hasDivisions» no se puede cambiar.',
  'logistics.code_invalid': 'El código no es válido: la clase (1 a 9) o una división n.m con m de 1 a 6. Si Excel lo convirtió en fecha, usa la plantilla.',
  'logistics.dangerous_goods_class_unknown': 'La categoría no existe ni viene en el archivo.',
  'logistics.dangerous_goods_division.class_mismatch': 'El código del IMO no empieza por su categoría.',
  'logistics.dangerous_goods_division.shape_mismatch': 'El código no tiene la forma que pide la categoría.',
};
