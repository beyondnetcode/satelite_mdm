import type { ServiceCatalogErrorKey, ServiceCatalogField, ServiceCatalogIssue, ServiceCatalogKind } from '../../../domain/service-catalog-form.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de P-SRV-04 «Categorías de servicio» y P-SRV-05 «Unidades de medida» (UI-MDM-003 §6). Nació del de
 * «Paquetes» (P-CEX-04, retirada el 2026-11-04) y hoy es el patrón de los catálogos de servicio. Propuesta sin
 * validar con usuarios (SU-UI-SRV-04). Los dos sustantivos son femeninos: «la categoría», «la unidad de medida».
 */

export interface ServiceCatalogTexts {
  readonly title: string;
  readonly showInactiveHelp: string;
  readonly newItem: string;
  /**
   * Motivo de «Nuevo…» bloqueado para quien no administra el catálogo (SC-07 a SC-10 y SC-12 a SC-15 exigen
   * `service.catalog_admin`, API-MDM-004 0.13.0, D-996).
   */
  readonly onlyCatalogAdmin: string;
  /** Motivo para una empresa cliente: el catálogo es de la plataforma y solo lo cambia el tenant interno (D-069). */
  readonly onlyPlatform: string;
  /** Sujeto de la barra de carga y del error de carga: «las categorías». */
  readonly loading: string;
  readonly count: (total: number) => string;
  readonly caption: (total: number) => string;
  readonly none: string;
  readonly noneAtAll: string;
  readonly moreActions: (name: string) => string;
  /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
  readonly viewTitle: (name: string) => string;
  /** Campo del servicio en el que se ofrece: «Categoría». */
  readonly serviceField: string;
  readonly createTitle: string;
  readonly editTitle: (name: string) => string;
  readonly help: string;
  readonly nameHelp: string;
  /** Ayuda del código en el alta: la regla común (`SERVICE_CATALOG_COMMON_TEXTS.codeHelp`) con un ejemplo de este catálogo. */
  readonly codeHelp: string;
  readonly created: (code: string) => string;
  readonly activated: (code: string) => string;
  readonly deactivated: (name: string) => string;
  readonly conflict: string;
  readonly toggleConflict: string;
  readonly takenText: string;
  readonly notFoundSubject: 'la categoría' | 'la unidad de medida';
}

/** Regla del código de categorías y unidades (la misma en las dos), con el ejemplo propio de cada catálogo. */
function codeHelp(example: string): string {
  return `Mayúsculas, números y guiones bajos, de 2 a 50, empezando por letra; por ejemplo ${example}. No se puede cambiar después.`;
}

function codeHelpEn(example: string): string {
  return `Uppercase letters, numbers and underscores, 2 to 50, starting with a letter; for example ${example}. It cannot be changed later.`;
}

const CATEGORY = localized<ServiceCatalogTexts>({
  es: {
    title: 'Categorías de servicio',
    showInactiveHelp: 'Incluye las categorías desactivadas.',
    newItem: 'Nueva categoría',
    onlyCatalogAdmin: 'Solo quien administra los catálogos de servicio (analista, responsable de MDM o responsable de servicios) crea, edita, activa o desactiva categorías. Puedes consultarlas.',
    onlyPlatform: 'Las categorías de servicio son las mismas para todas las empresas de la suite y las cambia quien la opera.',
    loading: 'las categorías',
    count: (total) => (total === 1 ? '1 categoría' : `${total} categorías`),
    caption: (total) => `Categorías de servicio, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'No hay categorías activas.',
    noneAtAll: 'Aún no hay categorías.',
    moreActions: (name) => `Más acciones de la categoría ${name}`,
    viewTitle: (name) => `Categoría ${name}`,
    serviceField: 'Categoría',
    createTitle: 'Nueva categoría',
    editTitle: (name) => `Editar la categoría ${name}`,
    help: 'Agrupa servicios por lo que se presta, no por quién lo presta ni por cómo se factura.',
    nameHelp: 'El nombre que verán quienes dan de alta servicios.',
    codeHelp: codeHelp('CUSTOMS'),
    created: (code) => `Categoría ${code} creada. Queda inactiva: hasta activarla no se ofrece en los servicios.`,
    activated: (code) => `Categoría ${code} activada.`,
    deactivated: (name) => `Categoría ${name} desactivada.`,
    conflict: 'Esta categoría cambió mientras la editabas. Tus cambios siguen aquí.',
    toggleConflict: 'Esta categoría cambió mientras la veías.',
    takenText: 'Este código ya identifica a otra categoría. Un código no se reutiliza, aunque esté inactiva.',
    notFoundSubject: 'la categoría',
  },
  en: {
    title: 'Service categories',
    showInactiveHelp: 'Includes deactivated categories.',
    newItem: 'New category',
    onlyCatalogAdmin: 'Only those who manage the service catalogs (analyst, MDM owner or services owner) create, edit, activate or deactivate categories. You can view them.',
    onlyPlatform: 'Service categories are the same for every company in the suite and are changed by whoever operates it.',
    loading: 'the categories',
    count: (total) => (total === 1 ? '1 category' : `${total} categories`),
    caption: (total) => `Service categories, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active categories.',
    noneAtAll: 'There are no categories yet.',
    moreActions: (name) => `More actions for category ${name}`,
    viewTitle: (name) => `Category ${name}`,
    serviceField: 'Category',
    createTitle: 'New category',
    editTitle: (name) => `Edit category ${name}`,
    help: 'Groups services by what is provided, not by who provides it or how it is invoiced.',
    nameHelp: 'The name people see when they register services.',
    codeHelp: codeHelpEn('CUSTOMS'),
    created: (code) => `Category ${code} created. It stays inactive: it is not offered in services until it is activated.`,
    activated: (code) => `Category ${code} activated.`,
    deactivated: (name) => `Category ${name} deactivated.`,
    conflict: 'This category changed while you were editing it. Your changes are still here.',
    toggleConflict: 'This category changed while you were viewing it.',
    takenText: 'This code already identifies another category. A code is not reused, even if it is inactive.',
    notFoundSubject: 'la categoría',
  },
});

const UNIT = localized<ServiceCatalogTexts>({
  es: {
    title: 'Unidades de medida',
    showInactiveHelp: 'Incluye las unidades desactivadas.',
    newItem: 'Nueva unidad',
    onlyCatalogAdmin: 'Solo quien administra los catálogos de servicio (analista, responsable de MDM o responsable de servicios) crea, edita, activa o desactiva unidades de medida. Puedes consultarlas.',
    onlyPlatform: 'Las unidades de medida son las mismas para todas las empresas de la suite y las cambia quien la opera.',
    loading: 'las unidades de medida',
    count: (total) => (total === 1 ? '1 unidad' : `${total} unidades`),
    caption: (total) => `Unidades de medida, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'No hay unidades activas.',
    noneAtAll: 'Aún no hay unidades de medida.',
    moreActions: (name) => `Más acciones de la unidad ${name}`,
    viewTitle: (name) => `Unidad de medida ${name}`,
    serviceField: 'Unidad de medida',
    createTitle: 'Nueva unidad de medida',
    editTitle: (name) => `Editar la unidad ${name}`,
    help: 'Cómo se cuenta el servicio al liquidarlo. Tras activar un servicio, su unidad ya no cambia.',
    nameHelp: 'El nombre que verán quienes dan de alta servicios.',
    // CONTAINER es la unidad que siembra mdm-api (migración `ServiceContext`) y también está en el simulador.
    codeHelp: codeHelp('CONTAINER'),
    created: (code) => `Unidad ${code} creada. Queda inactiva: hasta activarla no se ofrece en los servicios.`,
    activated: (code) => `Unidad ${code} activada.`,
    deactivated: (name) => `Unidad ${name} desactivada.`,
    conflict: 'Esta unidad cambió mientras la editabas. Tus cambios siguen aquí.',
    toggleConflict: 'Esta unidad cambió mientras la veías.',
    takenText: 'Este código ya identifica a otra unidad de medida. Un código no se reutiliza, aunque esté inactiva.',
    notFoundSubject: 'la unidad de medida',
  },
  en: {
    title: 'Units of measure',
    showInactiveHelp: 'Includes deactivated units.',
    newItem: 'New unit',
    onlyCatalogAdmin: 'Only those who manage the service catalogs (analyst, MDM owner or services owner) create, edit, activate or deactivate units of measure. You can view them.',
    onlyPlatform: 'Units of measure are the same for every company in the suite and are changed by whoever operates it.',
    loading: 'the units of measure',
    count: (total) => (total === 1 ? '1 unit' : `${total} units`),
    caption: (total) => `Units of measure, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active units.',
    noneAtAll: 'There are no units of measure yet.',
    moreActions: (name) => `More actions for unit ${name}`,
    viewTitle: (name) => `Unit of measure ${name}`,
    serviceField: 'Unit of measure',
    createTitle: 'New unit of measure',
    editTitle: (name) => `Edit unit ${name}`,
    help: 'How the service is counted when it is settled. Once a service is activated, its unit no longer changes.',
    nameHelp: 'The name people see when they register services.',
    codeHelp: codeHelpEn('CONTAINER'),
    created: (code) => `Unit ${code} created. It stays inactive: it is not offered in services until it is activated.`,
    activated: (code) => `Unit ${code} activated.`,
    deactivated: (name) => `Unit ${name} deactivated.`,
    conflict: 'This unit changed while you were editing it. Your changes are still here.',
    toggleConflict: 'This unit changed while you were viewing it.',
    takenText: 'This code already identifies another unit of measure. A code is not reused, even if it is inactive.',
    notFoundSubject: 'la unidad de medida',
  },
});

export const SERVICE_CATALOG_TEXTS: Readonly<Record<ServiceCatalogKind, ServiceCatalogTexts>> = { categories: CATEGORY, units: UNIT };

/** Textos comunes a las dos pantallas. */
export const SERVICE_CATALOG_COMMON_TEXTS = localized({
  es: {
    showInactive: 'Mostrar inactivos',
    noneHint: 'Enciende «Mostrar inactivos» para ver las desactivadas.',
    rowActions: 'Acciones',
    edit: 'Editar',
    activate: 'Activar',
    deactivate: 'Desactivar',
    create: 'Crear',
    save: 'Guardar',
    code: 'Código',
    codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
    codeFixed: (code: string) => `Código: ${code}. No se puede cambiar.`,
    name: 'Nombre',
    unEce20Code: 'Código UN/ECE Rec. 20 (opcional)',
    unEce20CodeHelp: '2 o 3 letras o números, por ejemplo DAY o TNE.',
    taxCodesTitle: 'Códigos tributarios por país (opcional)',
    taxCodesHelp: 'El código con el que la unidad va en los comprobantes de cada país, uno por país. En Perú es el del catálogo 03 de SUNAT.',
    taxCodesNone: 'Sin código en ningún país.',
    taxCountry: (index: number) => `País ${index + 1}`,
    taxCountryHelp: 'El país cuyo catálogo define el código.',
    taxCode: (index: number) => `Código tributario ${index + 1}`,
    taxCodeHelp: 'Hasta 10 letras o números.',
    addTaxCode: 'Añadir país',
    dimension: 'Magnitud (opcional)',
    dimensionHelp: 'Qué mide. Solo se convierte entre unidades de la misma magnitud.',
    dimensionNone: 'Sin magnitud',
    dimensions: { mass: 'Masa', volume: 'Volumen', length: 'Longitud', time: 'Tiempo', count: 'Conteo (no se convierte)' },
    system: 'Sistema de medida (opcional)',
    systemHelp: 'Déjalo sin sistema si vale igual en todos, como una hora.',
    systemNone: 'Sin sistema',
    factor: (symbol: string) => `Equivale a, en ${symbol} (opcional)`,
    factorHelp: (symbol: string) => `Cuántos ${symbol} vale una unidad, con punto para los decimales. Déjalo vacío si no se convierte.`,
    factorPreview: (equivalence: string) => `Se mostrará como ${equivalence}.`,
    removeTaxCode: (index: number) => `Quitar el código tributario ${index + 1}`,
    noCode: 'Sin código',
    saved: 'Cambios guardados.',
    activateNow: 'Activar ahora',
    activateTitle: (code: string) => `¿Activar ${code}?`,
    activateBody: (field: string) => `Empezará a ofrecerse en el campo «${field}» al dar de alta o editar servicios.`,
    activateConfirm: 'Activar',
    deactivateTitle: (name: string) => `¿Desactivar ${name}?`,
    deactivateBody: (field: string) =>
      `Dejará de ofrecerse en el campo «${field}» al dar de alta o editar servicios. Los servicios que ya la tienen la conservan. Puedes activarla de nuevo cuando quieras.`,
    deactivateConfirm: 'Desactivar',
  },
  en: {
    showInactive: 'Show inactive',
    noneHint: 'Turn on «Show inactive» to see the deactivated ones.',
    rowActions: 'Actions',
    edit: 'Edit',
    activate: 'Activate',
    deactivate: 'Deactivate',
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    codeFixed: (code: string) => `Code: ${code}. It cannot be changed.`,
    name: 'Name',
    unEce20Code: 'UN/ECE Rec. 20 code (optional)',
    unEce20CodeHelp: '2 or 3 letters or numbers, for example DAY or TNE.',
    taxCodesTitle: 'Tax codes by country (optional)',
    taxCodesHelp: 'The code the unit carries on the invoices of each country, one per country. In Peru it is the one in SUNAT catalog 03.',
    taxCodesNone: 'No code in any country.',
    taxCountry: (index: number) => `Country ${index + 1}`,
    taxCountryHelp: 'The country whose catalog defines the code.',
    taxCode: (index: number) => `Tax code ${index + 1}`,
    taxCodeHelp: 'Up to 10 letters or numbers.',
    addTaxCode: 'Add country',
    dimension: 'Quantity (optional)',
    dimensionHelp: 'What it measures. Only units of the same quantity can be converted.',
    dimensionNone: 'No quantity',
    dimensions: { mass: 'Mass', volume: 'Volume', length: 'Length', time: 'Time', count: 'Count (not converted)' },
    system: 'Measurement system (optional)',
    systemHelp: 'Leave it without a system if it is the same in all of them, such as an hour.',
    systemNone: 'No system',
    factor: (symbol: string) => `Equals, in ${symbol} (optional)`,
    factorHelp: (symbol: string) => `How many ${symbol} one unit is worth, with a point for decimals. Leave it empty if it is not converted.`,
    factorPreview: (equivalence: string) => `It will be shown as ${equivalence}.`,
    removeTaxCode: (index: number) => `Remove tax code ${index + 1}`,
    noCode: 'No code',
    saved: 'Changes saved.',
    activateNow: 'Activate now',
    activateTitle: (code: string) => `Activate ${code}?`,
    activateBody: (field: string) => `It will start being offered in the «${field}» field when registering or editing services.`,
    activateConfirm: 'Activate',
    deactivateTitle: (name: string) => `Deactivate ${name}?`,
    deactivateBody: (field: string) =>
      `It will no longer be offered in the «${field}» field when registering or editing services. Services that already have it keep it. You can activate it again at any time.`,
    deactivateConfirm: 'Deactivate',
  },
});

export const SERVICE_CATALOG_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    equivalence: 'Equivale a',
    unEce20Code: 'UN/ECE',
    taxCodes: 'Tributario',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    equivalence: 'Equals',
    unEce20Code: 'UN/ECE',
    taxCodes: 'Tax',
    status: 'Status',
  },
});

/** Estado visible: con icono y texto, nunca solo el color. */
export const SERVICE_CATALOG_STATE_TEXTS = localized({
  es: {
    active: 'Activa',
    inactive: 'Inactiva',
    systems: { metric: 'Métrico', imperial: 'Imperial' },
    noEquivalence: 'No se convierte',
  },
  en: {
    active: 'Active',
    inactive: 'Inactive',
    systems: { metric: 'Metric', imperial: 'Imperial' },
    noEquivalence: 'Not converted',
  },
});

const FIELD_NAMES = localized<Readonly<Record<ServiceCatalogField | 'countryCode', string>>>({
  es: {
    code: 'el código',
    name: 'el nombre',
    unEce20Code: 'el código UN/ECE',
    dimension: 'la magnitud',
    measurementSystem: 'el sistema de medida',
    factor: 'la equivalencia',
    taxCodes: 'el código tributario',
    countryCode: 'el país',
  },
  en: {
    code: 'the code',
    name: 'the name',
    unEce20Code: 'the UN/ECE code',
    dimension: 'the quantity',
    measurementSystem: 'the measurement system',
    factor: 'the equivalence',
    taxCodes: 'the tax code',
    countryCode: 'the country',
  },
});

const ISSUES = localized({
  es: {
    required: (field: string) => `Indica ${field}.`,
    tooLong: (max: number) => `Usa como máximo ${max} caracteres.`,
    codeFormat: 'Empieza por una letra y usa letras sin tilde, números y guiones bajos, de 2 a 50 caracteres.',
    unitCodeFormat: 'Usa 2 o 3 letras sin tilde o números, sin espacios.',
    taxCodeFormat: 'Usa solo letras sin tilde y números, sin espacios.',
    factorFormat: 'Escribe un número mayor que cero, con punto para los decimales y sin separar los miles: hasta 13 enteros y 15 decimales.',
    countryRepeated: 'Ese país ya tiene su código. Cámbialo en su fila o elige otro país.',
  },
  en: {
    required: (field: string) => `Enter ${field}.`,
    tooLong: (max: number) => `Use at most ${max} characters.`,
    codeFormat: 'Start with a letter and use unaccented letters, numbers and underscores, 2 to 50 characters.',
    unitCodeFormat: 'Use 2 or 3 unaccented letters or numbers, with no spaces.',
    taxCodeFormat: 'Use only unaccented letters and numbers, with no spaces.',
    factorFormat: 'Enter a number greater than zero, with a point for decimals and no thousands separator: up to 13 whole digits and 15 decimals.',
    countryRepeated: 'That country already has its code. Change it in its row or choose another country.',
  },
});

/** Cómo se nombra el sitio de un problema: una celda de los códigos tributarios es su país o su código. */
function fieldNameOf(key: ServiceCatalogErrorKey): ServiceCatalogField | 'countryCode' {
  if (key.endsWith('].countryCode')) return 'countryCode';
  return key.startsWith('taxCodes') ? 'taxCodes' : (key as ServiceCatalogField);
}

/** Mensaje de un problema de campo: dice qué pasó y cómo corregirlo. */
export function serviceCatalogIssueText(kind: ServiceCatalogKind, key: ServiceCatalogErrorKey, issue: ServiceCatalogIssue): string {
  switch (issue.kind) {
    case 'required':
      return ISSUES.required(FIELD_NAMES[fieldNameOf(key)]);
    case 'too_long':
      return ISSUES.tooLong(issue.max);
    case 'code_format':
      return ISSUES.codeFormat;
    case 'taken':
      return SERVICE_CATALOG_TEXTS[kind].takenText;
    case 'unit_code_format':
      return ISSUES.unitCodeFormat;
    case 'tax_code_format':
      return ISSUES.taxCodeFormat;
    case 'factor_format':
      return ISSUES.factorFormat;
    case 'country_repeated':
      return ISSUES.countryRepeated;
  }
}
