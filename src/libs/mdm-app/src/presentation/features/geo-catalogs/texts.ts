import type { PlaceType, PrefixRule, Redistribution } from '@mdm/contracts';
import { getLocale, localized } from '@suite/ui';
import type { CodeSchemeField, CodeSchemeIssue } from '../../../domain/code-scheme-form.ts';
import type { LicenseField, LicenseIssue, NewSourceField, SourceIssue } from '../../../domain/source-form.ts';

/**
 * Microcopy de P-GEO-14 «Esquemas de código» y P-GEO-15 «Fuentes y licencias» (UX-MDM-002 §5.13 y §5.14, 0.4.0) y del
 * nombre del país (D-GEO-19). Propuesta sin validar con usuarios (SU-GEO-12). Español e inglés (G-703).
 */

export const PLACE_TYPE_LABEL = localized<Readonly<Record<PlaceType, string>>>({
  es: {
    Country: 'País',
    AdministrativeDivision: 'División administrativa',
    Locality: 'Localidad',
    TradeLocation: 'Lugar de comercio exterior',
  },
  en: {
    Country: 'Country',
    AdministrativeDivision: 'Administrative division',
    Locality: 'Locality',
    TradeLocation: 'Foreign trade location',
  },
});

export const PREFIX_RULE_LABEL = localized<Readonly<Record<PrefixRule, string>>>({
  es: {
    None: 'Ninguna',
    CountryAlpha2: 'Empieza por el país (alfa-2)',
    ParentValue: 'Empieza por el código del lugar superior',
  },
  en: {
    None: 'None',
    CountryAlpha2: 'Starts with the country (alpha-2)',
    ParentValue: 'Starts with the parent location code',
  },
});

export const REDISTRIBUTION_LABEL = localized<Readonly<Record<Redistribution, string>>>({
  es: {
    InternalOnly: 'Uso interno',
    Redistributable: 'Redistribuible',
    RedistributableWithAttribution: 'Redistribuible con atribución',
  },
  en: {
    InternalOnly: 'Internal use',
    Redistributable: 'Redistributable',
    RedistributableWithAttribution: 'Redistributable with attribution',
  },
});

/** «División administrativa, localidad». */
export function placeTypesText(types: readonly PlaceType[]): string {
  const locale = getLocale();
  const text = types.map((type, index) => (index === 0 ? PLACE_TYPE_LABEL[type] : PLACE_TYPE_LABEL[type].toLocaleLowerCase(locale))).join(', ');
  return text === '' ? '—' : text;
}

export const CODE_SCHEME_TEXTS = localized({
  es: {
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
    pageNotFound: 'Página no encontrada',
  },
  en: {
    title: 'Code schemes',
    showInactive: 'Show inactive',
    showInactiveHelp: 'Includes deactivated schemes.',
    filterCountry: 'Country',
    allCountries: 'All',
    globalOnly: 'Global',
    global: 'Global',
    newScheme: 'New scheme',
    loading: 'the code schemes',
    count: (total: number) => (total === 1 ? '1 scheme' : `${total} schemes`),
    caption: (total: number) => `Code schemes, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active schemes for this filter.',
    noneAtAll: 'There are no code schemes yet.',
    moreActions: (code: string) => `More actions for scheme ${code}`,
    rowActions: 'Actions',
    active: 'Active',
    inactive: 'Inactive',
    yes: 'Yes',
    no: 'No',
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
    upTo: (maxLength: number) => `Up to ${maxLength} ${maxLength === 1 ? 'character' : 'characters'}`,
    backToList: 'Back to Code schemes',
    notFound: 'There is no code scheme with that code. The address may be misspelled.',
    pageNotFound: 'Page not found',
  },
});

export const CODE_SCHEME_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    appliesTo: 'Aplica a',
    country: 'País',
    format: 'Formato',
    canonical: 'Canónico',
    codeCount: 'Códigos',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    appliesTo: 'Applies to',
    country: 'Country',
    format: 'Format',
    canonical: 'Canonical',
    codeCount: 'Codes',
    status: 'Status',
  },
});

export const CODE_SCHEME_FICHA_TEXTS = localized({
  es: {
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
  },
  en: {
    authority: 'Authority',
    country: 'Country',
    appliesTo: 'Applies to',
    valuePattern: 'Validation pattern',
    maxLength: 'Maximum length',
    prefixRule: 'Prefix rule',
    canonical: 'Primary code (canonical)',
    defaultSource: 'Default source',
    codeCount: 'Codes using it',
    description: 'Description',
  },
});

export const CODE_SCHEME_DIALOG_TEXTS = localized({
  es: {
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
    sourcesLoading: 'Cargando fuentes…',
    sourcePlaceholder: 'Elige una fuente',
    required: '(obligatorio)',
    checkField: 'Revisa este campo.',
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
    // Clave del catálogo de problemas compartido (problem-text.ts), no texto: la traduce ese módulo.
    notFoundSubject: 'el esquema' as const,
  },
  en: {
    createTitle: 'New code scheme',
    editTitle: (code: string) => `Edit scheme ${code}`,
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codeHelp: 'Uppercase letters, digits and hyphens, 2 to 30 characters, starting with a letter; for example AR-INDEC. It can\'t be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It can't be changed later.`,
    name: 'Name',
    authority: 'Publishing authority',
    country: 'Country (optional)',
    countryHelp: 'Leave it empty if the scheme is global. Only countries registered in Geography are offered. It can\'t be changed later.',
    appliesTo: 'Applies to',
    appliesToHelp: 'Which location type can get codes from this scheme. It can\'t be changed later.',
    valuePattern: 'Validation pattern',
    valuePatternHelp: 'Regular expression every code must match, for example ^[0-9]{6}$ for six digits.',
    maxLength: 'Maximum length',
    maxLengthHelp: 'From 1 to 35 characters.',
    prefixRule: 'Prefix rule',
    prefixRuleHelp: 'Whether the code starts with the country code or the parent location code, like the ubigeo.',
    canonical: 'It is the primary code (canonical)',
    canonicalHelp: 'The code that identifies the location across the suite for that location type and country. It can\'t be changed later.',
    defaultSource: 'Default source',
    defaultSourceHelp: 'The source suggested when registering a code from this scheme.',
    fixed: (label: string, value: string) => `${label}: ${value}. It can't be changed.`,
    inUseNote: (count: number) =>
      `${count === 1 ? '1 code already uses' : `${count} codes already use`} this scheme: its pattern and prefix rule don't change, and the maximum length can only grow.`,
    created: (code: string) => `Scheme ${code} created.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this scheme while you were editing. Your changes are still here.',
    sourcesError: 'the sources',
    sourcesLoading: 'Loading sources…',
    sourcePlaceholder: 'Pick a source',
    required: '(required)',
    checkField: 'Check this field.',
    deactivateTitle: (name: string) => `Deactivate scheme ${name}?`,
    deactivateBody: 'The scheme won\'t accept new codes. Codes that already use it keep resolving. You can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (code: string) => `Scheme ${code} deactivated.`,
    activateTitle: (name: string) => `Reactivate scheme ${name}?`,
    activateBody: 'The scheme will accept new codes again.',
    activateConfirm: 'Reactivate',
    activated: (code: string) => `Scheme ${code} reactivated.`,
    reason: 'Reason (optional)',
    toggleConflict: 'Someone else changed this scheme while you were viewing it.',
    notFoundSubject: 'el esquema' as const,
  },
});

const SCHEME_ISSUES = localized({
  es: {
    required: {
      code: 'Escribe un código.',
      name: 'Escribe el nombre del esquema.',
      authority: 'Escribe la autoridad que publica el esquema.',
      appliesTo: 'Elige al menos un tipo de lugar.',
      valuePattern: 'Escribe el patrón de validación.',
      maxLength: 'Escribe la longitud máxima.',
      prefixRule: 'Elige la regla de prefijo.',
      defaultSourceCode: 'Elige la fuente por defecto.',
    } satisfies Readonly<Record<CodeSchemeField, string>>,
    tooLong: (max: number) => `Admite hasta ${max} caracteres.`,
    codeFormat: 'El código lleva mayúsculas, números y guiones, de 2 a 30 caracteres, y empieza por una letra. Por ejemplo, AR-INDEC.',
    taken: 'Ya existe un esquema con este código, aunque esté desactivado. Usa otro código.',
    patternInvalid: 'El patrón no es una expresión regular válida. Revisa los corchetes y paréntesis.',
    lengthRange: 'La longitud máxima es un número entero de 1 a 35.',
    lengthShrinks: (min: number) => `Ya hay códigos con este esquema: la longitud máxima no puede bajar de ${min}.`,
  },
  en: {
    required: {
      code: 'Enter a code.',
      name: 'Enter the scheme name.',
      authority: 'Enter the authority that publishes the scheme.',
      appliesTo: 'Pick at least one location type.',
      valuePattern: 'Enter the validation pattern.',
      maxLength: 'Enter the maximum length.',
      prefixRule: 'Pick the prefix rule.',
      defaultSourceCode: 'Pick the default source.',
    } satisfies Readonly<Record<CodeSchemeField, string>>,
    tooLong: (max: number) => `Up to ${max} characters allowed.`,
    codeFormat: 'The code uses uppercase letters, digits and hyphens, 2 to 30 characters, and starts with a letter. For example, AR-INDEC.',
    taken: 'A scheme with this code already exists, even if deactivated. Use another code.',
    patternInvalid: 'The pattern is not a valid regular expression. Check the brackets and parentheses.',
    lengthRange: 'The maximum length is a whole number from 1 to 35.',
    lengthShrinks: (min: number) => `Codes already use this scheme: the maximum length can't go below ${min}.`,
  },
});

/** Mensaje de un error de campo del esquema: dice qué falta y cómo corregirlo. */
export function codeSchemeFieldMessage(field: CodeSchemeField, issue: CodeSchemeIssue): string {
  switch (issue.kind) {
    case 'required':
      return SCHEME_ISSUES.required[field];
    case 'too_long':
      return SCHEME_ISSUES.tooLong(issue.max);
    case 'code_format':
      return SCHEME_ISSUES.codeFormat;
    case 'taken':
      return SCHEME_ISSUES.taken;
    case 'pattern_invalid':
      return SCHEME_ISSUES.patternInvalid;
    case 'length_range':
      return SCHEME_ISSUES.lengthRange;
    case 'length_shrinks':
      return SCHEME_ISSUES.lengthShrinks(issue.min);
  }
}

export const SOURCE_TEXTS = localized({
  es: {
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
  },
  en: {
    title: 'Sources and licenses',
    newSource: 'New source',
    loading: 'the sources',
    count: (total: number) => (total === 1 ? '1 source' : `${total} sources`),
    caption: (total: number) => `Sources and licenses, ${total} ${total === 1 ? 'result' : 'results'}`,
    noneAtAll: 'There are no registered sources yet.',
    search: 'Search by code, authority or license',
    moreActions: (code: string) => `More actions for source ${code}`,
    rowActions: 'Actions',
    changeLicense: 'Change license',
    opensInNewTab: '(opens in a new tab)',
    notConfirmed: 'Not confirmed',
    noEvidence: '—',
    backToList: 'Back to Sources and licenses',
    notFound: 'There is no source with that code. The address may be misspelled.',
  },
});

export const SOURCE_COLUMNS = localized({
  es: {
    code: 'Código',
    authority: 'Autoridad',
    license: 'Licencia',
    redistribution: 'Redistribución',
    confirmedOn: 'Confirmada el',
    evidence: 'Evidencia',
  },
  en: {
    code: 'Code',
    authority: 'Authority',
    license: 'License',
    redistribution: 'Redistribution',
    confirmedOn: 'Confirmed on',
    evidence: 'Evidence',
  },
});

export const SOURCE_FICHA_TEXTS = localized({
  es: {
    licenseName: 'Licencia',
    licenseUrl: 'Texto de la licencia',
    redistribution: 'Redistribución',
    attribution: 'Texto de atribución',
    confirmedOn: 'Confirmada el',
    evidence: 'Evidencia',
    none: '—',
  },
  en: {
    licenseName: 'License',
    licenseUrl: 'License text',
    redistribution: 'Redistribution',
    attribution: 'Attribution text',
    confirmedOn: 'Confirmed on',
    evidence: 'Evidence',
    none: '—',
  },
});

export const SOURCE_DIALOG_TEXTS = localized({
  es: {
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
    checkField: 'Revisa este campo.',
    // Clave del catálogo de problemas compartido (problem-text.ts), no texto: la traduce ese módulo.
    notFoundSubject: 'la fuente' as const,
  },
  en: {
    createTitle: 'New source',
    create: 'Register',
    code: 'Code',
    codeHelp: 'Uppercase letters, digits and underscores, 2 to 20 characters, starting with a letter; for example INDEC. It can\'t be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It can't be changed later.`,
    authority: 'Authority',
    licenseName: 'License name',
    licenseUrl: 'Link to the license text (optional)',
    licenseUrlHelp: 'A full web address starting with https://.',
    attribution: 'Attribution text (optional)',
    attributionHelp: 'What must be cited when redistributing, if the license requires it.',
    bornInternal: 'The source starts as «Internal use». Change its license later if it is confirmed to be redistributable.',
    created: (code: string) => `Source ${code} registered.`,
    licenseTitle: (code: string) => `Change the license of ${code}`,
    save: 'Save',
    redistribution: 'Redistribution',
    redistributionHelp: 'Switching to redistributable requires the confirmation date and the evidence.',
    confirmedOn: 'Confirmed on',
    confirmedOnHelp: 'The day the license was confirmed.',
    evidence: 'Evidence',
    evidenceHelp: 'Where the confirmation is recorded: a link, an email or a document.',
    attributionRecommended: 'With «Redistributable with attribution», enter the text that must be cited.',
    licenseSaved: (code: string) => `License of ${code} updated.`,
    conflict: 'Someone else changed this source while you were editing. Your changes are still here.',
    checkField: 'Check this field.',
    notFoundSubject: 'la fuente' as const,
  },
});

const SOURCE_ISSUES = localized({
  es: {
    required: {
      code: 'Escribe un código.',
      authority: 'Escribe la autoridad de la fuente.',
      licenseName: 'Escribe el nombre de la licencia.',
      licenseUrl: 'Revisa este campo.',
      attributionText: 'Revisa este campo.',
      redistribution: 'Elige la redistribución.',
      confirmedOn: 'Revisa este campo.',
      evidenceRef: 'Revisa este campo.',
    } satisfies Readonly<Record<NewSourceField | LicenseField, string>>,
    tooLong: (max: number) => `Admite hasta ${max} caracteres.`,
    codeFormat: 'El código lleva mayúsculas, números y guion bajo, de 2 a 20 caracteres, y empieza por una letra. Por ejemplo, INDEC.',
    taken: 'Ya existe una fuente con este código. Usa otro código.',
    urlInvalid: 'Escribe una dirección web completa que empiece por https:// o http://.',
    confirmedOnRequired: 'Para una fuente redistribuible, indica el día en que se confirmó la licencia.',
    evidenceRequired: 'Para una fuente redistribuible, indica dónde consta la confirmación.',
    dateFuture: 'La fecha de confirmación no puede ser posterior a hoy.',
  },
  en: {
    required: {
      code: 'Enter a code.',
      authority: 'Enter the source authority.',
      licenseName: 'Enter the license name.',
      licenseUrl: 'Check this field.',
      attributionText: 'Check this field.',
      redistribution: 'Pick the redistribution.',
      confirmedOn: 'Check this field.',
      evidenceRef: 'Check this field.',
    } satisfies Readonly<Record<NewSourceField | LicenseField, string>>,
    tooLong: (max: number) => `Up to ${max} characters allowed.`,
    codeFormat: 'The code uses uppercase letters, digits and underscores, 2 to 20 characters, and starts with a letter. For example, INDEC.',
    taken: 'A source with this code already exists. Use another code.',
    urlInvalid: 'Enter a full web address starting with https:// or http://.',
    confirmedOnRequired: 'For a redistributable source, enter the day the license was confirmed.',
    evidenceRequired: 'For a redistributable source, enter where the confirmation is recorded.',
    dateFuture: 'The confirmation date can\'t be later than today.',
  },
});

/** Mensaje de un error de campo de la fuente o de su licencia. */
export function sourceFieldMessage(field: NewSourceField | LicenseField, issue: SourceIssue | LicenseIssue): string {
  switch (issue.kind) {
    case 'required':
      return SOURCE_ISSUES.required[field];
    case 'too_long':
      return SOURCE_ISSUES.tooLong(issue.max);
    case 'code_format':
      return SOURCE_ISSUES.codeFormat;
    case 'taken':
      return SOURCE_ISSUES.taken;
    case 'url_invalid':
      return SOURCE_ISSUES.urlInvalid;
    case 'evidence_required':
      return field === 'confirmedOn' ? SOURCE_ISSUES.confirmedOnRequired : SOURCE_ISSUES.evidenceRequired;
    case 'date_future':
      return SOURCE_ISSUES.dateFuture;
  }
}
