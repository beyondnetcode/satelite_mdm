import { formatCivilDate, intlLocale, localized } from '@suite/ui';
import type { DetractionRate } from '@mdm/contracts';
import type { RateField, TaxCatalogField, TaxCatalogIssue, TaxCatalogKind } from '../../../domain/tax-catalog-form.ts';

/**
 * Microcopy de «Afectaciones tributarias» y «Detracciones» (UI-MDM-003 §7, API-MDM-004 0.10.0 §3.10). Propuesta sin validar con
 * usuarios (SU-UI-SRV-04): sigue la de «Categorías de servicio». Los catálogos son dato de la autoridad tributaria de cada país; la pantalla no los inventa.
 */
interface KindTexts {
  readonly title: string;
  readonly singular: string;
  /** «el tipo de afectación», «el código de detracción». */
  readonly subject: 'el tipo de afectación' | 'el código de detracción';
  readonly newItem: string;
  readonly count: (total: number) => string;
  readonly none: string;
  readonly noneAtAll: string;
  readonly loading: string;
  readonly codeExample: string;
  readonly officialHelp: string;
  readonly created: (code: string) => string;
  readonly activated: (code: string) => string;
  readonly deactivated: (name: string) => string;
  readonly reactivated: (code: string) => string;
  readonly activateBody: string;
  readonly deactivateBody: string;
}

export const TAX_CATALOG_KIND_TEXTS = localized<Readonly<Record<TaxCatalogKind, KindTexts>>>({
  es: {
    affectation: {
      title: 'Afectaciones tributarias',
      singular: 'tipo de afectación',
      subject: 'el tipo de afectación',
      newItem: 'Nuevo tipo de afectación',
      count: (total) => (total === 1 ? '1 tipo de afectación' : `${total} tipos de afectación`),
      none: 'No hay tipos de afectación activos en este país.',
      noneAtAll: 'Este país aún no tiene tipos de afectación.',
      loading: 'los tipos de afectación',
      codeExample: 'PE-10',
      officialHelp: 'El código del catálogo oficial del país; en Perú, el 07 de SUNAT, por ejemplo 10. No se puede cambiar después.',
      created: (code) => `Tipo de afectación ${code} creado. Queda sin activar: hasta activarlo no se ofrece en los servicios.`,
      activated: (code) => `Tipo de afectación ${code} activado.`,
      deactivated: (name) => `Tipo de afectación ${name} desactivado.`,
      reactivated: (code) => `${code} vuelve a ofrecerse en tributaciones nuevas.`,
      activateBody: 'Empezará a ofrecerse en la tributación de los servicios de este país.',
      deactivateBody: 'Los servicios que ya lo usan lo conservan. Dejará de ofrecerse en tributaciones nuevas, y un servicio que lo use y espere aprobación no se podrá activar. Puedes reactivarlo cuando quieras.',
    },
    detraction: {
      title: 'Detracciones',
      singular: 'código de detracción',
      subject: 'el código de detracción',
      newItem: 'Nuevo código de detracción',
      count: (total) => (total === 1 ? '1 código de detracción' : `${total} códigos de detracción`),
      none: 'No hay códigos de detracción activos en este país.',
      noneAtAll: 'Este país aún no tiene códigos de detracción.',
      loading: 'los códigos de detracción',
      codeExample: 'PE-037',
      officialHelp: 'El código del catálogo oficial del país; en Perú, el 54 de SUNAT, por ejemplo 037. No se puede cambiar después.',
      created: (code) => `Código de detracción ${code} creado. Queda sin activar: hasta activarlo no se ofrece en los servicios.`,
      activated: (code) => `Código de detracción ${code} activado.`,
      deactivated: (name) => `Código de detracción ${name} desactivado.`,
      reactivated: (code) => `${code} vuelve a ofrecerse en tributaciones nuevas.`,
      activateBody: 'Empezará a ofrecerse en la tributación de los servicios de este país.',
      deactivateBody: 'Los servicios que ya lo usan lo conservan. Dejará de ofrecerse en tributaciones nuevas, y un servicio que lo use y espere aprobación no se podrá activar. Puedes reactivarlo cuando quieras.',
    },
  },
  en: {
    affectation: {
      title: 'Tax affectations',
      singular: 'affectation type',
      subject: 'el tipo de afectación',
      newItem: 'New affectation type',
      count: (total) => (total === 1 ? '1 affectation type' : `${total} affectation types`),
      none: 'There are no active affectation types in this country.',
      noneAtAll: 'This country has no affectation types yet.',
      loading: 'the affectation types',
      codeExample: 'PE-10',
      officialHelp: 'The code from the country’s official catalog; in Peru, SUNAT catalog 07, for example 10. It cannot be changed later.',
      created: (code) => `Affectation type ${code} created. It stays inactive: it is not offered in services until it is activated.`,
      activated: (code) => `Affectation type ${code} activated.`,
      deactivated: (name) => `Affectation type ${name} deactivated.`,
      reactivated: (code) => `${code} is offered again in new tax setups.`,
      activateBody: 'It will start being offered in the tax setup of this country’s services.',
      deactivateBody: 'Services that already use it keep it. It will no longer be offered in new tax setups, and a service that uses it and is awaiting approval cannot be activated. You can reactivate it at any time.',
    },
    detraction: {
      title: 'Detractions',
      singular: 'detraction code',
      subject: 'el código de detracción',
      newItem: 'New detraction code',
      count: (total) => (total === 1 ? '1 detraction code' : `${total} detraction codes`),
      none: 'There are no active detraction codes in this country.',
      noneAtAll: 'This country has no detraction codes yet.',
      loading: 'the detraction codes',
      codeExample: 'PE-037',
      officialHelp: 'The code from the country’s official catalog; in Peru, SUNAT catalog 54, for example 037. It cannot be changed later.',
      created: (code) => `Detraction code ${code} created. It stays inactive: it is not offered in services until it is activated.`,
      activated: (code) => `Detraction code ${code} activated.`,
      deactivated: (name) => `Detraction code ${name} deactivated.`,
      reactivated: (code) => `${code} is offered again in new tax setups.`,
      activateBody: 'It will start being offered in the tax setup of this country’s services.',
      deactivateBody: 'Services that already use it keep it. It will no longer be offered in new tax setups, and a service that uses it and is awaiting approval cannot be activated. You can reactivate it at any time.',
    },
  },
});

export const TAX_CATALOG_TEXTS = localized({
  es: {
    country: 'País',
    countriesSubject: 'países',
    countryAny: 'Elige un país',
    showInactive: 'Incluir inactivos',
    showInactiveHelp: 'Suma los desactivados a la lista.',
    emptyTitle: 'Elige el país en su chip',
    emptyBody: 'La lista se carga al aplicar el filtro.',
    noneHint: 'Enciende «Incluir inactivos» para ver los desactivados.',
    caption: (title: string, total: number) => `${title}, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    moreActions: (name: string) => `Más acciones de ${name}`,
    rowActions: 'Acciones',
    edit: 'Editar',
    activate: 'Activar',
    deactivate: 'Desactivar',
    reactivate: 'Reactivar',
    verify: 'Marcar como contrastado',
    onlyPlatform: 'Los códigos tributarios son los mismos para todas las empresas de la suite y los cambia quien la opera.',
    noPermission: 'Mantener los catálogos tributarios requiere el permiso de aprobar servicios. Pide acceso al responsable de MDM.',
    rateToday: (rate: number | null) => (rate === null ? 'Sin tasa vigente' : `${rate.toLocaleString(intlLocale())} %`),
    rates: (count: number) => (count === 1 ? '1 tramo' : `${count} tramos`),
  },
  en: {
    country: 'Country',
    countriesSubject: 'countries',
    countryAny: 'Choose a country',
    showInactive: 'Include inactive',
    showInactiveHelp: 'Adds the deactivated ones to the list.',
    emptyTitle: 'Choose the country in its chip',
    emptyBody: 'The list loads when you apply the filter.',
    noneHint: 'Turn on «Include inactive» to see the deactivated ones.',
    caption: (title: string, total: number) => `${title}, ${total} ${total === 1 ? 'result' : 'results'}`,
    moreActions: (name: string) => `More actions for ${name}`,
    rowActions: 'Actions',
    edit: 'Edit',
    activate: 'Activate',
    deactivate: 'Deactivate',
    reactivate: 'Reactivate',
    verify: 'Mark as verified',
    onlyPlatform: 'Tax codes are the same for every company in the suite, and whoever operates it changes them.',
    noPermission: 'Maintaining tax catalogs requires the permission to approve services. Ask the MDM owner for access.',
    rateToday: (rate: number | null) => (rate === null ? 'No rate in force' : `${rate.toLocaleString(intlLocale())} %`),
    rates: (count: number) => (count === 1 ? '1 bracket' : `${count} brackets`),
  },
});

export const TAX_CATALOG_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    official: 'Código oficial',
    rate: 'Tasa hoy',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    official: 'Official code',
    rate: 'Rate today',
    status: 'Status',
  },
});

/** Estado visible: con icono y texto, nunca solo el color. */
export const TAX_CATALOG_STATE_TEXTS = localized({
  es: {
    active: 'Activo',
    unverified: 'Sin verificar',
    verified: 'Contrastado el',
    unactivated: 'Sin activar',
    inactive: 'Inactivo',
  },
  en: {
    active: 'Active',
    unverified: 'Unverified',
    verified: 'Verified on',
    unactivated: 'Not activated',
    inactive: 'Inactive',
  },
});

export const TAX_CATALOG_DIALOG_TEXTS = localized({
  es: {
    createTitle: (kind: KindTexts) => kind.newItem,
    editTitle: (name: string) => `Editar ${name}`,
    create: 'Crear',
    save: 'Guardar',
    code: 'Código',
    codeHelp: (example: string) => `El país, un guion y el código, por ejemplo ${example}. No se puede cambiar después.`,
    codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
    fixed: (code: string, official: string, country: string) => `Código ${code} · código oficial ${official} · país ${country}. No se pueden cambiar.`,
    officialCode: 'Código oficial',
    name: 'Nombre',
    nameHelp: 'La descripción de la fuente oficial.',
    ratesTitle: 'Tasa por tramos',
    ratesHelp: 'Cada tramo es la tasa que rige desde una fecha (la de la resolución de SUNAT). Para una tasa nueva, pon «Hasta» al tramo vigente el día anterior y añade otro. La tasa vale para todos los servicios que usan el código. También puedes corregir un tramo pasado: queda guardado quién lo cambió y qué valor tenía.',
    ratesNone: 'Sin tramos: el código no tiene tasa vigente.',
    addRate: 'Añadir tramo',
    removeRate: (index: number) => `Quitar el tramo ${index + 1}`,
    rate: (index: number) => `Tasa del tramo ${index + 1} (%)`,
    rateFrom: (index: number) => `Desde (tramo ${index + 1})`,
    rateTo: (index: number) => `Hasta (tramo ${index + 1}, opcional)`,
    rateHelp: 'De 0 a 100, con dos decimales como mucho.',
    rateToHelp: 'Vacía: sin fecha de fin.',
    saved: 'Cambios guardados.',
    conflict: 'Este registro cambió mientras lo editabas. Tus cambios siguen aquí.',
    activateTitle: (code: string) => `¿Activar ${code}?`,
    activateConfirm: 'Activar',
    deactivateTitle: (name: string) => `¿Desactivar ${name}?`,
    deactivateConfirm: 'Desactivar',
    reactivateTitle: (name: string) => `¿Reactivar ${name}?`,
    reactivateBody: 'Vuelve a ofrecerse en tributaciones nuevas.',
    reactivateConfirm: 'Reactivar',
    toggleConflict: 'Este registro cambió mientras lo veías.',
    verifyTitle: (code: string) => `¿Marcar ${code} como contrastado?`,
    verifyBody: 'Confírmalo solo si comprobaste estos valores con la fuente oficial. Quedará guardado quién lo hizo y cuándo. Si después cambia el nombre o un tramo, la marca se quita.',
    verifyConfirm: 'Marcar como contrastado',
    verifyOfficial: (official: string) => `Código oficial ${official}`,
    verifyDone: (code: string) => `${code} queda marcado como contrastado.`,
    verifyReloaded: 'Estos son los valores guardados ahora. Revísalos antes de confirmar.',
    verifiedWarning: 'Este código está contrastado con la fuente oficial. Si cambias el nombre o un tramo, la marca se quita.',
  },
  en: {
    createTitle: (kind: KindTexts) => kind.newItem,
    editTitle: (name: string) => `Edit ${name}`,
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codeHelp: (example: string) => `The country, a hyphen and the code, for example ${example}. It cannot be changed later.`,
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    fixed: (code: string, official: string, country: string) => `Code ${code} · official code ${official} · country ${country}. They cannot be changed.`,
    officialCode: 'Official code',
    name: 'Name',
    nameHelp: 'The description from the official source.',
    ratesTitle: 'Rate by brackets',
    ratesHelp: 'Each bracket is the rate in force from a date (that of the SUNAT resolution). For a new rate, set «To» on the current bracket to the previous day and add another. The rate applies to every service that uses the code. You can also correct a past bracket: who changed it and its previous value are kept.',
    ratesNone: 'No brackets: the code has no rate in force.',
    addRate: 'Add bracket',
    removeRate: (index: number) => `Remove bracket ${index + 1}`,
    rate: (index: number) => `Bracket ${index + 1} rate (%)`,
    rateFrom: (index: number) => `From (bracket ${index + 1})`,
    rateTo: (index: number) => `To (bracket ${index + 1}, optional)`,
    rateHelp: 'From 0 to 100, with at most two decimals.',
    rateToHelp: 'Empty: no end date.',
    saved: 'Changes saved.',
    conflict: 'This record changed while you were editing it. Your changes are still here.',
    activateTitle: (code: string) => `Activate ${code}?`,
    activateConfirm: 'Activate',
    deactivateTitle: (name: string) => `Deactivate ${name}?`,
    deactivateConfirm: 'Deactivate',
    reactivateTitle: (name: string) => `Reactivate ${name}?`,
    reactivateBody: 'It is offered again in new tax setups.',
    reactivateConfirm: 'Reactivate',
    toggleConflict: 'This record changed while you were viewing it.',
    verifyTitle: (code: string) => `Mark ${code} as verified?`,
    verifyBody: 'Confirm only if you checked these values against the official source. Who did it and when will be kept. If the name or a bracket changes later, the mark is removed.',
    verifyConfirm: 'Mark as verified',
    verifyOfficial: (official: string) => `Official code ${official}`,
    verifyDone: (code: string) => `${code} is now marked as verified.`,
    verifyReloaded: 'These are the values saved now. Review them before confirming.',
    verifiedWarning: 'This code has been verified against the official source. If you change the name or a bracket, the mark is removed.',
  },
});

const FIELD_NAMES = localized<Readonly<Record<TaxCatalogField | RateField, string>>>({
  es: {
    code: 'el código',
    countryCode: 'el país',
    officialCode: 'el código oficial',
    name: 'el nombre',
    rates: 'los tramos',
    ratePercent: 'la tasa',
    validFrom: 'la fecha de inicio',
    validTo: 'la fecha de fin',
  },
  en: {
    code: 'the code',
    countryCode: 'the country',
    officialCode: 'the official code',
    name: 'the name',
    rates: 'the brackets',
    ratePercent: 'the rate',
    validFrom: 'the start date',
    validTo: 'the end date',
  },
});

/** Mensajes que no dependen del campo ni del catálogo. */
const FIXED_ISSUES = localized({
  es: {
    official_format: 'Usa solo letras sin tilde y números, hasta 10 caracteres.',
    rate_format: 'Escribe una tasa de 0 a 100, con dos decimales como mucho (por ejemplo, 12 o 4,5).',
    date_invalid: 'Escribe una fecha válida (dd/mm/aaaa).',
    before: '«Hasta» no puede ser anterior a «Desde».',
    overlap: 'Dos tramos se solapan: en un mismo día solo puede regir una tasa. Pon «Hasta» al tramo anterior el día antes del siguiente.',
  },
  en: {
    official_format: 'Use only unaccented letters and numbers, up to 10 characters.',
    rate_format: 'Enter a rate from 0 to 100, with at most two decimals (for example, 12 or 4.5).',
    date_invalid: 'Enter a valid date (dd/mm/yyyy).',
    before: '«To» cannot be earlier than «From».',
    overlap: 'Two brackets overlap: only one rate can be in force on a given day. Set «To» on the earlier bracket to the day before the next one.',
  },
});

const VARIABLE_ISSUES = localized({
  es: {
    required: (field: string) => `Indica ${field}.`,
    tooLong: (max: number) => `Usa como máximo ${max} caracteres.`,
    codeFormat: (example: string) => `Empieza por el país y un guion, y sigue con letras sin tilde, números o guiones, por ejemplo ${example}.`,
    taken: (singular: string) => `Este código ya identifica a otro ${singular}. Un código no se reutiliza, aunque esté inactivo.`,
    tooMany: (max: number) => `Como máximo ${max} tramos.`,
    validFrom: (from: string) => `Desde el ${from}`,
  },
  en: {
    required: (field: string) => `Enter ${field}.`,
    tooLong: (max: number) => `Use at most ${max} characters.`,
    codeFormat: (example: string) => `Start with the country and a hyphen, followed by unaccented letters, numbers or hyphens, for example ${example}.`,
    taken: (singular: string) => `This code already identifies another ${singular}. A code is not reused, even if it is inactive.`,
    tooMany: (max: number) => `At most ${max} brackets.`,
    validFrom: (from: string) => `From ${from}`,
  },
});

/** Mensaje de un problema de campo: dice qué pasó y cómo corregirlo. */
export function taxCatalogIssueText(field: TaxCatalogField | RateField, issue: TaxCatalogIssue, kind: KindTexts): string {
  switch (issue.kind) {
    case 'required':
      return VARIABLE_ISSUES.required(FIELD_NAMES[field]);
    case 'too_long':
      return VARIABLE_ISSUES.tooLong(issue.max);
    case 'code_format':
      return VARIABLE_ISSUES.codeFormat(kind.codeExample);
    case 'taken':
      return VARIABLE_ISSUES.taken(kind.singular);
    case 'too_many':
      return VARIABLE_ISSUES.tooMany(issue.max);
    default:
      return FIXED_ISSUES[issue.kind];
  }
}

/** «Desde el 01/04/2018», «01/04/2018 – 31/12/2025». */
export function rateValidity(from: string, to: string | null): string {
  return to === null ? VARIABLE_ISSUES.validFrom(formatCivilDate(from)) : `${formatCivilDate(from)} – ${formatCivilDate(to)}`;
}

/** Todos los tramos en una línea: «12 % desde el 01/04/2018». */
export function rateSummary(rates: readonly DetractionRate[]): string {
  return rates.map((rate) => `${rate.ratePercent} % ${rateValidity(rate.validFrom, rate.validTo).toLowerCase()}`).join('; ');
}
