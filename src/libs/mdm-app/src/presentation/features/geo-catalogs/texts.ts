import type { PlaceType, PrefixRule, Redistribution } from '@mdm/contracts';
import type { CodeSchemeField, CodeSchemeIssue } from '../../../domain/code-scheme-form.ts';
import type { LicenseField, LicenseIssue, NewSourceField, SourceIssue } from '../../../domain/source-form.ts';

/**
 * Microcopy de P-GEO-14 «Esquemas de código» y P-GEO-15 «Fuentes y licencias» (UX-MDM-002 §5.13 y §5.14, 0.4.0) y del
 * nombre del país (D-GEO-19). Propuesta sin validar con usuarios (SU-GEO-12).
 */

export const PLACE_TYPE_LABEL: Readonly<Record<PlaceType, string>> = {
  Country: 'País',
  AdministrativeDivision: 'División administrativa',
  Locality: 'Localidad',
  TradeLocation: 'Lugar de comercio exterior',
};

export const PREFIX_RULE_LABEL: Readonly<Record<PrefixRule, string>> = {
  None: 'Ninguna',
  CountryAlpha2: 'Empieza por el país (alfa-2)',
  ParentValue: 'Empieza por el código del lugar superior',
};

export const REDISTRIBUTION_LABEL: Readonly<Record<Redistribution, string>> = {
  InternalOnly: 'Uso interno',
  Redistributable: 'Redistribuible',
  RedistributableWithAttribution: 'Redistribuible con atribución',
};

/** «División administrativa, localidad». */
export function placeTypesText(types: readonly PlaceType[]): string {
  const text = types.map((type, index) => (index === 0 ? PLACE_TYPE_LABEL[type] : PLACE_TYPE_LABEL[type].toLocaleLowerCase('es'))).join(', ');
  return text === '' ? '—' : text;
}

export const CODE_SCHEME_TEXTS = {
  title: 'Esquemas de código',
  showInactive: 'Mostrar inactivos',
  showInactiveHelp: 'Incluye los esquemas desactivados.',
  filterCountry: 'País',
  allCountries: 'Todos',
  globalOnly: 'Globales',
  global: 'Global',
  newScheme: 'Nuevo esquema',
  loading: 'los esquemas de código',
  count: (total: number) => (total === 1 ? '1 esquema' : `${total} esquemas`),
  caption: (total: number) => `Esquemas de código, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  none: 'No hay esquemas activos para este filtro.',
  noneAtAll: 'Aún no hay esquemas de código.',
  moreActions: (code: string) => `Más acciones del esquema ${code}`,
  rowActions: 'Acciones',
  active: 'Activo',
  inactive: 'Inactivo',
  yes: 'Sí',
  no: 'No',
  edit: 'Editar',
  deactivate: 'Desactivar',
  activate: 'Reactivar',
  upTo: (maxLength: number) => `Hasta ${maxLength} ${maxLength === 1 ? 'carácter' : 'caracteres'}`,
  backToList: 'Volver a Esquemas de código',
  notFound: 'No existe un esquema de código con ese código. Puede que la dirección esté mal escrita.',
} as const;

export const CODE_SCHEME_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  appliesTo: 'Aplica a',
  country: 'País',
  format: 'Formato',
  canonical: 'Canónico',
  codeCount: 'Códigos',
  status: 'Estado',
} as const;

export const CODE_SCHEME_FICHA_TEXTS = {
  authority: 'Autoridad',
  country: 'País',
  appliesTo: 'Aplica a',
  valuePattern: 'Patrón de validación',
  maxLength: 'Longitud máxima',
  prefixRule: 'Regla de prefijo',
  canonical: 'Código principal (canónico)',
  defaultSource: 'Fuente por defecto',
  codeCount: 'Códigos que lo usan',
  description: 'Descripción',
} as const;

export const CODE_SCHEME_DIALOG_TEXTS = {
  createTitle: 'Nuevo esquema de código',
  editTitle: (code: string) => `Editar el esquema ${code}`,
  create: 'Crear',
  save: 'Guardar',
  code: 'Código',
  codeHelp: 'Mayúsculas, números y guiones, de 2 a 30 caracteres y empezando por una letra; por ejemplo AR-INDEC. No se puede cambiar después.',
  codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
  name: 'Nombre',
  authority: 'Autoridad que lo publica',
  country: 'País (opcional)',
  countryHelp: 'Déjalo vacío si el esquema es global. Solo se ofrecen los países registrados en Geografía. No se puede cambiar después.',
  appliesTo: 'Aplica a',
  appliesToHelp: 'A qué tipo de lugar se le pueden dar códigos de este esquema. No se puede cambiar después.',
  valuePattern: 'Patrón de validación',
  valuePatternHelp: 'Expresión regular que cumple cada código, por ejemplo ^[0-9]{6}$ para seis dígitos.',
  maxLength: 'Longitud máxima',
  maxLengthHelp: 'De 1 a 35 caracteres.',
  prefixRule: 'Regla de prefijo',
  prefixRuleHelp: 'Si el código empieza por el del país o por el del lugar superior, como el ubigeo.',
  canonical: 'Es el código principal (canónico)',
  canonicalHelp: 'El código con que se identifica el lugar en la suite para ese tipo de lugar y país. No se puede cambiar después.',
  defaultSource: 'Fuente por defecto',
  defaultSourceHelp: 'La fuente que se propone al registrar un código de este esquema.',
  fixed: (label: string, value: string) => `${label}: ${value}. No se puede cambiar.`,
  inUseNote: (count: number) =>
    `Ya hay ${count === 1 ? '1 código' : `${count} códigos`} con este esquema: su patrón y su regla de prefijo no cambian, y la longitud máxima solo puede crecer.`,
  created: (code: string) => `Esquema ${code} creado.`,
  saved: 'Cambios guardados.',
  conflict: 'Otra persona cambió este esquema mientras editabas. Tus cambios siguen aquí.',
  sourcesError: 'las fuentes',
  deactivateTitle: (name: string) => `¿Desactivar el esquema ${name}?`,
  deactivateBody: 'El esquema no admitirá códigos nuevos. Los códigos que ya lo usan siguen resolviendo. Podrás reactivarlo.',
  deactivateConfirm: 'Desactivar',
  deactivated: (code: string) => `Esquema ${code} desactivado.`,
  activateTitle: (name: string) => `¿Reactivar el esquema ${name}?`,
  activateBody: 'El esquema volverá a admitir códigos nuevos.',
  activateConfirm: 'Reactivar',
  activated: (code: string) => `Esquema ${code} reactivado.`,
  reason: 'Motivo (opcional)',
  toggleConflict: 'Otra persona cambió este esquema mientras lo veías.',
  notFoundSubject: 'el esquema',
} as const;

const SCHEME_REQUIRED: Readonly<Record<CodeSchemeField, string>> = {
  code: 'Escribe un código.',
  name: 'Escribe el nombre del esquema.',
  authority: 'Escribe la autoridad que publica el esquema.',
  appliesTo: 'Elige al menos un tipo de lugar.',
  valuePattern: 'Escribe el patrón de validación.',
  maxLength: 'Escribe la longitud máxima.',
  prefixRule: 'Elige la regla de prefijo.',
  defaultSourceCode: 'Elige la fuente por defecto.',
};

/** Mensaje de un error de campo del esquema: dice qué falta y cómo corregirlo. */
export function codeSchemeFieldMessage(field: CodeSchemeField, issue: CodeSchemeIssue): string {
  switch (issue.kind) {
    case 'required':
      return SCHEME_REQUIRED[field];
    case 'too_long':
      return `Admite hasta ${issue.max} caracteres.`;
    case 'code_format':
      return 'El código lleva mayúsculas, números y guiones, de 2 a 30 caracteres, y empieza por una letra. Por ejemplo, AR-INDEC.';
    case 'taken':
      return 'Ya existe un esquema con este código, aunque esté desactivado. Usa otro código.';
    case 'pattern_invalid':
      return 'El patrón no es una expresión regular válida. Revisa los corchetes y paréntesis.';
    case 'length_range':
      return 'La longitud máxima es un número entero de 1 a 35.';
    case 'length_shrinks':
      return `Ya hay códigos con este esquema: la longitud máxima no puede bajar de ${issue.min}.`;
  }
}

export const SOURCE_TEXTS = {
  title: 'Fuentes y licencias',
  newSource: 'Nueva fuente',
  loading: 'las fuentes',
  count: (total: number) => (total === 1 ? '1 fuente' : `${total} fuentes`),
  caption: (total: number) => `Fuentes y licencias, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  noneAtAll: 'Aún no hay fuentes registradas.',
  search: 'Buscar por código, autoridad o licencia',
  moreActions: (code: string) => `Más acciones de la fuente ${code}`,
  rowActions: 'Acciones',
  changeLicense: 'Cambiar licencia',
  opensInNewTab: '(se abre en otra pestaña)',
  notConfirmed: 'Sin confirmar',
  noEvidence: '—',
  backToList: 'Volver a Fuentes y licencias',
  notFound: 'No existe una fuente con ese código. Puede que la dirección esté mal escrita.',
} as const;

export const SOURCE_COLUMNS = {
  code: 'Código',
  authority: 'Autoridad',
  license: 'Licencia',
  redistribution: 'Redistribución',
  confirmedOn: 'Confirmada el',
  evidence: 'Evidencia',
} as const;

export const SOURCE_FICHA_TEXTS = {
  licenseName: 'Licencia',
  licenseUrl: 'Texto de la licencia',
  redistribution: 'Redistribución',
  attribution: 'Texto de atribución',
  confirmedOn: 'Confirmada el',
  evidence: 'Evidencia',
  none: '—',
} as const;

export const SOURCE_DIALOG_TEXTS = {
  createTitle: 'Nueva fuente',
  create: 'Registrar',
  code: 'Código',
  codeHelp: 'Mayúsculas, números y guion bajo, de 2 a 20 caracteres y empezando por una letra; por ejemplo INDEC. No se puede cambiar después.',
  codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
  authority: 'Autoridad',
  licenseName: 'Nombre de la licencia',
  licenseUrl: 'Enlace al texto de la licencia (opcional)',
  licenseUrlHelp: 'Una dirección web completa, que empiece por https://.',
  attribution: 'Texto de atribución (opcional)',
  attributionHelp: 'Lo que hay que citar al redistribuir, si la licencia lo pide.',
  bornInternal: 'La fuente nace como «Uso interno». Cambia su licencia después si se confirma que se puede redistribuir.',
  created: (code: string) => `Fuente ${code} registrada.`,
  licenseTitle: (code: string) => `Cambiar la licencia de ${code}`,
  save: 'Guardar',
  redistribution: 'Redistribución',
  redistributionHelp: 'Pasar a redistribuible exige la fecha de confirmación y la evidencia.',
  confirmedOn: 'Confirmada el',
  confirmedOnHelp: 'El día en que se confirmó la licencia.',
  evidence: 'Evidencia',
  evidenceHelp: 'Dónde consta la confirmación: un enlace, un correo o un documento.',
  attributionRecommended: 'Con «Redistribuible con atribución», escribe el texto que hay que citar.',
  licenseSaved: (code: string) => `Licencia de ${code} actualizada.`,
  conflict: 'Otra persona cambió esta fuente mientras editabas. Tus cambios siguen aquí.',
  notFoundSubject: 'la fuente',
} as const;

const SOURCE_REQUIRED: Readonly<Record<NewSourceField | LicenseField, string>> = {
  code: 'Escribe un código.',
  authority: 'Escribe la autoridad de la fuente.',
  licenseName: 'Escribe el nombre de la licencia.',
  licenseUrl: 'Revisa este campo.',
  attributionText: 'Revisa este campo.',
  redistribution: 'Elige la redistribución.',
  confirmedOn: 'Revisa este campo.',
  evidenceRef: 'Revisa este campo.',
};

/** Mensaje de un error de campo de la fuente o de su licencia. */
export function sourceFieldMessage(field: NewSourceField | LicenseField, issue: SourceIssue | LicenseIssue): string {
  switch (issue.kind) {
    case 'required':
      return SOURCE_REQUIRED[field];
    case 'too_long':
      return `Admite hasta ${issue.max} caracteres.`;
    case 'code_format':
      return 'El código lleva mayúsculas, números y guion bajo, de 2 a 20 caracteres, y empieza por una letra. Por ejemplo, INDEC.';
    case 'taken':
      return 'Ya existe una fuente con este código. Usa otro código.';
    case 'url_invalid':
      return 'Escribe una dirección web completa que empiece por https:// o http://.';
    case 'evidence_required':
      return field === 'confirmedOn' ? 'Para una fuente redistribuible, indica el día en que se confirmó la licencia.' : 'Para una fuente redistribuible, indica dónde consta la confirmación.';
    case 'date_future':
      return 'La fecha de confirmación no puede ser posterior a hoy.';
  }
}
