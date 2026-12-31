import { localized } from '@suite/ui';

/**
 * Microcopy de P-CEX-01 «Tipos de operación», su pestaña P-CEX-02 «Regímenes» y los diálogos D-CEX-01, 02, 04, 07 y 08
 * (UX-MDM-005 §3, US-CEX-001 a 005 y 027, y §6). Propuesta sin validar con usuarios (SU-CEX-23). Se dice «tipo de
 * operación» (no subtipo ni tipo de expediente) y «régimen · eje aduanero o comercial» (§6.1).
 */

export const OPERATION_TYPE_PAGE_TEXTS = localized({
  es: {
    title: 'Tipos de operación',
    tabs: 'Catálogos de tipos de operación',
    typesTab: 'Tipos de operación',
    regimesTab: 'Regímenes',
    intro:
      'El tipo de operación y su régimen son datos de MDM que los sistemas de la suite usan por su código. Nada se borra: desactivar un elemento impide elegirlo en registros nuevos, pero lo que ya lo usa no cambia.',
    notFound: 'La dirección que abriste no existe en MDM.',
  },
  en: {
    title: 'Operation types',
    tabs: 'Operation type catalogs',
    typesTab: 'Operation types',
    regimesTab: 'Regimes',
    intro:
      'The operation type and its regime are MDM data that suite systems use by their code. Nothing is deleted: deactivating an item prevents choosing it in new records, but whatever already uses it stays unchanged.',
    notFound: 'The address you opened does not exist in MDM.',
  },
});

export const OPERATION_TYPE_TEXTS = localized({
  es: {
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
    noCustomsCode: 'Sin código',
    regimeUndecided: 'Régimen por decidir',
    regimeFilter: (name: string) => `Régimen: ${name}`,
    clearRegimeFilter: (name: string) => `Quitar el filtro del régimen ${name}`,
  },
  en: {
    newItem: 'New operation type',
    loading: 'the operation types',
    count: (total: number) => (total === 1 ? '1 operation type' : `${total} operation types`),
    caption: (total: number) => `Operation types, ${total}`,
    none: 'There are no active operation types.',
    noneHint: 'Turn on «Show inactive» to see the deactivated ones.',
    noneAtAll: 'There are no operation types yet.',
    noneFound: 'No operation type matches the search.',
    nonePending: 'There are no operation types pending validation.',
    moreActions: (name: string) => `More actions for operation type ${name}`,
    viewTitle: (name: string) => `Operation type ${name}`,
    noCustomsCode: 'No code',
    regimeUndecided: 'Regime to be decided',
    regimeFilter: (name: string) => `Regime: ${name}`,
    clearRegimeFilter: (name: string) => `Remove the regime filter ${name}`,
  },
});

export const OPERATION_REGIME_TEXTS = localized({
  es: {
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
  },
  en: {
    newItem: 'New regime',
    loading: 'the regimes',
    count: (total: number) => (total === 1 ? '1 regime' : `${total} regimes`),
    caption: (total: number) => `Regimes, ${total}`,
    none: 'There are no active regimes.',
    noneHint: 'Turn on «Show inactive» to see the deactivated ones.',
    noneAtAll: 'There are no regimes yet.',
    noneFound: 'No regime matches the search.',
    nonePending: 'There are no regimes pending validation.',
    moreActions: (name: string) => `More actions for regime ${name}`,
    viewTitle: (name: string) => `Regime ${name}`,
    typesCount: (count: number) => (count === 0 ? 'None' : count === 1 ? '1 type' : `${count} types`),
    typesLink: (count: number, regime: string) => (count === 1 ? `View the operation type of ${regime}` : `View the ${count} operation types of ${regime}`),
    typesNone: 'No operation type uses this regime.',
    typesOf: 'Operation types of this regime',
  },
});

export const OPERATION_TYPE_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    regime: 'Régimen',
    customs: 'Código aduanero',
    validity: 'Vigencia',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    regime: 'Regime',
    customs: 'Customs code',
    validity: 'Validity',
    status: 'Status',
  },
});

export const OPERATION_REGIME_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    country: 'País',
    axis: 'Eje',
    types: 'Tipos de operación',
    validity: 'Vigencia',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    country: 'Country',
    axis: 'Axis',
    types: 'Operation types',
    validity: 'Validity',
    status: 'Status',
  },
});

/** Eje del régimen (§6.1): con texto; uno que la interfaz no conoce es «Otro eje» (enumeración abierta). */
export const AXIS_LABEL = localized({
  es: {
    CUSTOMS: 'Aduanero',
    COMMERCIAL: 'Comercial',
    other: 'Otro eje',
  },
  en: {
    CUSTOMS: 'Customs',
    COMMERCIAL: 'Commercial',
    other: 'Other axis',
  },
});

export const OPERATION_TYPE_DIALOG_TEXTS = localized({
  es: {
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
    customs: 'Código aduanero (opcional)',
    customsHelp: 'El código del trámite en la aduana del país del régimen. En Perú es la destinación de la DAM, por ejemplo 40 exportación definitiva. Vacío: «Sin código».',
    created: (code: string) => `Tipo de operación ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
    conflict: 'Este tipo de operación cambió mientras lo editabas. Tus cambios siguen aquí.',
    notFoundSubject: 'el tipo de operación' as const,
  },
  en: {
    createTitle: 'New operation type',
    editTitle: (name: string) => `Edit operation type ${name}`,
    help: 'What each type requires in SIL (containers, credit, appointment) is recorded in SIL, not here.',
    regime: 'Regime',
    regimeHelp: 'All regimes in force. With an inactive one the type is saved, but it is not activated until the regime is.',
    regimeEmpty: 'Choose the regime',
    regimeNone: 'There are no regimes in force. Create one in the «Regimes» tab.',
    regimeInactiveTag: 'inactive',
    regimeOutOfValidityTag: 'out of validity',
    regimeBlocksActive: 'This type is active and cannot move to an inactive regime. Activate the regime in «Regimes» first or choose an active one.',
    regimeInactiveNotice: (regime: string) => `Regime ${regime} is inactive: the type will be saved, but it will not be activated until you activate the regime.`,
    goToRegimes: 'Go to «Regimes»',
    regimeGone: 'no longer exists in the catalog. Choose another.',
    customs: 'Customs code (optional)',
    customsHelp: 'The code of the procedure at the customs office of the regime’s country. In Peru it is the DAM destination, for example 40 definitive export. Empty: «No code».',
    created: (code: string) => `Operation type ${code} created. It stays inactive: systems will not accept it until it is activated.`,
    conflict: 'This operation type changed while you were editing it. Your changes are still here.',
    notFoundSubject: 'el tipo de operación' as const,
  },
});

export const OPERATION_REGIME_DIALOG_TEXTS = localized({
  es: {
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
  },
  en: {
    createTitle: 'New regime',
    editTitle: (name: string) => `Edit regime ${name}`,
    help: 'The regime is per-country data: a new country is added without changing the application.',
    country: 'Country',
    countryHelp: 'From the Geography catalog. It cannot be changed later.',
    countryFixed: (name: string) => `Country: ${name}. It cannot be changed.`,
    axis: 'Axis',
    axisHelp: 'Customs if regulated by customs; commercial otherwise (such as cabotage).',
    axisEmpty: 'Choose the axis',
    axisTitle: 'Confirm the axis change',
    axisBody: (count: number) =>
      `${count === 1 ? 'It is used by 1 active operation type' : `It is used by ${count} active operation types`}: systems will see the new axis when they refresh their catalog.`,
    created: (code: string) => `Regime ${code} created. It stays inactive: it is not offered in operation types until it is activated.`,
    conflict: 'This regime changed while you were editing it. Your changes are still here.',
    notFoundSubject: 'el régimen' as const,
  },
});

/** Líneas propias de los tipos de operación y los regímenes en D-CEX-04 y D-CEX-07. */
export const OPERATION_TOGGLE_TEXTS = localized({
  es: {
    validateManyBody: 'Confirmas que son correctos —código, nombre y sus datos propios; en los tipos de operación, régimen y código aduanero— y se empezarán a aceptar en registros nuevos.',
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
  },
  en: {
    validateManyBody: 'You confirm they are correct (code, name and their own data; for operation types, regime and customs code), and they will start being accepted in new records.',
    silHint: 'SIL will offer it once its capabilities are registered.',
    deactivateTypeLine: 'SIL requests that already use it keep the code.',
    deactivateRegimeLine: 'Inactive operation types that have it keep it.',
    regimeInactive: (regime: string) => `Activate regime ${regime} first or choose another.`,
    regimeUndecided: 'Assign its regime before activating it: edit it and choose one.',
    regimeInUse: (regime: string, count: number) =>
      `You cannot deactivate ${regime}: ${count === 1 ? 'it is used by 1 active operation type' : `it is used by ${count} active operation types`}.`,
    regimeInUseUnknown: (regime: string) => `You cannot deactivate ${regime}: it is used by active operation types.`,
    regimeInUseHint: 'Deactivate those operation types first.',
    regimeHasActiveTypesHint: (labels: readonly string[]) => `First deactivate ${labels.length === 1 ? 'the operation type' : 'the operation types'} ${labels.join(', ')}.`,
    /** D-CEX-08 por tipo (D-1062): sin régimen activo, el sembrado no se valida. */
    validateRegimeUndecided: 'Its regime is still to be decided: assign it an active one before validating it.',
    validateRegimeInactive: (regime: string) => `Its regime ${regime} is inactive: activate it before validating it.`,
    regimeInUseLink: (regime: string) => `View the operation types of ${regime}`,
  },
});
