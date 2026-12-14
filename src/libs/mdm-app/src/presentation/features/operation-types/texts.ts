/**
 * Microcopy de P-CEX-01 «Tipos de operación», su pestaña P-CEX-02 «Regímenes» y los diálogos D-CEX-01, 02, 04, 07 y 08
 * (UX-MDM-005 §3, US-CEX-001 a 005 y 027, y §6). Propuesta sin validar con usuarios (SU-CEX-23). Se dice «tipo de
 * operación» (no subtipo ni tipo de expediente) y «régimen · eje aduanero o comercial» (§6.1).
 */

export const OPERATION_TYPE_PAGE_TEXTS = {
  title: 'Tipos de operación',
  tabs: 'Catálogos de tipos de operación',
  typesTab: 'Tipos de operación',
  regimesTab: 'Regímenes',
  intro:
    'El tipo de operación y su régimen son datos de MDM que los sistemas de la suite usan por su código. Nada se borra: desactivar un elemento impide elegirlo en registros nuevos, pero lo que ya lo usa no cambia.',
} as const;

export const OPERATION_TYPE_TEXTS = {
  newItem: 'Nuevo tipo de operación',
  loading: 'los tipos de operación',
  count: (total: number) => (total === 1 ? '1 tipo de operación' : `${total} tipos de operación`),
  caption: (total: number) => `Tipos de operación, ${total}`,
  none: 'No hay tipos de operación activos.',
  noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
  noneAtAll: 'Aún no hay tipos de operación.',
  noneFound: 'Ningún tipo de operación coincide con la búsqueda.',
  nonePending: 'No hay tipos de operación pendientes de validar.',
  moreActions: (name: string) => `Más acciones del tipo de operación ${name}`,
  viewTitle: (name: string) => `Tipo de operación ${name}`,
  noSunat: 'Sin código',
  regimeUndecided: 'Régimen por decidir',
  regimeFilter: (name: string) => `Régimen: ${name}`,
  clearRegimeFilter: (name: string) => `Quitar el filtro del régimen ${name}`,
} as const;

export const OPERATION_REGIME_TEXTS = {
  newItem: 'Nuevo régimen',
  loading: 'los regímenes',
  count: (total: number) => (total === 1 ? '1 régimen' : `${total} regímenes`),
  caption: (total: number) => `Regímenes, ${total}`,
  none: 'No hay regímenes activos.',
  noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
  noneAtAll: 'Aún no hay regímenes.',
  noneFound: 'Ningún régimen coincide con la búsqueda.',
  nonePending: 'No hay regímenes pendientes de validar.',
  moreActions: (name: string) => `Más acciones del régimen ${name}`,
  viewTitle: (name: string) => `Régimen ${name}`,
  typesCount: (count: number) => (count === 0 ? 'Ninguno' : count === 1 ? '1 tipo' : `${count} tipos`),
  typesLink: (count: number, regime: string) => (count === 1 ? `Ver el tipo de operación de ${regime}` : `Ver los ${count} tipos de operación de ${regime}`),
  typesNone: 'Ningún tipo de operación usa este régimen.',
  typesOf: 'Tipos de operación de este régimen',
} as const;

export const OPERATION_TYPE_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  regime: 'Régimen',
  sunat: 'Código SUNAT',
  validity: 'Vigencia',
  status: 'Estado',
} as const;

export const OPERATION_REGIME_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  country: 'País',
  axis: 'Eje',
  types: 'Tipos de operación',
  validity: 'Vigencia',
  status: 'Estado',
} as const;

/** Eje del régimen (§6.1): con texto; uno que la interfaz no conoce es «Otro eje» (enumeración abierta). */
export const AXIS_LABEL = { CUSTOMS: 'Aduanero', COMMERCIAL: 'Comercial', other: 'Otro eje' } as const;

export const OPERATION_TYPE_DIALOG_TEXTS = {
  createTitle: 'Nuevo tipo de operación',
  editTitle: (name: string) => `Editar el tipo de operación ${name}`,
  help: 'Lo que pide cada tipo en SIL (contenedores, crédito, cita) se registra en SIL, no aquí.',
  regime: 'Régimen',
  regimeHelp: 'Todos los regímenes vigentes. Con uno inactivo el tipo se guarda, pero no se activa hasta activar el régimen.',
  regimeEmpty: 'Elige el régimen',
  regimeNone: 'No hay regímenes vigentes. Crea uno en la pestaña «Regímenes».',
  regimeInactiveTag: 'inactivo',
  regimeOutOfValidityTag: 'fuera de vigencia',
  regimeBlocksActive: 'Este tipo está activo y no puede pasar a un régimen inactivo. Activa antes el régimen en «Regímenes» o elige uno activo.',
  regimeInactiveNotice: (regime: string) => `El régimen ${regime} está inactivo: el tipo se guardará, pero no se activará hasta que actives el régimen.`,
  goToRegimes: 'Ir a «Regímenes»',
  regimeGone: 'ya no existe en el catálogo. Elige otro.',
  sunat: 'Código SUNAT (opcional)',
  sunatHelp: 'La destinación de la DAM (casilla DESTINACIÓN), por ejemplo 40 exportación definitiva. Vacío: «Sin código».',
  created: (code: string) => `Tipo de operación ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
  conflict: 'Este tipo de operación cambió mientras lo editabas. Tus cambios siguen aquí.',
  notFoundSubject: 'el tipo de operación' as const,
} as const;

export const OPERATION_REGIME_DIALOG_TEXTS = {
  createTitle: 'Nuevo régimen',
  editTitle: (name: string) => `Editar el régimen ${name}`,
  help: 'El régimen es un dato por país: un país nuevo se suma sin cambiar la aplicación.',
  country: 'País',
  countryHelp: 'Del catálogo de Geografía. No se puede cambiar después.',
  countryFixed: (name: string) => `País: ${name}. No se puede cambiar.`,
  axis: 'Eje',
  axisHelp: 'Aduanero si lo regula la aduana; comercial si no (como el cabotaje).',
  axisEmpty: 'Elige el eje',
  axisTitle: 'Confirma el cambio de eje',
  axisBody: (count: number) =>
    `${count === 1 ? 'Lo usa 1 tipo de operación activo' : `Lo usan ${count} tipos de operación activos`}: los sistemas verán el eje nuevo al refrescar su catálogo.`,
  created: (code: string) => `Régimen ${code} creado. Queda sin activar: no se ofrece en los tipos de operación hasta activarlo.`,
  conflict: 'Este régimen cambió mientras lo editabas. Tus cambios siguen aquí.',
  notFoundSubject: 'el régimen' as const,
} as const;

/** Líneas propias de los tipos de operación y los regímenes en D-CEX-04 y D-CEX-07. */
export const OPERATION_TOGGLE_TEXTS = {
  validateManyBody: 'Confirmas que son correctos —código, nombre y sus datos propios; en los tipos de operación, régimen y código SUNAT— y se empezarán a aceptar en registros nuevos.',
  silHint: 'SIL lo ofrecerá cuando tenga sus capacidades registradas.',
  deactivateTypeLine: 'Las solicitudes de SIL que ya lo usan conservan el código.',
  deactivateRegimeLine: 'Los tipos de operación inactivos que lo tienen lo conservan.',
  regimeInactive: (regime: string) => `Activa antes el régimen ${regime} o elige otro.`,
  regimeUndecided: 'Asigna su régimen antes de activarlo: edítalo y elige uno.',
  regimeInUse: (regime: string, count: number) =>
    `No puedes desactivar ${regime}: ${count === 1 ? 'lo usa 1 tipo de operación activo' : `lo usan ${count} tipos de operación activos`}.`,
  regimeInUseUnknown: (regime: string) => `No puedes desactivar ${regime}: lo usan tipos de operación activos.`,
  regimeInUseHint: 'Desactiva antes esos tipos de operación.',
  regimeHasActiveTypesHint: (labels: readonly string[]) => `Desactiva primero ${labels.length === 1 ? 'el tipo de operación' : 'los tipos de operación'} ${labels.join(', ')}.`,
  /** D-CEX-08 por tipo (D-1062): sin régimen activo, el sembrado no se valida. */
  validateRegimeUndecided: 'Tiene el régimen por decidir: asígnale uno activo antes de validarlo.',
  validateRegimeInactive: (regime: string) => `Su régimen ${regime} está inactivo: actívalo antes de validarlo.`,
  regimeInUseLink: (regime: string) => `Ver los tipos de operación de ${regime}`,
} as const;
