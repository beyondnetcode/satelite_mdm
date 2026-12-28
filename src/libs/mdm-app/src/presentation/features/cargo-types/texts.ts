import { localized } from '@suite/ui';
import type { ShipmentModality } from '@mdm/contracts';

/**
 * Microcopy de «Tipos de carga» con sus pestañas «Tipos de producto» y «Tipos de embarque» (API-MDM-005 0.7.0 §3.10 y
 * §3.11, UX-MDM-005 US-CEX-032 a 035; propuesta sin validar con usuarios). Los dos catálogos vienen de SIL (PR #266); lo
 * común de los catálogos pequeños está en `logistics-catalog`.
 */

export const CARGO_TYPES_PAGE_TEXTS = localized({
  es: {
    title: 'Tipos de carga',
    tabs: 'Catálogos de tipos de carga',
    productsTab: 'Tipos de producto',
    shipmentsTab: 'Tipos de embarque',
    productsHelp: 'Si la carga es peligrosa, refrigerada, a granel, perecible o sobredimensionada se indica en la carga, no en el tipo.',
  },
  en: {
    title: 'Cargo types',
    tabs: 'Cargo type catalogs',
    productsTab: 'Product types',
    shipmentsTab: 'Shipment types',
    productsHelp: 'Whether cargo is hazardous, refrigerated, bulk, perishable or oversized is recorded on the cargo, not on the type.',
  },
});

export const PRODUCT_TYPE_TEXTS = localized({
  es: {
    newItem: 'Nuevo tipo de producto',
    loading: 'los tipos de producto',
    count: (total: number) => (total === 1 ? '1 tipo de producto' : `${total} tipos de producto`),
    caption: (total: number) => `Tipos de producto, ${total}`,
    none: 'No hay tipos de producto activos.',
    noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
    noneAtAll: 'Aún no hay tipos de producto.',
    noneFound: 'Ningún tipo de producto coincide con la búsqueda.',
    nonePending: 'No hay tipos de producto pendientes de validar.',
    moreActions: (name: string) => `Más acciones del tipo de producto ${name}`,
    viewTitle: (name: string) => `Tipo de producto ${name}`,
  },
  en: {
    newItem: 'New product type',
    loading: 'product types',
    count: (total: number) => (total === 1 ? '1 product type' : `${total} product types`),
    caption: (total: number) => `Product types, ${total}`,
    none: 'There are no active product types.',
    noneHint: 'Turn on “Show inactive” to see deactivated ones.',
    noneAtAll: 'There are no product types yet.',
    noneFound: 'No product type matches the search.',
    nonePending: 'There are no product types pending validation.',
    moreActions: (name: string) => `More actions for product type ${name}`,
    viewTitle: (name: string) => `Product type ${name}`,
  },
});

export const SHIPMENT_TYPE_TEXTS = localized({
  es: {
    newItem: 'Nuevo tipo de embarque',
    loading: 'los tipos de embarque',
    count: (total: number) => (total === 1 ? '1 tipo de embarque' : `${total} tipos de embarque`),
    caption: (total: number) => `Tipos de embarque, ${total}`,
    none: 'No hay tipos de embarque activos.',
    noneHint: 'Enciende «Mostrar inactivos» para ver los desactivados.',
    noneAtAll: 'Aún no hay tipos de embarque.',
    noneFound: 'Ningún tipo de embarque coincide con la búsqueda.',
    nonePending: 'No hay tipos de embarque pendientes de validar.',
    moreActions: (name: string) => `Más acciones del tipo de embarque ${name}`,
    viewTitle: (name: string) => `Tipo de embarque ${name}`,
  },
  en: {
    newItem: 'New shipment type',
    loading: 'shipment types',
    count: (total: number) => (total === 1 ? '1 shipment type' : `${total} shipment types`),
    caption: (total: number) => `Shipment types, ${total}`,
    none: 'There are no active shipment types.',
    noneHint: 'Turn on “Show inactive” to see deactivated ones.',
    noneAtAll: 'There are no shipment types yet.',
    noneFound: 'No shipment type matches the search.',
    nonePending: 'There are no shipment types pending validation.',
    moreActions: (name: string) => `More actions for shipment type ${name}`,
    viewTitle: (name: string) => `Shipment type ${name}`,
  },
});

export const CARGO_COLUMNS = localized({
  es: {
    modality: 'Modalidad',
  },
  en: {
    modality: 'Modality',
  },
});

/** Nombre visible de cada modalidad (§3.11); el código viaja tal cual. */
export const MODALITY_LABEL = localized<Readonly<Record<ShipmentModality, string>>>({
  es: {
    FCL_FCL: 'FCL/FCL',
    LCL_LCL: 'LCL/LCL',
    FCL_LCL: 'FCL/LCL',
    LCL_FCL: 'LCL/FCL',
    BREAKBULK: 'Carga fraccionada',
    RORO: 'Ro-Ro',
    AIR_CONSOLIDATED: 'Consolidado aéreo',
    LAND_CONSOLIDATED: 'Consolidado terrestre',
  },
  en: {
    FCL_FCL: 'FCL/FCL',
    LCL_LCL: 'LCL/LCL',
    FCL_LCL: 'FCL/LCL',
    LCL_FCL: 'LCL/FCL',
    BREAKBULK: 'Breakbulk',
    RORO: 'Ro-Ro',
    AIR_CONSOLIDATED: 'Air consolidated',
    LAND_CONSOLIDATED: 'Land consolidated',
  },
});

export const PRODUCT_TYPE_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nuevo tipo de producto',
    editTitle: (name: string) => `Editar el tipo de producto ${name}`,
    created: (code: string) => `Tipo de producto ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
    conflict: 'Este tipo de producto cambió mientras lo editabas. Tus cambios siguen aquí.',
  },
  en: {
    createTitle: 'New product type',
    editTitle: (name: string) => `Edit product type ${name}`,
    created: (code: string) => `Product type ${code} created. It stays inactive: systems won’t accept it until it is activated.`,
    conflict: 'This product type changed while you were editing it. Your changes are still here.',
  },
});

export const SHIPMENT_TYPE_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nuevo tipo de embarque',
    editTitle: (name: string) => `Editar el tipo de embarque ${name}`,
    modality: 'Modalidad',
    modalityEmpty: 'Elige la modalidad',
    modalityHelp: 'El modo de transporte se deduce de ella: los consolidados aéreo y terrestre; el resto, marítimo.',
    created: (code: string) => `Tipo de embarque ${code} creado. Queda sin activar: los sistemas no lo aceptan hasta activarlo.`,
    conflict: 'Este tipo de embarque cambió mientras lo editabas. Tus cambios siguen aquí.',
  },
  en: {
    createTitle: 'New shipment type',
    editTitle: (name: string) => `Edit shipment type ${name}`,
    modality: 'Modality',
    modalityEmpty: 'Choose the modality',
    modalityHelp: 'The transport mode is derived from it: air and land consolidated; the rest, ocean.',
    created: (code: string) => `Shipment type ${code} created. It stays inactive: systems won’t accept it until it is activated.`,
    conflict: 'This shipment type changed while you were editing it. Your changes are still here.',
  },
});

export const CARGO_TOGGLE_TEXTS = localized({
  es: {
    deactivateLine: 'Las solicitudes de SIL que ya lo usan conservan el código.',
  },
  en: {
    deactivateLine: 'SIL requests that already use it keep the code.',
  },
});
