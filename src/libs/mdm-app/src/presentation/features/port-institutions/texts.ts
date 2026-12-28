import type { PortInstitutionImportColumn } from '@mdm/contracts';
import { localized } from '@suite/ui';
import type { ImportFileIssue } from '../../../domain/port-institution-import.ts';
import type { PortInstitutionField, PortInstitutionIssue } from '../../../domain/port-institution-form.ts';

/**
 * Microcopy de «Puertos e instituciones» (PROP-MDM-008 §6): la lista con filtro mínimo (ADR-0283), las hojas «Nueva
 * asociación», «Editar» y «Carga masiva» y la confirmación de desactivar o reactivar. Propuesta sin validar con usuarios
 * (SU-MDM-15). Español e inglés (G-703).
 */
export const PORT_INSTITUTION_TEXTS = localized({
  es: {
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
  },
  en: {
    title: 'Ports and institutions',
    newAssociation: 'New association',
    bulkUpload: 'Bulk upload',
    text: 'Search by code, description, UN/LOCODE or institution',
    textTooShort: 'Type at least 3 characters.',
    port: 'Port',
    institution: 'Institution',
    status: 'Status',
    statusAny: 'All',
    statusActive: 'Active',
    statusInactive: 'Inactive',
    clear: 'Clear filters',
    searchOptions: 'Search options',
    searchOptionsApplied: (applied: number) => (applied === 0 ? 'Search options' : `Search options, ${String(applied)} applied`),
    searchSubmit: 'Search',
    reset: 'Reset',
    textField: 'Code, description, UN/LOCODE or institution',
    textFieldHelp: 'At least 3 characters.',
    portChip: (port: string) => `Port: ${port}`,
    removePort: (port: string) => `Remove the port filter ${port}`,
    institutionChip: (institution: string) => `Institution: ${institution}`,
    removeInstitution: (institution: string) => `Remove the institution filter ${institution}`,
    idle: 'Type at least 3 characters, or pick a port, an institution or a status to see associations.',
    serverFilterRequired: 'Add a filter to narrow the search: type at least 3 characters or pick a port, an institution or a status.',
    none: 'No associations match these filters',
    loadMore: 'Load more',
    loading: 'Loading…',
    loadingSubject: 'Loading associations',
    loadSubject: 'the associations',
    caption: 'Associations found',
    shown: (count: number, more: boolean) => `${String(count)} ${count === 1 ? 'association' : 'associations'}${more ? ' (more available)' : ''}`,
    active: 'Active',
    inactive: 'Deactivated',
    noGisis: 'No GISIS number',
    portInactive: 'Inactive port',
    institutionNotEligible: 'Institution not eligible',
    institutionNotEligibleHelp: 'The institution is not active or no longer holds the «Port institution» role.',
    rowActions: 'Actions',
    moreActions: (code: string) => `More actions for association ${code}`,
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
  },
});

export const PORT_INSTITUTION_COLUMNS = localized({
  es: {
    code: 'Código',
    description: 'Descripción',
    port: 'Puerto',
    institution: 'Institución',
    gisis: 'GISIS',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    description: 'Description',
    port: 'Port',
    institution: 'Institution',
    gisis: 'GISIS',
    status: 'Status',
  },
});

/** Textos de los combobox de puerto e institución (alta y filtros). */
export const PICKER_TEXTS = localized({
  es: {
    port: 'Puerto',
    portHelp: 'Escribe al menos 3 caracteres del UN/LOCODE o del nombre. Solo puertos con función portuaria.',
    portNone: 'Ningún puerto coincide.',
    portCount: (count: number) => `${String(count)} ${count === 1 ? 'puerto' : 'puertos'}`,
    institution: 'Institución',
    institutionHelp: 'Escribe al menos 2 caracteres del código o del nombre. Solo socios de negocio activos con el rol «Institución portuaria».',
    institutionNone: 'Ninguna institución portuaria activa coincide.',
    institutionCount: (count: number) => `${String(count)} ${count === 1 ? 'institución' : 'instituciones'}`,
  },
  en: {
    port: 'Port',
    portHelp: 'Type at least 3 characters of the UN/LOCODE or name. Only locations with the port function.',
    portNone: 'No ports match.',
    portCount: (count: number) => `${String(count)} ${count === 1 ? 'port' : 'ports'}`,
    institution: 'Institution',
    institutionHelp: 'Type at least 2 characters of the code or name. Only active business partners with the «Port institution» role.',
    institutionNone: 'No active port institution matches.',
    institutionCount: (count: number) => `${String(count)} ${count === 1 ? 'institution' : 'institutions'}`,
  },
});

/** Textos de las hojas «Nueva asociación» y «Editar». */
export const PORT_INSTITUTION_FORM_TEXTS = localized({
  es: {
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
  },
  en: {
    newTitle: 'New association',
    editTitle: (code: string) => `Edit association ${code}`,
    viewTitle: (code: string) => `Association ${code}`,
    create: 'Create association',
    save: 'Save',
    code: 'Code',
    suffix: 'Code suffix',
    suffixHelp: (code: string | null) =>
      code === null ? 'Pick the port first: the code starts with its UN/LOCODE.' : `It will be saved as ${code}. Letters, digits and hyphen; it can't be changed later.`,
    description: 'Description',
    descriptionHelp: 'Suggested from the port and the institution; you can change it.',
    gisis: 'IMO GISIS no. (optional)',
    gisisHelp: 'Port facility number: UN/LOCODE, hyphen and four digits.',
    readOnlyPort: 'Port',
    readOnlyInstitution: 'Institution',
    readOnlyCode: 'Code',
    fixedNote: 'The port, the institution and the code can\'t be changed.',
    created: (code: string) => `Association ${code} created.`,
    saved: (code: string) => `Association ${code} saved.`,
    conflict: 'Someone else changed this association while you were editing. Your changes are still here.',
    duplicateActive: (code: string) => `This port and this institution are already associated in ${code}.`,
    duplicateInactive: (code: string) => `This port and this institution are already associated in ${code}, which is deactivated.`,
    duplicateUnknown: 'This port and this institution are already associated.',
    reactivateExisting: (code: string) => `Reactivate ${code}`,
    showExisting: (code: string) => `View ${code} in the list`,
    reactivated: (code: string) => `Association ${code} reactivated.`,
  },
});

const ISSUE_TEXTS = localized({
  es: {
    required: {
      port: 'Elige el puerto.',
      institution: 'Elige la institución.',
      suffix: 'Escribe el sufijo del código.',
      description: 'Escribe la descripción.',
      gisisNumber: 'Escribe el número GISIS.',
    } satisfies Readonly<Record<PortInstitutionField, string>>,
    tooLong: 'La descripción admite hasta 200 caracteres.',
    gisisFormat: 'El número GISIS lleva el UN/LOCODE, un guion y cuatro dígitos (PECLL-0046).',
    suffixFormat: 'El sufijo empieza por una letra o un número y sigue con letras, números o guiones.',
    portMismatch: (unLocode: string) => `El número GISIS debe empezar por ${unLocode}-, el UN/LOCODE del puerto.`,
  },
  en: {
    required: {
      port: 'Pick the port.',
      institution: 'Pick the institution.',
      suffix: 'Enter the code suffix.',
      description: 'Enter the description.',
      gisisNumber: 'Enter the GISIS number.',
    } satisfies Readonly<Record<PortInstitutionField, string>>,
    tooLong: 'The description allows up to 200 characters.',
    gisisFormat: 'The GISIS number has the UN/LOCODE, a hyphen and four digits (PECLL-0046).',
    suffixFormat: 'The suffix starts with a letter or digit and continues with letters, digits or hyphens.',
    portMismatch: (unLocode: string) => `The GISIS number must start with ${unLocode}-, the port's UN/LOCODE.`,
  },
});

/** Mensaje de cada problema de campo del formulario. */
export function issueText(field: PortInstitutionField, issue: PortInstitutionIssue): string {
  switch (issue.kind) {
    case 'required':
      return ISSUE_TEXTS.required[field];
    case 'too_long':
      return ISSUE_TEXTS.tooLong;
    case 'format':
      return field === 'gisisNumber' ? ISSUE_TEXTS.gisisFormat : ISSUE_TEXTS.suffixFormat;
    case 'port_mismatch':
      return ISSUE_TEXTS.portMismatch(issue.unLocode);
  }
}

/** Textos de la confirmación de desactivar o reactivar. */
export const TOGGLE_TEXTS = localized({
  es: {
    deactivateTitle: (code: string) => `¿Desactivar la asociación ${code}?`,
    deactivateBody: 'Dejará de ofrecerse para elegir. No se borra: queda en la lista como desactivada y podrás reactivarla.',
    deactivateConfirm: 'Desactivar',
    deactivated: (code: string) => `Asociación ${code} desactivada.`,
    activateTitle: (code: string) => `¿Reactivar la asociación ${code}?`,
    activateBody: 'Se ofrecerá de nuevo para elegir. Para reactivarla, el puerto debe estar activo y la institución, elegible.',
    activateConfirm: 'Reactivar',
    activated: (code: string) => `Asociación ${code} reactivada.`,
    conflict: 'Otra persona cambió esta asociación hace un momento. Recarga para ver su estado.',
  },
  en: {
    deactivateTitle: (code: string) => `Deactivate association ${code}?`,
    deactivateBody: 'It will no longer be offered for selection. It isn\'t deleted: it stays in the list as deactivated and you can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (code: string) => `Association ${code} deactivated.`,
    activateTitle: (code: string) => `Reactivate association ${code}?`,
    activateBody: 'It will be offered for selection again. To reactivate it, the port must be active and the institution eligible.',
    activateConfirm: 'Reactivate',
    activated: (code: string) => `Association ${code} reactivated.`,
    conflict: 'Someone else changed this association a moment ago. Reload to see its status.',
  },
});

/** Textos de la hoja «Carga masiva». */
export const IMPORT_TEXTS = localized({
  es: {
    title: 'Carga masiva de asociaciones',
    steps: 'Descarga la plantilla, complétala y guárdala como CSV (UTF-8). Valida el archivo antes de cargarlo: si alguna fila tiene errores, no se carga ninguna.',
    template: 'Descargar la plantilla',
    file: 'Archivo CSV',
    fileHelp: 'Archivo .csv de hasta 1 MiB y 1000 filas, con la cabecera de la plantilla.',
    required: '(obligatorio)',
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
  },
  en: {
    title: 'Bulk upload of associations',
    steps: 'Download the template, fill it in and save it as CSV (UTF-8). Validate the file before uploading it: if any row has errors, none is uploaded.',
    template: 'Download the template',
    file: 'CSV file',
    fileHelp: '.csv file up to 1 MiB and 1000 rows, with the template header.',
    required: '(required)',
    validate: 'Validate',
    validating: 'Validating…',
    load: (rows: number) => `Upload ${String(rows)} ${rows === 1 ? 'association' : 'associations'}`,
    loading: 'Uploading…',
    loadDisabled: 'Validate the file with no errors to upload it.',
    valid: (rows: number) => `All ${String(rows)} rows are valid. You can upload them now.`,
    validOne: 'The row is valid. You can upload it now.',
    invalid: (rows: number, wrong: number) => `${String(wrong)} of ${String(rows)} ${rows === 1 ? 'row has' : 'rows have'} errors. Fix them in the file and validate again.`,
    reportCaption: 'Rows with errors',
    line: 'Line',
    field: 'Field',
    reason: 'Reason',
    wholeRow: 'Row',
    loaded: (rows: number) => `${String(rows)} ${rows === 1 ? 'association uploaded' : 'associations uploaded'}.`,
    rejectedOnLoad: 'The server found errors while uploading. No rows were uploaded.',
    fileIssues: {
      required: 'Pick the file.',
      type: 'The file must be .csv.',
      too_large: 'The file exceeds 1 MiB.',
      empty: 'The file is empty.',
    } satisfies Readonly<Record<ImportFileIssue, string>>,
    rowsRequired: 'The file has no data rows.',
    tooManyRows: 'The file has more than 1000 rows: split it into several.',
    unreadable: 'We couldn\'t read the file. Save it as CSV (UTF-8) and pick it again.',
  },
});

/** Nombre de cada columna en el informe. */
export const IMPORT_COLUMN_NAME = localized<Readonly<Record<PortInstitutionImportColumn, string>>>({
  es: {
    unLocode: 'UN/LOCODE',
    institutionCode: 'Institución',
    code: 'Código',
    description: 'Descripción',
    gisisNumber: 'GISIS',
  },
  en: {
    unLocode: 'UN/LOCODE',
    institutionCode: 'Institution',
    code: 'Code',
    description: 'Description',
    gisisNumber: 'GISIS',
  },
});
