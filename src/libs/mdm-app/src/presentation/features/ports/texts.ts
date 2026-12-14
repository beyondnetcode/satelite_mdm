import type { ImportStatus, TradeFunction, TradeLocationOrigin, UneceStatus } from '@mdm/contracts';
import type { PortIssue } from '../../../domain/port-form.ts';
import type { UnusableReason } from '../../../domain/port-search.ts';

/**
 * Microcopy de Puertos (UX-MDM-005 §6; US-CEX-020 a 026). Tuteo y frases cortas; los textos son propuesta sin validar
 * con usuarios (SU-CEX-23). `{…}` es un dato que la interfaz rellena.
 */

/** Funciones UN/LOCODE (API-MDM-003 §5.5) como se leen en la pantalla. */
export const FUNCTION_NAME: Readonly<Record<TradeFunction, string>> = {
  SEAPORT: 'Puerto',
  RAIL: 'Ferrocarril',
  ROAD: 'Carretera',
  AIRPORT: 'Aeropuerto',
  POSTAL: 'Postal',
  MULTIMODAL: 'Terminal interior',
  FIXED_TRANSPORT: 'Transporte fijo',
  INLAND_WATERWAY: 'Vía fluvial',
  SPECIAL_ECONOMIC_ZONE: 'Zona económica especial',
  NOT_OFFICIAL: 'No oficial',
  BORDER_CROSSING: 'Paso de frontera',
};

/** Estados UNECE con su código: el código lo usan aduanas y operaciones, el texto lo explica. */
export const UNECE_STATUS_NAME: Readonly<Record<UneceStatus, string>> = {
  AA: 'Aprobado por la autoridad nacional',
  AC: 'Aprobado por la aduana',
  AF: 'Aprobado por el organismo nacional de facilitación',
  AI: 'Adoptado por un organismo internacional',
  AM: 'Aprobado por la agencia de mantenimiento',
  AQ: 'Aprobado, funciones sin verificar',
  AS: 'Aprobado por el organismo nacional de normalización',
  RL: 'Lugar reconocido',
  RN: 'Solicitud de una fuente nacional',
  RQ: 'Solicitud en estudio',
  XX: 'Se retirará',
};

export const ORIGIN_NAME: Readonly<Record<TradeLocationOrigin, string>> = { Unece: 'UNECE', Manual: 'Manual' };

export const UNUSABLE_REASON: Readonly<Record<UnusableReason, string>> = {
  inactive: 'Está inactivo.',
  unece_status: 'Estado UNECE en estudio o no reconocido.',
  border_only: 'Solo función frontera heredada.',
  not_official: 'Sus funciones no son oficiales.',
};

export const IMPORT_STATUS_NAME: Readonly<Record<ImportStatus, string>> = {
  Received: 'Procesando',
  Parsing: 'Procesando',
  ReadyForReview: 'Listo para revisar',
  Failed: 'Con error',
  Approved: 'Aplicando',
  Applying: 'Aplicando',
  Applied: 'Aplicado',
  AppliedWithErrors: 'Aplicado con errores',
  Rejected: 'Rechazado',
};

export const PORT_TEXTS = {
  title: 'Puertos',
  internalUse: 'Datos de UN/LOCODE para uso interno: no se comparten fuera de Organización.',
  internalUseTag: 'Uso interno',
  country: 'País',
  countryAny: 'Todos los países',
  text: 'Buscar por UN/LOCODE o nombre',
  textField: 'UN/LOCODE o nombre',
  textFieldHelp: 'Al menos 3 caracteres, o elige un país.',
  function: 'Función',
  functionAny: 'Todas las funciones',
  uneceStatus: 'Estado UNECE',
  uneceStatusAny: 'Todos los estados',
  usableOnly: 'Solo válidos para documentos',
  origin: 'Origen',
  originAny: 'Todos los orígenes',
  includeInactive: 'Incluir inactivos',
  clear: 'Limpiar',
  clearFilters: 'Quitar filtros',
  openPort: 'Abrir la ficha del puerto',
  countrySupport: 'Filtrar por este país',
  newPort: 'Nuevo puerto',
  importUnLocode: 'Importar UN/LOCODE',
  imports: 'Importaciones',
  pendingBadge: (count: number, more: boolean) => `${String(count)}${more ? ' o más' : ''} ${count === 1 && !more ? 'lote pendiente' : 'lotes pendientes'} de aprobar`,
  idle: 'Elige un país o escribe al menos 3 caracteres del UN/LOCODE o del nombre para buscar.',
  textTooShort: 'Escribe al menos 3 caracteres o elige un país.',
  serverFilterRequired: 'Falta un filtro que acote la búsqueda: elige un país o escribe al menos 3 caracteres del UN/LOCODE o del nombre.',
  none: 'Ningún puerto coincide con estos filtros',
  loadMore: 'Cargar más',
  loading: 'Cargando…',
  caption: 'Puertos encontrados',
  shown: (count: number, more: boolean) => `${String(count)} ${count === 1 ? 'puerto' : 'puertos'}${more ? ' (hay más)' : ''}`,
  columns: { unLocode: 'UN/LOCODE', name: 'Nombre', division: 'División', functions: 'Funciones', unece: 'Estado UNECE', usable: 'Válido para documentos', origin: 'Origen', status: 'Estado' },
  yes: 'Sí',
  no: 'No',
  active: 'Activo',
  inactive: 'Inactivo',
} as const;

export const PORT_DETAIL_TEXTS = {
  back: 'Volver a Puertos',
  notFound: (code: string) => `No encontramos el puerto ${code}`,
  notFoundHelp: 'Revisa el UN/LOCODE de la dirección o búscalo en Puertos.',
  tradeSection: 'Comercio exterior',
  originSection: 'Origen',
  sitesSection: 'Lugares propios',
  functions: 'Funciones',
  uneceStatus: 'Estado UNECE',
  statusDate: (date: string) => `desde el ${date}`,
  iata: 'Código IATA',
  usable: 'Válido para documentos',
  country: 'País',
  fromUnece: (version: string | null) => (version === null ? 'Importado de UNECE' : `Importado de UNECE ${version}`),
  manual: (person: string, date: string) => `Alta manual por ${person} el ${date}`,
  originUnknown: 'Sin dato de origen.',
  sites: (count: number) => (count === 0 ? 'No tiene lugares propios.' : `${String(count)} ${count === 1 ? 'lugar propio' : 'lugares propios'} (terminales, depósitos).`),
  viewInGeography: 'Ver en Geografía',
  edit: 'Editar',
  deactivate: 'Desactivar',
  reactivate: 'Reactivar',
  reactivated: (code: string) => `${code} vuelve a ofrecerse en registros nuevos.`,
  deactivated: (code: string) => `${code} ya no se ofrece en registros nuevos.`,
  readOnlyHint: 'Solo el responsable de MDM corrige un puerto; puedes pedírselo.',
} as const;

export const PORT_FORM_TEXTS = {
  newTitle: 'Nuevo puerto',
  editTitle: (name: string, code: string) => `Editar ${name} (${code})`,
  save: 'Guardar',
  create: 'Dar de alta',
  country: 'País',
  unLocode: 'UN/LOCODE',
  unLocodeHelp: (country: string) => `Empieza por ${country}; escribe los tres caracteres siguientes.`,
  unLocodeNeedsCountry: 'Elige primero el país.',
  name: 'Nombre oficial',
  division: 'División que lo contiene',
  divisionHelp: 'Distrito, provincia o departamento vigente del mismo país. Escribe al menos 2 letras.',
  divisionNone: 'Ninguna división vigente coincide.',
  divisionMatches: (count: number) => `${String(count)} ${count === 1 ? 'división' : 'divisiones'}`,
  functions: 'Funciones',
  borderNote: 'Tiene «Paso de frontera» (función heredada): no se asigna a mano y se quitará al guardar.',
  uneceStatus: 'Estado UNECE',
  uneceStatusDate: 'Fecha del estado UNECE',
  usableYes: 'Con este estado y estas funciones quedará válido para documentos.',
  usableNo: 'Con este estado o estas funciones no quedará válido para documentos.',
  iata: 'Código IATA (opcional)',
  iataHelp: 'Tres letras, si es un aeropuerto.',
  reason: 'Motivo',
  newReasonHelp: 'Por qué lo das de alta fuera de la importación.',
  editReasonHelp: 'Por qué corriges este puerto.',
  importedNote: 'La próxima importación de UNECE mostrará esta corrección como diferencia y se decidirá cuál se queda.',
  nameNote: 'El nombre y la división se corrigen en su ficha de Geografía.',
  created: (name: string) => `${name} creado.`,
  saved: (name: string) => `${name} actualizado.`,
  conflict: 'Este puerto cambió mientras lo editabas. Tus cambios siguen aquí.',
  duplicate: (code: string) => `Este UN/LOCODE ya identifica a otro lugar (${code}). No se reutiliza.`,
  viewDuplicate: (code: string) => `Ver ${code}`,
  countryMismatch: (country: string) => `La división debe estar en ${country}.`,
  issues: {
    countryCode: { required: 'Elige el país.' },
    locationPart: { required: 'Escribe el UN/LOCODE.', format: 'Los tres últimos caracteres son letras o dígitos del 2 al 9.' },
    officialName: { required: 'Escribe el nombre oficial.', too_long: 'Usa como máximo 200 caracteres.' },
    parentId: { required: 'Elige la división que lo contiene.' },
    functions: { required: 'Elige al menos una función.' },
    uneceStatus: { required: 'Elige el estado UNECE.' },
    uneceStatusDate: { required: 'Indica la fecha del estado UNECE.', format: 'Usa una fecha válida.' },
    iataCode: { format: 'El código IATA tiene tres letras.' },
    reason: { required: 'Indica el motivo.', too_long: 'Usa como máximo 500 caracteres.' },
  } satisfies Record<string, Partial<Record<PortIssue, string>>>,
  newReasonRequired: 'Indica por qué das de alta este puerto fuera de la importación.',
} as const;

export const PORT_TOGGLE_TEXTS = {
  deactivateTitle: (name: string, code: string) => `¿Desactivar ${name} (${code})?`,
  deactivateBody: 'Dejará de ofrecerse para operaciones y documentos nuevos. Los registros que ya lo usan no cambian. Puedes reactivarlo cuando quieras.',
  sitesNote: (count: number) => `Tiene ${String(count)} ${count === 1 ? 'lugar propio' : 'lugares propios'}: también dejan de ser válidos para documentos, porque heredan su validez.`,
  reactivateTitle: (name: string, code: string) => `¿Reactivar ${name} (${code})?`,
  reactivateBody: 'Vuelve a ofrecerse para operaciones y documentos nuevos.',
  deactivate: 'Desactivar',
  reactivate: 'Reactivar',
  reason: 'Motivo (opcional)',
  conflict: 'Este puerto cambió mientras tanto. Recarga para ver su estado.',
} as const;

/** «1 baja», «3 bajas»: el número con su sustantivo en singular o plural. */
const count = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** «3 altas · 4 cambios · 1 baja». */
const totalsLine = (added: number, changed: number, removed: number): string =>
  `${count(added, 'alta', 'altas')} · ${count(changed, 'cambio', 'cambios')} · ${count(removed, 'baja', 'bajas')}`;

export const IMPORT_TEXTS = {
  title: 'Importaciones de UN/LOCODE',
  back: 'Volver a Puertos',
  upload: 'Importar UN/LOCODE',
  empty: 'Todavía no hay importaciones de UN/LOCODE.',
  caption: 'Lotes de importación de UN/LOCODE',
  columns: { version: 'Versión', cutoff: 'Fecha de corte', uploadedBy: 'Subido por', status: 'Estado', totals: 'Totales' },
  totals: totalsLine,
  noTotals: '—',
  failedHelp: 'No pudimos leer el archivo con el formato UN/LOCODE. Sube otro archivo.',
  loadMore: 'Cargar más lotes',
  loading: 'Cargando…',
  uploadAnother: 'Subir otro archivo',
  review: (version: string) => `Revisar ${version}`,
  open: (version: string) => `Ver ${version}`,
} as const;

export const UPLOAD_TEXTS = {
  title: 'Importar UN/LOCODE',
  source: 'Fuente',
  sourceValue: 'UN/LOCODE (UNECE)',
  license: 'Licencia',
  licenseValue: 'Uso interno, no redistribuible',
  file: 'Archivo',
  fileHelp: 'CSV o ZIP de la publicación de UNECE, hasta 50 MB.',
  fileRequired: 'Elige el archivo de la publicación.',
  fileTooLarge: 'El archivo supera los 50 MB. Sube la publicación comprimida en ZIP.',
  fileType: 'El archivo debe ser CSV o ZIP.',
  fileUnreadable: 'El archivo no tiene el formato UN/LOCODE. Revisa que sea la publicación de UNECE.',
  duplicate: 'Este archivo de UNECE ya se importó.',
  openDuplicate: 'Abrir importación',
  version: 'Versión de la publicación',
  versionHelp: 'Como la publica UNECE, por ejemplo «2025-1».',
  versionRequired: 'Indica la versión de la publicación.',
  cutoff: 'Fecha de corte del dato',
  cutoffRequired: 'Indica la fecha de corte del dato.',
  submit: 'Subir',
  received: 'Importación recibida. Te avisaremos cuando el resumen esté listo.',
} as const;

/** Campos de `before`/`after` de una diferencia; uno desconocido se muestra con su nombre del contrato. */
const DIFF_FIELD_NAME: Readonly<Record<string, string>> = {
  officialName: 'Nombre',
  countryCode: 'País',
  functions: 'Funciones',
  uneceStatus: 'Estado UNECE',
  uneceStatusDate: 'Fecha del estado UNECE',
  iataCode: 'Código IATA',
  origin: 'Origen',
  status: 'Estado',
  latitude: 'Latitud',
  longitude: 'Longitud',
};

export const REVIEW_TEXTS = {
  back: 'Volver a Importaciones',
  title: (version: string) => `Importación ${version}`,
  notFound: 'No encontramos esta importación.',
  source: 'Fuente',
  cutoff: 'Fecha de corte',
  uploadedBy: 'Subido por',
  license: 'Licencia',
  summary: (added: number, changed: number, removed: number) =>
    `${totalsLine(added, changed, removed)} ${removed === 1 ? 'propuesta' : 'propuestas'} como desactivación`,
  pending: (count: number) => (count === 1 ? '1 requiere tu decisión' : `${String(count)} requieren tu decisión`),
  cards: { all: 'Todas', Added: 'Altas', Changed: 'Cambios', Removed: 'Bajas', decision: 'Requieren decisión' },
  cardCount: (label: string, count: number) => `${label}: ${String(count)}`,
  caption: 'Diferencias de la importación',
  noDiffs: 'No hay diferencias en este filtro.',
  kind: { Added: 'Alta', Changed: 'Cambio', Removed: 'Baja', SuccessionProposed: 'Sucesión propuesta', Error: 'Error' },
  current: 'Vigente',
  proposed: 'Propuesto',
  field: 'Campo',
  removedNote: 'Pasará a inactivo.',
  addedNote: 'Se dará de alta con los datos de UNECE.',
  fields: DIFF_FIELD_NAME,
  change: (label: string, before: string, after: string) => `${label}: ${before} → ${after}`,
  decision: { Accept: 'Aceptada', Exclude: 'Excluida' },
  pendingTag: 'Por decidir',
  accept: 'Aceptar',
  exclude: 'Excluir',
  acceptSelected: 'Aceptar las seleccionadas',
  excludeSelected: 'Excluir las seleccionadas',
  select: (code: string) => `Seleccionar ${code}`,
  selectPage: 'Seleccionar las pendientes cargadas',
  decided: (count: number) => (count === 1 ? '1 diferencia decidida.' : `${String(count)} diferencias decididas.`),
  approve: 'Aprobar importación',
  reject: 'Rechazar',
  pendingBlock: (count: number) => `Quedan ${String(count)} diferencias que requieren tu decisión.`,
  viewPending: 'Ver pendientes',
  readOnly: 'Esta importación la aprueba el responsable de MDM.',
  stale: 'El catálogo cambió después de calcular estas diferencias. Sube de nuevo el archivo para recalcularlas.',
  conflict: 'Otra persona decidió diferencias de este lote. Lo recargamos con sus decisiones a la vista.',
  // D-CEX-13 nombra la edición («2025-1»); la versión de la fuente ya trae el prefijo («UN/LOCODE 2025-1», API-MDM-003 §3.6).
  approveTitle: (version: string) => `¿Aprobar la importación de UN/LOCODE ${version.replace(/^UN\/LOCODE\s+/i, '')}?`,
  approveBody: (applied: number, excluded: number) =>
    `Se ${applied === 1 ? 'aplicará' : 'aplicarán'} ${count(applied, 'diferencia', 'diferencias')} y se ${excluded === 1 ? 'excluirá' : 'excluirán'} ${String(excluded)}. Las bajas pasan a inactivo; nada se borra. Esta acción no se deshace.`,
  rejectTitle: '¿Rechazar la importación?',
  rejectBody: 'Nada cambiará en el catálogo. Indica el motivo.',
  rejectReason: 'Motivo',
  rejectReasonRequired: 'Indica por qué rechazas la importación.',
  applied: (applied: number, excluded: number) =>
    `Importación aplicada: ${count(applied, 'cambio aplicado', 'cambios aplicados')}, ${count(excluded, 'excluido', 'excluidos')}.`,
  applying: 'Aplicando la importación…',
  rejected: 'Importación rechazada. Nada cambió en el catálogo.',
  decidedBy: (who: string, date: string) => `Decidido por ${who} el ${date}`,
  loadMore: 'Cargar más diferencias',
  loading: 'Cargando…',
} as const;
