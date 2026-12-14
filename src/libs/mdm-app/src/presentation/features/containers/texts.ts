/**
 * Microcopy de P-CEX-03 «Contenedores» con sus pestañas «Tipos», «Tamaños» y «Tecnologías» y de los diálogos D-CEX-03,
 * D-CEX-05 y D-CEX-06 (UX-MDM-005 US-CEX-006 a 013 y 027, §5.2 y §6). Propuesta sin validar con usuarios (SU-CEX-23).
 * Se dice «Refrigerado», no «reefer» (§6.1). Lo común de los catálogos pequeños está en `logistics-catalog`.
 */

export const CONTAINER_PAGE_TEXTS = {
  title: 'Contenedores',
  tabs: 'Catálogos de contenedor',
  typesTab: 'Tipos',
  sizesTab: 'Tamaños',
  technologiesTab: 'Tecnologías',
  technologiesHelp: 'SIL la exige en los tipos refrigerados.',
} as const;

/** «Refrigerado» con icono y texto, nunca solo el icono (WCAG 1.4.1). */
export const REEFER_TEXTS = {
  yes: 'Refrigerado',
  no: 'No',
} as const;

export const CONTAINER_TYPE_TEXTS = {
  newItem: 'Nuevo tipo',
  loading: 'los tipos de contenedor',
  count: (total: number) => (total === 1 ? '1 tipo de contenedor' : `${total} tipos de contenedor`),
  caption: (total: number) => `Tipos de contenedor, ${total}`,
  none: 'No hay tipos de contenedor activos.',
  noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
  noneAtAll: 'Aún no hay tipos de contenedor.',
  noneFound: 'Ningún tipo de contenedor coincide con la búsqueda.',
  nonePending: 'No hay tipos de contenedor pendientes de validar.',
  moreActions: (name: string) => `Más acciones del tipo de contenedor ${name}`,
  viewTitle: (name: string) => `Tipo de contenedor ${name}`,
} as const;

export const CONTAINER_SIZE_TEXTS = {
  newItem: 'Nuevo tamaño',
  loading: 'los tamaños de contenedor',
  count: (total: number) => (total === 1 ? '1 tamaño de contenedor' : `${total} tamaños de contenedor`),
  caption: (total: number) => `Tamaños de contenedor, ${total}`,
  none: 'No hay tamaños de contenedor activos.',
  noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
  noneAtAll: 'Aún no hay tamaños de contenedor.',
  noneFound: 'Ningún tamaño de contenedor coincide con la búsqueda.',
  nonePending: 'No hay tamaños de contenedor pendientes de validar.',
  moreActions: (name: string) => `Más acciones del tamaño de contenedor ${name}`,
  viewTitle: (name: string) => `Tamaño de contenedor ${name}`,
  feet: (feet: number) => `${feet} pies`,
  teu: (teu: number) => `${teu} TEU`,
} as const;

export const CONTAINER_TECHNOLOGY_TEXTS = {
  newItem: 'Nueva tecnología',
  loading: 'las tecnologías de contenedor',
  count: (total: number) => (total === 1 ? '1 tecnología de contenedor' : `${total} tecnologías de contenedor`),
  caption: (total: number) => `Tecnologías de contenedor, ${total}`,
  none: 'No hay tecnologías de contenedor activas.',
  noneHint: 'Enciende «Mostrar inactivos» para ver las desactivadas.',
  noneAtAll: 'Aún no hay tecnologías de contenedor.',
  noneFound: 'Ninguna tecnología de contenedor coincide con la búsqueda.',
  nonePending: 'No hay tecnologías de contenedor pendientes de validar.',
  moreActions: (name: string) => `Más acciones de la tecnología de contenedor ${name}`,
  viewTitle: (name: string) => `Tecnología de contenedor ${name}`,
} as const;

export const CONTAINER_COLUMNS = {
  reefer: 'Refrigerado',
  feet: 'Pies',
  teu: 'TEU',
} as const;

export const CONTAINER_TYPE_DIALOG_TEXTS = {
  createTitle: 'Nuevo tipo de contenedor',
  editTitle: (name: string) => `Editar el tipo de contenedor ${name}`,
  reefer: 'Refrigerado',
  reeferHelp: 'En los sistemas que lo usan, un contenedor refrigerado exige tecnología y sigue el cut-off refrigerado.',
  reeferWillLock: '«Refrigerado» quedará fijo desde la primera activación.',
  /** D-1062: con «Activo» encendido, antes de guardar. */
  reeferWillFixOnActivate: (isReefer: boolean) => `Al activarlo, «Refrigerado» queda fijo en «${isReefer ? 'Sí' : 'No'}».`,
  reeferFixed: (reefer: boolean) => `Refrigerado: ${reefer ? 'Sí' : 'No'}.`,
  reeferLocked:
    'Fijo desde la primera activación: cambiarlo alteraría lo que los sistemas ya exigieron a las solicitudes registradas. Para otra clasificación, da de alta otro tipo y desactiva este.',
  created: (code: string) => `Tipo de contenedor ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
  conflict: 'Este tipo de contenedor cambió mientras lo editabas. Tus cambios siguen aquí.',
} as const;

export const CONTAINER_SIZE_DIALOG_TEXTS = {
  createTitle: 'Nuevo tamaño de contenedor',
  editTitle: (name: string) => `Editar el tamaño de contenedor ${name}`,
  feet: 'Pies',
  feetHelp: 'Número entero entre 10 y 60. Quedarán fijos desde la primera activación.',
  feetFixed: (feet: number) => `Pies: ${feet}.`,
  feetLocked: 'Fijos desde la primera activación.',
  /** D-1062: con «Activo» encendido, antes de guardar. */
  feetWillFixOnActivate: 'Al activarlo, los pies quedan fijos.',
  teu: 'TEU',
  teuValue: (teu: number) => `${teu} TEU`,
  teuPending: 'Se calcula al escribir los pies.',
  teuHelp: 'Lo calcula MDM: 1 hasta 20 pies, 2 por encima.',
  sameFeet: (code: string, feet: number) => `Ya existe ${code} con ${feet} pies.`,
  created: (code: string) => `Tamaño de contenedor ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
  conflict: 'Este tamaño de contenedor cambió mientras lo editabas. Tus cambios siguen aquí.',
} as const;

export const CONTAINER_TECHNOLOGY_DIALOG_TEXTS = {
  createTitle: 'Nueva tecnología de contenedor',
  editTitle: (name: string) => `Editar la tecnología de contenedor ${name}`,
  created: (code: string) => `Tecnología de contenedor ${code} creada. Queda sin activar: los sistemas no la aceptan hasta activarla.`,
  conflict: 'Esta tecnología de contenedor cambió mientras la editabas. Tus cambios siguen aquí.',
} as const;

/** Líneas propias de cada pestaña en D-CEX-04 y D-CEX-07 (US-CEX-013, §6.3). */
export const CONTAINER_TOGGLE_TEXTS = {
  reeferLocks: 'Desde ahora «Refrigerado» no se podrá cambiar.',
  feetLock: 'Desde ahora los pies no se podrán cambiar.',
  deactivateLine: 'Las solicitudes de SIL que ya lo usan conservan el código.',
  lastReefer: 'No quedará ningún tipo refrigerado activo.',
  deactivateTechnologyLine: 'Los contenedores refrigerados nuevos ya no podrán usarla.',
} as const;
