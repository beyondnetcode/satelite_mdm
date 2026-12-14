import type { CountryNamesField, TextIssue } from '../../../domain/source-form.ts';

/**
 * Textos de las fichas de Geografía (observación 11 del inventario, G-775; G-779, observaciones 16 y 29). Cada mensaje
 * dice qué pasó, por qué y qué hacer, y habla de nombres («Departamento», «Ubigeo INEI»), no de códigos técnicos
 * (`ADM1`, `UBIGEO-INEI`), que quedan como detalle secundario.
 */

/** «Sedes que usan este lugar» (P-25). */
export const PLACE_ESTABLISHMENTS_TEXTS = {
  heading: 'Sedes que usan este lugar',
  intro: (placeName: string): string =>
    `Sedes de organizaciones cuya dirección está en ${placeName} o en un lugar que depende de él. Consúltalas antes de corregir o desactivar el lugar.`,
  empty: 'Ninguna sede usa este lugar todavía. Puedes corregirlo o desactivarlo sin afectar a organizaciones.',
  active: 'Activa',
  inactive: 'Inactiva',
  closed: 'Cerrada',
  loadMore: 'Cargar más sedes',
  loading: 'Cargando…',
  shown: (count: number, more: boolean): string => `${count} ${count === 1 ? 'sede' : 'sedes'}${more ? ' mostradas; hay más' : ''}`,
} as const;

/** Edición del lugar (PL-05, PL-09, PL-10, CD-02, CD-03; observación 29). */
export const PLACE_EDIT_TEXTS = {
  correctName: 'Corregir nombre',
  correctNameTitle: (name: string): string => `Corregir el nombre de ${name}`,
  nameLabel: 'Nombre oficial',
  nameHelp: 'Corrige la grafía (tildes, mayúsculas, ortografía). El nombre anterior queda en el historial. Un cambio de nombre por ley no se hace aquí.',
  nameRequired: 'Escribe el nombre oficial, de 1 a 200 caracteres.',
  nameUnchanged: 'El nombre es el mismo que ya tiene el lugar. Cámbialo o cancela.',
  reasonLabel: 'Motivo',
  reasonHelp: 'Por qué se corrige: queda en el historial del lugar.',
  reasonRequired: 'Escribe el motivo de la corrección, hasta 500 caracteres.',
  save: 'Guardar',
  saved: 'Nombre corregido.',
  conflict: 'Otra persona cambió este lugar mientras editabas. Tus cambios siguen aquí.',
  notFound: 'el lugar',

  addCode: 'Agregar código',
  addCodeSubmit: 'Agregar',
  addCodeTitle: (name: string): string => `Agregar un código a ${name}`,
  schemeLabel: 'Sistema de códigos',
  schemeHelp: 'Solo aparecen los sistemas que aplican a este lugar y que no son el código principal.',
  schemeNone: 'Este lugar no tiene otros sistemas de códigos disponibles.',
  schemeRequired: 'Elige el sistema de códigos.',
  valueLabel: 'Código',
  valueRequired: 'Escribe el código.',
  validFromLabel: 'Vigente desde',
  validFromHelp: 'Por defecto, hoy.',
  sourceLabel: 'Fuente',
  sourceRequired: 'Elige la fuente del código.',
  codeAdded: 'Código agregado.',

  expireCode: 'Vencer',
  expireCodeTitle: (code: string): string => `¿Vencer el código ${code}?`,
  expireCodeBody: 'El código deja de ofrecerse, pero sigue sirviendo para encontrar el lugar con documentos antiguos. No se borra.',
  expireCanonicalNote: 'Es el código principal del lugar: si no hay otro vigente, el lugar no se puede quedar sin él.',
  expireDate: 'Vence el',
  codeExpired: 'Código vencido.',

  deactivate: 'Desactivar lugar',
  reactivate: 'Reactivar lugar',
  deactivateTitle: (name: string): string => `¿Desactivar ${name}?`,
  deactivateBody: 'El lugar deja de ofrecerse para direcciones y documentos nuevos. Las sedes que ya lo usan se conservan y puedes reactivarlo cuando quieras.',
  deactivateWithUsers: 'Revisa antes la lista «Sedes que usan este lugar»: seguirán apuntando a un lugar desactivado.',
  reactivateTitle: (name: string): string => `¿Reactivar ${name}?`,
  reactivateBody: 'El lugar vuelve a ofrecerse para direcciones y documentos nuevos.',
  deactivated: 'Lugar desactivado.',
  reactivated: 'Lugar reactivado.',
  toggleConflict: 'Otra persona cambió este lugar mientras decidías. Revisa su estado antes de continuar.',
  forbiddenHint: 'Corregir lugares requiere un rol de mantenimiento de Geografía.',
  approveHint: 'Vencer el código principal requiere un rol responsable de Geografía.',
} as const;

/** Mover un lugar (PL-12, G-779): corregir un padre mal cargado. */
export const PLACE_MOVE_TEXTS = {
  action: 'Mover de lugar superior',
  title: (name: string): string => `Mover ${name} a otro lugar superior`,
  intro: 'Usa esto solo para corregir un lugar que se cargó bajo un lugar superior equivocado. Un cambio territorial real (por ejemplo, un distrito que pasa a otra provincia por ley) se registra como sucesión, no aquí.',
  rule: (levelLabel: string): string => `El nuevo lugar superior debe ser de nivel ${levelLabel}, del mismo país y estar vigente. Solo se puede mover un lugar que no tiene otros lugares que dependan de él.`,
  current: 'Lugar superior actual',
  parentLabel: 'Nuevo lugar superior',
  parentHelp: 'Escribe al menos 2 letras del nombre. Solo aparecen lugares vigentes del mismo nivel que el actual.',
  parentRequired: 'Elige el nuevo lugar superior de la lista.',
  noMatches: 'Ningún lugar vigente de ese nivel coincide. Revisa la escritura.',
  matches: (count: number): string => `${count} ${count === 1 ? 'lugar' : 'lugares'}`,
  reasonHelp: 'Por qué se corrige el lugar superior: queda en el historial del lugar.',
  submit: 'Mover',
  saved: (name: string, parent: string): string => `${name} ahora depende de ${parent}.`,
  conflict: 'Otra persona cambió este lugar mientras decidías. Revisa su estado antes de continuar.',
  hasChildrenHint: (name: string, count: number): string =>
    `${name} no se puede mover porque ${count === 1 ? 'tiene 1 lugar que depende' : `tiene ${count} lugares que dependen`} de él. Un cambio con lugares dependientes se registra como sucesión.`,
  forbiddenHint: 'Mover un lugar requiere un rol responsable de Geografía.',
  // Rechazos del servidor, dichos con nombres.
  cycle: (name: string, parent: string): string => `«${parent}» depende de ${name}: si lo eliges, se formaría un círculo. Elige otro lugar superior.`,
  levelInvalid: (name: string, levelLabel: string): string => `El lugar elegido no es del nivel ${levelLabel} que corresponde a ${name}. Elige uno del mismo nivel que el lugar superior actual.`,
  hasChildren: (name: string): string => `${name} tiene otros lugares que dependen de él, así que no se puede mover. Un cambio con lugares dependientes se registra como sucesión.`,
  parentInactive: (parent: string): string => `«${parent}» está desactivado. Reactívalo antes de mover un lugar a él, o elige otro.`,
  parentHistorical: (parent: string): string => `«${parent}» es un lugar histórico y ya no admite lugares dependientes. Elige otro.`,
  parentNotFound: 'El lugar superior elegido ya no existe. Búscalo de nuevo y elígelo de la lista.',
  codeMismatch: (name: string, code: string, parent: string, parentCode: string): string =>
    `El código oficial de ${name} (${code}) no empieza con el de «${parent}» (${parentCode}). En este sistema de códigos el código de un lugar contiene el de su lugar superior: elige un lugar superior cuyo código sea el comienzo de ${code}. Si el código de ${name} está mal cargado, avisa a Datos Maestros: el código principal no se corrige desde esta pantalla.`,
  codeMismatchShort: (name: string, parent: string): string =>
    `El código oficial de ${name} no corresponde al de «${parent}»: en este sistema de códigos el código de un lugar contiene el de su lugar superior. Elige un lugar superior cuyo código sea el comienzo del de ${name}.`,
} as const;

/** Cambiar una escalera territorial ya declarada (CO-06 con `If-Match`, G-779). */
export const TERRITORIAL_CHANGE_TEXTS = {
  action: 'Cambiar escalera territorial',
  changeTitle: (country: string): string => `Cambiar la escalera territorial de ${country}`,
  changeSubmit: 'Guardar cambios',
  changeIntro: 'Puedes renombrar niveles, agregar niveles al final y cambiar el código postal. Un nivel que ya tiene lugares no se puede quitar ni cambiar de sistema de códigos. Los nombres nuevos se ven en todas las fichas y direcciones del país.',
  schemeLocked: (count: number): string => `Este nivel ya tiene ${count} ${count === 1 ? 'lugar' : 'lugares'}: su sistema de códigos no se puede cambiar.`,
  minLevels: (count: number): string => `La escalera conserva al menos ${count} ${count === 1 ? 'nivel' : 'niveles'}, porque ${count === 1 ? 'tiene lugares' : 'el último tiene lugares'}.`,
  conflict: 'Otra persona cambió la escalera mientras editabas. Tus cambios siguen aquí.',
  changed: (country: string): string => `Escalera territorial de «${country}» actualizada.`,
  forbiddenHint: 'Cambiar la escalera requiere un rol responsable de Geografía.',
} as const;

/** Punto de referencia del lugar (PL-13, G-779). */
export const PLACE_GEOREF_TEXTS = {
  heading: 'Punto de referencia',
  none: 'Este lugar no tiene punto de referencia. Fíjalo con «Fijar punto de referencia».',
  set: 'Fijar punto de referencia',
  correct: 'Corregir punto de referencia',
  title: (name: string): string => `Punto de referencia de ${name}`,
  intro: 'Coordenadas en grados decimales (sistema WGS 84, el de los mapas y GPS). Latitud: de -90 a 90, negativa al sur. Longitud: de -180 a 180, negativa al oeste.',
  latitude: 'Latitud',
  longitude: 'Longitud',
  latitudeHelp: 'Ejemplo para Lima: -12.0464',
  longitudeHelp: 'Ejemplo para Lima: -77.0428',
  latitudeInvalid: 'Escribe la latitud en grados decimales, entre -90 y 90 (por ejemplo, -12.0464).',
  longitudeInvalid: 'Escribe la longitud en grados decimales, entre -180 y 180 (por ejemplo, -77.0428).',
  precision: 'Precisión',
  precisionHelp: 'Qué tan exacto es el punto: no es lo mismo la puerta de un almacén que el centro de un distrito.',
  precisionRequired: 'Elige qué tan exacto es el punto.',
  source: 'Fuente del punto',
  sourceRequired: 'Elige de dónde sale el punto: la fuente decide la licencia con que se puede compartir.',
  sourceVersion: 'Versión de la fuente (opcional)',
  sourceVersionLong: 'La versión de la fuente admite hasta 50 caracteres.',
  submit: 'Guardar punto',
  saved: 'Punto de referencia guardado.',
  conflict: 'Otra persona cambió este lugar mientras editabas. Tus cambios siguen aquí.',
  forbiddenHint: 'Fijar el punto de referencia requiere un rol de mantenimiento de Geografía.',
  precisions: {
    Exact: 'Punto exacto',
    Address: 'Dirección',
    Locality: 'Localidad',
    Area: 'Zona aproximada',
  },
  coordinates: (latitude: number, longitude: number): string => `${latitude}, ${longitude}`,
  fromSource: (source: string): string => `Fuente: ${source}`,
  license: { InternalOnly: 'Uso interno', Redistributable: 'Redistribuible', RedistributableWithAttribution: 'Redistribuible citando la fuente' },
} as const;

/** Ficha del lugar y del país (observación 11). */
export const GEOGRAPHY_FICHA_TEXTS = {
  placeData: 'Datos del lugar',
  officialCode: 'Código oficial principal',
  officialCodes: 'Códigos oficiales',
  noCodes: 'Este lugar no tiene códigos registrados. Agrega uno con «Agregar código».',
  noAncestors: 'Este lugar es de primer nivel: no depende de ningún otro.',
  validity: 'Vigencia',
  noEndDate: 'sin fecha de término',
  currentCode: 'vigente',
  principal: 'principal',
  childrenCount: 'Lugares que dependen de él',
  levelNotApplicable: 'No aplica',
  postalCode: 'Código postal',
  postalNo: 'No se usa código postal en este país.',
  postalYes: 'Se usa código postal.',
  postalFormat: (words: string): string => `Se usa código postal: ${words}.`,
  postalCustom: 'Se usa código postal con un formato propio del país.',
  technicalDetail: 'Detalle técnico',
  levelsHeading: 'Niveles',
  levelNoPlaces: 'Aún sin lugares',
  levelPlaces: (count: number): string => `${count} ${count === 1 ? 'lugar' : 'lugares'}`,
  addressLevel: 'Nivel de las direcciones',
  noLevels: 'Este país no tiene niveles territoriales: las sedes anotan ciudad y región como texto.',
  noSchema: 'Este país aún no tiene niveles territoriales declarados. Un responsable de Geografía puede definirlos con «Definir escalera territorial».',
} as const;

/** Pantalla principal (G-773). */
export const GEOGRAPHY_LIST_TEXTS = {
  countryFilter: 'País',
  nameField: 'Nombre',
  nameFieldHelp: 'Al menos 2 caracteres.',
  codeField: 'Código oficial',
  codeFieldHelp: 'Ubigeo, UN/LOCODE o código ISO, completo.',
  countryAny: 'Todos los países',
  /** Segunda línea de la sugerencia de país en la barra: «PER · 3 niveles». */
  countrySupport: (alpha3: string, levelCount: number): string => `${alpha3} · ${levelCount === 0 ? 'sin niveles declarados' : levelCount === 1 ? '1 nivel' : `${levelCount} niveles`}`,
  /** Enlace a la ficha del país elegido: provisional hasta P-GEO-03 (G-974). */
  countryCard: (name: string): string => `Ver ficha de ${name}`,
  countryNoneRegistered: 'Aún no hay países registrados. Un responsable de Geografía puede registrarlos con «Nuevo país».',
  levelFilter: 'Nivel',
  levelAll: 'Todos los niveles',
  levelFieldHelp: 'Del país aplicado. Si cambias de país, el nivel se quita.',
  typeFilter: 'Tipo',
  typeAll: 'Todos los tipos',
  statusFilter: 'Estado',
  statusAny: 'Estados vigentes y desactivados',
  nameTooShort: 'Escribe al menos dos caracteres para buscar por nombre.',
  clearFilters: 'Limpiar filtros',
  clearParent: 'Quitar el lugar superior',
  viewChildren: (count: number): string => `Ver los ${count} ${count === 1 ? 'lugar que depende' : 'lugares que dependen'} de él`,
  parentChip: (name: string): string => `Dependen de: ${name}`,
  resultsCaption: 'Resultados del catálogo geográfico',
  /** Lo que la columna Estado decía en cada fila: ahora solo se etiqueta lo que no es vigente (DV-GEO-08). */
  statusNote: 'Los lugares desactivados o históricos llevan una etiqueta junto al nombre; los vigentes no.',
  placesIdleTitle: 'Busca un lugar para ver resultados.',
  placesIdleHelp: 'Escribe un nombre o un código oficial, o elige un país. El estado y el tipo afinan la búsqueda, pero no bastan por sí solos.',
  placesNone: 'No hay lugares que coincidan con la búsqueda. Prueba con otro nombre, país o nivel.',
  loadMore: 'Cargar más lugares',
  loading: 'Cargando…',
  shown: (count: number, more: boolean): string => `${count} ${count === 1 ? 'lugar' : 'lugares'}${more ? ' mostrados; hay más' : ''}`,
} as const;

/** Nombre y estado del país desde su ficha (US-GEO-024, D-GEO-19; CO-04, PL-09 y PL-10). */
export const COUNTRY_EDIT_TEXTS = {
  rename: 'Cambiar nombre',
  renameTitle: (name: string) => `Cambiar el nombre de ${name}`,
  officialName: 'Nombre oficial',
  officialNameHelp: 'Tal como lo publica la autoridad, con tildes.',
  englishName: 'Nombre en inglés (opcional)',
  englishNameHelp: 'Vacío lo quita.',
  save: 'Guardar',
  saved: 'Nombre del país actualizado.',
  conflict: 'Otra persona cambió este país mientras editabas. Tus cambios siguen aquí.',
  notFoundSubject: 'el país',
  deactivate: 'Desactivar país',
  reactivate: 'Reactivar país',
  deactivateTitle: (name: string) => `¿Desactivar ${name}?`,
  deactivateBody: 'El país deja de ofrecerse para direcciones y documentos nuevos. Sus lugares y las sedes que ya lo usan se conservan. Podrás reactivarlo.',
  deactivateChildrenNote: 'Si el país tiene lugares activos, antes hay que desactivarlos.',
  reactivateTitle: (name: string) => `¿Reactivar ${name}?`,
  reactivateBody: 'El país vuelve a ofrecerse para direcciones y documentos nuevos.',
  deactivated: 'País desactivado.',
  reactivated: 'País reactivado.',
  reason: 'Motivo (opcional)',
  toggleConflict: 'Otra persona cambió este país mientras decidías. Revisa su estado antes de continuar.',
} as const;

const COUNTRY_REQUIRED: Readonly<Record<CountryNamesField, string>> = {
  officialName: 'Escribe el nombre oficial del país.',
  englishName: 'Revisa este campo.',
};

export function countryNamesFieldMessage(field: CountryNamesField, issue: TextIssue): string {
  return issue.kind === 'required' ? COUNTRY_REQUIRED[field] : `Admite hasta ${issue.max} caracteres.`;
}
