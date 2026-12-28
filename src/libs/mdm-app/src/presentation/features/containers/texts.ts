import { localized } from '@suite/ui';

/**
 * Microcopy de P-CEX-03 «Contenedores» con sus pestañas «Tipos», «Tamaños» y «Tecnologías» y de los diálogos D-CEX-03,
 * D-CEX-05 y D-CEX-06 (UX-MDM-005 US-CEX-006 a 013 y 027, §5.2 y §6). Propuesta sin validar con usuarios (SU-CEX-23).
 * Se dice «Refrigerado», no «reefer» (§6.1). Lo común de los catálogos pequeños está en `logistics-catalog`.
 */

export const CONTAINER_PAGE_TEXTS = localized({
  es: {
    title: 'Contenedores',
    tabs: 'Catálogos de contenedor',
    typesTab: 'Tipos',
    sizesTab: 'Tamaños',
    technologiesTab: 'Tecnologías',
    technologiesHelp: 'SIL la exige en los tipos refrigerados.',
  },
  en: {
    title: 'Containers',
    tabs: 'Container catalogs',
    typesTab: 'Types',
    sizesTab: 'Sizes',
    technologiesTab: 'Technologies',
    technologiesHelp: 'SIL requires it for reefer types.',
  },
});

/** «Refrigerado» con icono y texto, nunca solo el icono (WCAG 1.4.1). */
export const REEFER_TEXTS = localized({
  es: {
    yes: 'Refrigerado',
    no: 'No',
  },
  en: {
    yes: 'Reefer',
    no: 'No',
  },
});

export const CONTAINER_TYPE_TEXTS = localized({
  es: {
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
  },
  en: {
    newItem: 'New type',
    loading: 'the container types',
    count: (total: number) => (total === 1 ? '1 container type' : `${total} container types`),
    caption: (total: number) => `Container types, ${total}`,
    none: 'There are no active container types.',
    noneHint: 'Turn on «Show inactive» to see the deactivated ones.',
    noneAtAll: 'There are no container types yet.',
    noneFound: 'No container type matches the search.',
    nonePending: 'There are no container types pending validation.',
    moreActions: (name: string) => `More actions for container type ${name}`,
    viewTitle: (name: string) => `Container type ${name}`,
  },
});

export const CONTAINER_SIZE_TEXTS = localized({
  es: {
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
  },
  en: {
    newItem: 'New size',
    loading: 'the container sizes',
    count: (total: number) => (total === 1 ? '1 container size' : `${total} container sizes`),
    caption: (total: number) => `Container sizes, ${total}`,
    none: 'There are no active container sizes.',
    noneHint: 'Turn on «Show inactive» to see the deactivated ones.',
    noneAtAll: 'There are no container sizes yet.',
    noneFound: 'No container size matches the search.',
    nonePending: 'There are no container sizes pending validation.',
    moreActions: (name: string) => `More actions for container size ${name}`,
    viewTitle: (name: string) => `Container size ${name}`,
    feet: (feet: number) => `${feet} ft`,
    teu: (teu: number) => `${teu} TEU`,
  },
});

export const CONTAINER_TECHNOLOGY_TEXTS = localized({
  es: {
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
  },
  en: {
    newItem: 'New technology',
    loading: 'the container technologies',
    count: (total: number) => (total === 1 ? '1 container technology' : `${total} container technologies`),
    caption: (total: number) => `Container technologies, ${total}`,
    none: 'There are no active container technologies.',
    noneHint: 'Turn on «Show inactive» to see the deactivated ones.',
    noneAtAll: 'There are no container technologies yet.',
    noneFound: 'No container technology matches the search.',
    nonePending: 'There are no container technologies pending validation.',
    moreActions: (name: string) => `More actions for container technology ${name}`,
    viewTitle: (name: string) => `Container technology ${name}`,
  },
});

export const CONTAINER_COLUMNS = localized({
  es: {
    reefer: 'Refrigerado',
    feet: 'Pies',
    teu: 'TEU',
  },
  en: {
    reefer: 'Reefer',
    feet: 'Feet',
    teu: 'TEU',
  },
});

export const CONTAINER_TYPE_DIALOG_TEXTS = localized({
  es: {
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
  },
  en: {
    createTitle: 'New container type',
    editTitle: (name: string) => `Edit container type ${name}`,
    reefer: 'Reefer',
    reeferHelp: 'In the systems that use it, a reefer container requires a technology and follows the reefer cut-off.',
    reeferWillLock: '«Reefer» will be locked from the first activation.',
    /** D-1062: con «Activo» encendido, antes de guardar. */
    reeferWillFixOnActivate: (isReefer: boolean) => `When activated, «Reefer» is locked to «${isReefer ? 'Yes' : 'No'}».`,
    reeferFixed: (reefer: boolean) => `Reefer: ${reefer ? 'Yes' : 'No'}.`,
    reeferLocked:
      'Locked since the first activation: changing it would alter what systems already required of registered requests. For a different classification, create another type and deactivate this one.',
    created: (code: string) => `Container type ${code} created. It stays inactive: systems will not accept it until it is activated.`,
    conflict: 'This container type changed while you were editing it. Your changes are still here.',
  },
});

export const CONTAINER_SIZE_DIALOG_TEXTS = localized({
  es: {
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
  },
  en: {
    createTitle: 'New container size',
    editTitle: (name: string) => `Edit container size ${name}`,
    feet: 'Feet',
    feetHelp: 'Whole number between 10 and 60. Locked from the first activation.',
    feetFixed: (feet: number) => `Feet: ${feet}.`,
    feetLocked: 'Locked since the first activation.',
    /** D-1062: con «Activo» encendido, antes de guardar. */
    feetWillFixOnActivate: 'When activated, the feet are locked.',
    teu: 'TEU',
    teuValue: (teu: number) => `${teu} TEU`,
    teuPending: 'Calculated when you enter the feet.',
    teuHelp: 'Calculated by MDM: 1 up to 20 feet, 2 above.',
    sameFeet: (code: string, feet: number) => `${code} already exists with ${feet} feet.`,
    created: (code: string) => `Container size ${code} created. It stays inactive: systems will not accept it until it is activated.`,
    conflict: 'This container size changed while you were editing it. Your changes are still here.',
  },
});

export const CONTAINER_TECHNOLOGY_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nueva tecnología de contenedor',
    editTitle: (name: string) => `Editar la tecnología de contenedor ${name}`,
    created: (code: string) => `Tecnología de contenedor ${code} creada. Queda sin activar: los sistemas no la aceptan hasta activarla.`,
    conflict: 'Esta tecnología de contenedor cambió mientras la editabas. Tus cambios siguen aquí.',
  },
  en: {
    createTitle: 'New container technology',
    editTitle: (name: string) => `Edit container technology ${name}`,
    created: (code: string) => `Container technology ${code} created. It stays inactive: systems will not accept it until it is activated.`,
    conflict: 'This container technology changed while you were editing it. Your changes are still here.',
  },
});

/** Líneas propias de cada pestaña en D-CEX-04 y D-CEX-07 (US-CEX-013, §6.3). */
export const CONTAINER_TOGGLE_TEXTS = localized({
  es: {
    reeferLocks: 'Desde ahora «Refrigerado» no se podrá cambiar.',
    feetLock: 'Desde ahora los pies no se podrán cambiar.',
    deactivateLine: 'Las solicitudes de SIL que ya lo usan conservan el código.',
    lastReefer: 'No quedará ningún tipo refrigerado activo.',
    deactivateTechnologyLine: 'Los contenedores refrigerados nuevos ya no podrán usarla.',
  },
  en: {
    reeferLocks: 'From now on «Reefer» cannot be changed.',
    feetLock: 'From now on the feet cannot be changed.',
    deactivateLine: 'SIL requests that already use it keep the code.',
    lastReefer: 'No active reefer type will remain.',
    deactivateTechnologyLine: 'New reefer containers will no longer be able to use it.',
  },
});
