import { formatCivilDate } from '@suite/ui';
import type { RateField, TaxCatalogField, TaxCatalogIssue, TaxCatalogKind } from '../../../domain/tax-catalog-form.ts';

/**
 * Microcopy de «Afectaciones IGV» y «Detracciones» (UI-MDM-003 §7, API-MDM-004 0.10.0 §3.10). Propuesta sin validar con
 * usuarios (SU-UI-SRV-04): sigue la de «Categorías de servicio». Los catálogos son dato de SUNAT; la pantalla no los inventa.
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

export const TAX_CATALOG_KIND_TEXTS: Readonly<Record<TaxCatalogKind, KindTexts>> = {
  affectation: {
    title: 'Afectaciones IGV',
    singular: 'tipo de afectación',
    subject: 'el tipo de afectación',
    newItem: 'Nuevo tipo de afectación',
    count: (total) => (total === 1 ? '1 tipo de afectación' : `${total} tipos de afectación`),
    none: 'No hay tipos de afectación activos en este país.',
    noneAtAll: 'Este país aún no tiene tipos de afectación.',
    loading: 'los tipos de afectación',
    codeExample: 'PE-10',
    officialHelp: 'El código del catálogo 07 de SUNAT, por ejemplo 10. No se puede cambiar después.',
    created: (code) => `Tipo de afectación ${code} creado. Queda sin activar: hasta activarlo no se ofrece en los servicios.`,
    activated: (code) => `Tipo de afectación ${code} activado.`,
    deactivated: (name) => `Tipo de afectación ${name} desactivado.`,
    reactivated: (code) => `${code} vuelve a ofrecerse en tributaciones nuevas.`,
    activateBody: 'Empezará a ofrecerse en la tributación de los servicios de este país.',
    deactivateBody: 'Los servicios que ya lo usan lo conservan. Dejará de ofrecerse en tributaciones nuevas. Puedes reactivarlo cuando quieras.',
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
    officialHelp: 'El código del catálogo 54 de SUNAT, por ejemplo 037. No se puede cambiar después.',
    created: (code) => `Código de detracción ${code} creado. Queda sin activar: hasta activarlo no se ofrece en los servicios.`,
    activated: (code) => `Código de detracción ${code} activado.`,
    deactivated: (name) => `Código de detracción ${name} desactivado.`,
    reactivated: (code) => `${code} vuelve a ofrecerse en tributaciones nuevas.`,
    activateBody: 'Empezará a ofrecerse en la tributación de los servicios de este país.',
    deactivateBody: 'Los servicios que ya lo usan lo conservan. Dejará de ofrecerse en tributaciones nuevas. Puedes reactivarlo cuando quieras.',
  },
};

export const TAX_CATALOG_TEXTS = {
  country: 'País',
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
  noPermission: 'Mantener los catálogos tributarios requiere el permiso de aprobar servicios. Pide acceso al responsable de MDM.',
  rateToday: (rate: number | null) => (rate === null ? 'Sin tasa vigente' : `${rate.toLocaleString('es-PE')} %`),
  rates: (count: number) => (count === 1 ? '1 tramo' : `${count} tramos`),
} as const;

export const TAX_CATALOG_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  official: 'Código oficial',
  rate: 'Tasa hoy',
  status: 'Estado',
} as const;

/** Estado visible: con icono y texto, nunca solo el color. */
export const TAX_CATALOG_STATE_TEXTS = {
  active: 'Activo',
  unverified: 'Sin verificar',
  unactivated: 'Sin activar',
  inactive: 'Inactivo',
} as const;

export const TAX_CATALOG_DIALOG_TEXTS = {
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
  ratesHelp: 'Cada tramo es la tasa que rige desde una fecha (la de la resolución de SUNAT). Para una tasa nueva, pon «Hasta» al tramo vigente el día anterior y añade otro.',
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
} as const;

const FIELD_NAMES: Readonly<Record<TaxCatalogField | RateField, string>> = {
  code: 'el código',
  countryCode: 'el país',
  officialCode: 'el código oficial',
  name: 'el nombre',
  rates: 'los tramos',
  ratePercent: 'la tasa',
  validFrom: 'la fecha de inicio',
  validTo: 'la fecha de fin',
};

/** Mensajes que no dependen del campo ni del catálogo. */
const FIXED_ISSUES = {
  official_format: 'Usa solo letras sin tilde y números, hasta 10 caracteres.',
  rate_format: 'Escribe una tasa de 0 a 100, con dos decimales como mucho (por ejemplo, 12 o 4,5).',
  date_invalid: 'Escribe una fecha válida (dd/mm/aaaa).',
  before: '«Hasta» no puede ser anterior a «Desde».',
  overlap: 'Dos tramos se solapan: en un mismo día solo puede regir una tasa. Pon «Hasta» al tramo anterior el día antes del siguiente.',
} as const;

/** Mensaje de un problema de campo: dice qué pasó y cómo corregirlo. */
export function taxCatalogIssueText(field: TaxCatalogField | RateField, issue: TaxCatalogIssue, kind: KindTexts): string {
  switch (issue.kind) {
    case 'required':
      return `Indica ${FIELD_NAMES[field]}.`;
    case 'too_long':
      return `Usa como máximo ${issue.max} caracteres.`;
    case 'code_format':
      return `Empieza por el país y un guion, y sigue con letras sin tilde, números o guiones, por ejemplo ${kind.codeExample}.`;
    case 'taken':
      return `Este código ya identifica a otro ${kind.singular}. Un código no se reutiliza, aunque esté inactivo.`;
    case 'too_many':
      return `Como máximo ${issue.max} tramos.`;
    default:
      return FIXED_ISSUES[issue.kind];
  }
}

/** «Desde el 01/04/2018», «01/04/2018 – 31/12/2025». */
export function rateValidity(from: string, to: string | null): string {
  return to === null ? `Desde el ${formatCivilDate(from)}` : `${formatCivilDate(from)} – ${formatCivilDate(to)}`;
}
