import type { PortInstitutionImportColumn } from '@mdm/contracts';
import type { ImportFileIssue } from '../../../domain/port-institution-import.ts';
import type { PortInstitutionField, PortInstitutionIssue } from '../../../domain/port-institution-form.ts';

/**
 * Microcopy de «Puertos e instituciones» (PROP-MDM-008 §6): la lista con filtro mínimo (ADR-0283), las hojas «Nueva
 * asociación», «Editar» y «Carga masiva» y la confirmación de desactivar o reactivar. Propuesta sin validar con usuarios
 * (SU-MDM-15).
 */
export const PORT_INSTITUTION_TEXTS = {
  title: 'Puertos e instituciones',
  newAssociation: 'Nueva asociación',
  bulkUpload: 'Carga masiva',
  text: 'Buscar por código, descripción, UN/LOCODE o institución',
  textTooShort: 'Escribe al menos 3 caracteres.',
  port: 'Puerto',
  institution: 'Institución',
  status: 'Estado',
  statusAny: 'Todas',
  statusActive: 'Activas',
  statusInactive: 'Inactivas',
  clear: 'Quitar filtros',
  searchOptions: 'Opciones de búsqueda',
  searchOptionsApplied: (applied: number) => (applied === 0 ? 'Opciones de búsqueda' : `Opciones de búsqueda, ${String(applied)} ${applied === 1 ? 'aplicado' : 'aplicados'}`),
  searchSubmit: 'Buscar',
  reset: 'Restablecer',
  textField: 'Código, descripción, UN/LOCODE o institución',
  textFieldHelp: 'Al menos 3 caracteres.',
  portChip: (port: string) => `Puerto: ${port}`,
  removePort: (port: string) => `Quitar el filtro de puerto ${port}`,
  institutionChip: (institution: string) => `Institución: ${institution}`,
  removeInstitution: (institution: string) => `Quitar el filtro de institución ${institution}`,
  idle: 'Escribe al menos 3 caracteres, o elige un puerto, una institución o un estado para ver asociaciones.',
  serverFilterRequired: 'Falta un filtro que acote la búsqueda: escribe al menos 3 caracteres o elige un puerto, una institución o un estado.',
  none: 'Ninguna asociación coincide con estos filtros',
  loadMore: 'Cargar más',
  loading: 'Cargando…',
  loadingSubject: 'Cargando asociaciones',
  loadSubject: 'las asociaciones',
  caption: 'Asociaciones encontradas',
  shown: (count: number, more: boolean) => `${String(count)} ${count === 1 ? 'asociación' : 'asociaciones'}${more ? ' (hay más)' : ''}`,
  active: 'Activa',
  inactive: 'Desactivada',
  noGisis: 'Sin número GISIS',
  portInactive: 'Puerto inactivo',
  institutionNotEligible: 'Institución no elegible',
  institutionNotEligibleHelp: 'La institución no está activa o ya no tiene vigente el rol «Institución portuaria».',
  rowActions: 'Acciones',
  moreActions: (code: string) => `Más acciones de la asociación ${code}`,
  edit: 'Editar',
  deactivate: 'Desactivar',
  activate: 'Reactivar',
} as const;

export const PORT_INSTITUTION_COLUMNS = {
  code: 'Código',
  description: 'Descripción',
  port: 'Puerto',
  institution: 'Institución',
  gisis: 'GISIS',
  status: 'Estado',
} as const;

/** Textos de los combobox de puerto e institución (alta y filtros). */
export const PICKER_TEXTS = {
  port: 'Puerto',
  portHelp: 'Escribe al menos 3 caracteres del UN/LOCODE o del nombre. Solo puertos con función portuaria.',
  portNone: 'Ningún puerto coincide.',
  portCount: (count: number) => `${String(count)} ${count === 1 ? 'puerto' : 'puertos'}`,
  institution: 'Institución',
  institutionHelp: 'Escribe al menos 2 caracteres del código o del nombre. Solo organizaciones activas con el rol «Institución portuaria».',
  institutionNone: 'Ninguna institución portuaria activa coincide.',
  institutionCount: (count: number) => `${String(count)} ${count === 1 ? 'institución' : 'instituciones'}`,
} as const;

/** Textos de las hojas «Nueva asociación» y «Editar». */
export const PORT_INSTITUTION_FORM_TEXTS = {
  newTitle: 'Nueva asociación',
  editTitle: (code: string) => `Editar la asociación ${code}`,
  /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
  viewTitle: (code: string) => `Asociación ${code}`,
  create: 'Crear asociación',
  save: 'Guardar',
  code: 'Código',
  suffix: 'Sufijo del código',
  suffixHelp: (code: string | null) =>
    code === null ? 'Elige antes el puerto: el código empieza por su UN/LOCODE.' : `Se guardará como ${code}. Letras, números y guion; no se puede cambiar después.`,
  description: 'Descripción',
  descriptionHelp: 'Se propone a partir del puerto y la institución; puedes cambiarla.',
  gisis: 'Nº IMO GISIS (opcional)',
  gisisHelp: 'Número de la instalación portuaria: UN/LOCODE, guion y cuatro dígitos.',
  readOnlyPort: 'Puerto',
  readOnlyInstitution: 'Institución',
  readOnlyCode: 'Código',
  fixedNote: 'El puerto, la institución y el código no se pueden cambiar.',
  created: (code: string) => `Asociación ${code} creada.`,
  saved: (code: string) => `Asociación ${code} guardada.`,
  conflict: 'Otra persona cambió esta asociación mientras editabas. Tus cambios siguen aquí.',
  duplicateActive: (code: string) => `Este puerto y esta institución ya están asociados en ${code}.`,
  duplicateInactive: (code: string) => `Este puerto y esta institución ya están asociados en ${code}, que está desactivada.`,
  duplicateUnknown: 'Este puerto y esta institución ya están asociados.',
  reactivateExisting: (code: string) => `Reactivar ${code}`,
  showExisting: (code: string) => `Ver ${code} en la lista`,
  reactivated: (code: string) => `Asociación ${code} reactivada.`,
} as const;

/** Mensaje de cada problema de campo del formulario. */
export function issueText(field: PortInstitutionField, issue: PortInstitutionIssue): string {
  switch (issue.kind) {
    case 'required':
      return REQUIRED[field];
    case 'too_long':
      return 'La descripción admite hasta 200 caracteres.';
    case 'format':
      return field === 'gisisNumber' ? 'El número GISIS lleva el UN/LOCODE, un guion y cuatro dígitos (PECLL-0046).' : 'El sufijo empieza por una letra o un número y sigue con letras, números o guiones.';
    case 'port_mismatch':
      return `El número GISIS debe empezar por ${issue.unLocode}-, el UN/LOCODE del puerto.`;
  }
}

const REQUIRED: Readonly<Record<PortInstitutionField, string>> = {
  port: 'Elige el puerto.',
  institution: 'Elige la institución.',
  suffix: 'Escribe el sufijo del código.',
  description: 'Escribe la descripción.',
  gisisNumber: 'Escribe el número GISIS.',
};

/** Textos de la confirmación de desactivar o reactivar. */
export const TOGGLE_TEXTS = {
  deactivateTitle: (code: string) => `¿Desactivar la asociación ${code}?`,
  deactivateBody: 'Dejará de ofrecerse para elegir. No se borra: queda en la lista como desactivada y podrás reactivarla.',
  deactivateConfirm: 'Desactivar',
  deactivated: (code: string) => `Asociación ${code} desactivada.`,
  activateTitle: (code: string) => `¿Reactivar la asociación ${code}?`,
  activateBody: 'Se ofrecerá de nuevo para elegir. Para reactivarla, el puerto debe estar activo y la institución, elegible.',
  activateConfirm: 'Reactivar',
  activated: (code: string) => `Asociación ${code} reactivada.`,
  conflict: 'Otra persona cambió esta asociación hace un momento. Recarga para ver su estado.',
} as const;

/** Textos de la hoja «Carga masiva». */
export const IMPORT_TEXTS = {
  title: 'Carga masiva de asociaciones',
  steps: 'Descarga la plantilla, complétala y guárdala como CSV (UTF-8). Valida el archivo antes de cargarlo: si alguna fila tiene errores, no se carga ninguna.',
  template: 'Descargar la plantilla',
  file: 'Archivo CSV',
  fileHelp: 'Archivo .csv de hasta 1 MiB y 1000 filas, con la cabecera de la plantilla.',
  validate: 'Validar',
  validating: 'Validando…',
  load: (rows: number) => `Cargar ${String(rows)} ${rows === 1 ? 'asociación' : 'asociaciones'}`,
  loading: 'Cargando…',
  loadDisabled: 'Valida el archivo sin errores para poder cargarlo.',
  valid: (rows: number) => `Las ${String(rows)} filas son válidas. Ya puedes cargarlas.`,
  validOne: 'La fila es válida. Ya puedes cargarla.',
  invalid: (rows: number, wrong: number) => `${String(wrong)} de ${String(rows)} ${rows === 1 ? 'fila tiene' : 'filas tienen'} errores. Corrígelas en el archivo y vuelve a validar.`,
  reportCaption: 'Filas con errores',
  line: 'Línea',
  field: 'Campo',
  reason: 'Motivo',
  wholeRow: 'Fila',
  loaded: (rows: number) => `${String(rows)} ${rows === 1 ? 'asociación cargada' : 'asociaciones cargadas'}.`,
  rejectedOnLoad: 'Al cargar, el servidor encontró errores. No se cargó ninguna fila.',
  fileIssues: {
    required: 'Elige el archivo.',
    type: 'El archivo debe ser .csv.',
    too_large: 'El archivo pasa de 1 MiB.',
    empty: 'El archivo está vacío.',
  } satisfies Readonly<Record<ImportFileIssue, string>>,
  rowsRequired: 'El archivo no tiene filas de datos.',
  tooManyRows: 'El archivo tiene más de 1000 filas: divídelo en varios.',
  unreadable: 'No pudimos leer el archivo. Guárdalo como CSV (UTF-8) y vuelve a elegirlo.',
} as const;

/** Nombre de cada columna en el informe. */
export const IMPORT_COLUMN_NAME: Readonly<Record<PortInstitutionImportColumn, string>> = {
  unLocode: 'UN/LOCODE',
  institutionCode: 'Institución',
  code: 'Código',
  description: 'Descripción',
  gisisNumber: 'GISIS',
};
