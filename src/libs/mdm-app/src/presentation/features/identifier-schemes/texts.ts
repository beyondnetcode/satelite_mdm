import type { PartyType } from '@mdm/contracts';
import type { IdentifierSchemeField, IdentifierSchemeIssue } from '../../../domain/identifier-scheme-form.ts';
import { PARTY_TYPE_LABEL } from '../role-types/texts.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de P-MDM-06 «Tipos de documento» (esquemas de identificador, C-14 a C-17, API-MDM-002 §3.8, 0.7.0). El
 * documento con el que se identifica una organización según su país. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const IDENTIFIER_SCHEME_TEXTS = localized({
  es: {
    title: 'Tipos de documento',
    showInactive: 'Mostrar inactivos',
    showInactiveHelp: 'Incluye los tipos de documento desactivados.',
    filterCountry: 'País',
    allCountries: 'Todos los países',
    newScheme: 'Nuevo tipo de documento',
    loading: 'los tipos de documento',
    count: (total: number) => (total === 1 ? '1 tipo de documento' : `${total} tipos de documento`),
    caption: (total: number) => `Tipos de documento, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'No hay tipos de documento activos para este filtro.',
    noneAtAll: 'Aún no hay tipos de documento. Sin ellos no se puede registrar un socio de negocio.',
    moreActions: (name: string) => `Más acciones del tipo de documento ${name}`,
    /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
    viewTitle: (name: string) => `Tipo de documento ${name}`,
    noData: 'Sin dato',
    rowActions: 'Acciones',
    active: 'Activo',
    inactive: 'Inactivo',
    yes: 'Sí',
    no: 'No',
    edit: 'Editar',
    deactivate: 'Desactivar',
    activate: 'Reactivar',
    fiscalBadge: 'Documento fiscal',
    lengthOnly: (min: number, max: number) => (min === max ? `${min} caracteres` : `De ${min} a ${max} caracteres`),
  },
  en: {
    title: 'Document types',
    showInactive: 'Show inactive',
    showInactiveHelp: 'Includes deactivated document types.',
    filterCountry: 'Country',
    allCountries: 'All countries',
    newScheme: 'New document type',
    loading: 'the document types',
    count: (total: number) => (total === 1 ? '1 document type' : `${total} document types`),
    caption: (total: number) => `Document types, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active document types for this filter.',
    noneAtAll: 'There are no document types yet. Without them, a business partner cannot be registered.',
    moreActions: (name: string) => `More actions for document type ${name}`,
    /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
    viewTitle: (name: string) => `Document type ${name}`,
    noData: 'No data',
    rowActions: 'Actions',
    active: 'Active',
    inactive: 'Inactive',
    yes: 'Yes',
    no: 'No',
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
    fiscalBadge: 'Tax document',
    lengthOnly: (min: number, max: number) => (min === max ? `${min} characters` : `${min} to ${max} characters`),
  },
});

export const IDENTIFIER_SCHEME_COLUMNS = localized({
  es: {
    country: 'País',
    code: 'Código',
    name: 'Nombre',
    format: 'Formato',
    /** Solo en la hoja de detalles: los datos del formulario que la tabla no muestra. */
    issuingAuthority: 'Entidad que lo emite',
    length: 'Longitud',
    pattern: 'Patrón de validación',
    example: 'Ejemplo',
    icd: 'Código ICD de ISO 6523',
    partyTypes: 'Lo pueden tener',
    fiscal: 'Fiscal',
    status: 'Estado',
  },
  en: {
    country: 'Country',
    code: 'Code',
    name: 'Name',
    format: 'Format',
    /** Solo en la hoja de detalles: los datos del formulario que la tabla no muestra. */
    issuingAuthority: 'Issuing authority',
    length: 'Length',
    pattern: 'Validation pattern',
    example: 'Example',
    icd: 'ISO 6523 ICD code',
    partyTypes: 'Can be held by',
    fiscal: 'Tax',
    status: 'Status',
  },
});

/** «Organización, persona». */
export function schemePartyTypesText(types: readonly PartyType[]): string {
  const text = types.map((type) => PARTY_TYPE_LABEL[type].toLowerCase()).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Textos de los diálogos de P-MDM-06. */
export const IDENTIFIER_SCHEME_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nuevo tipo de documento',
    editTitle: (name: string) => `Editar el tipo de documento ${name}`,
    create: 'Crear',
    save: 'Guardar',
    country: 'País',
    countryHelp: 'El país del documento. No se puede cambiar después.',
    countryFixed: (name: string) => `País: ${name}. No se puede cambiar.`,
    code: 'Código',
    codeHelp: 'Empieza por el código del país y un guion, por ejemplo AR-CUIT. No se puede cambiar después.',
    codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
    codeFixed: (code: string) => `Código: ${code}. No se puede cambiar.`,
    name: 'Nombre del documento',
    issuingAuthority: 'Entidad que lo emite (opcional)',
    partyTypes: 'Quién puede tenerlo',
    fiscal: 'Es un documento fiscal',
    fiscalHelp: 'Sirve como identificador fiscal para las reglas que lo exigen, como las empresas del grupo.',
    minLength: 'Longitud mínima',
    maxLength: 'Longitud máxima',
    lengthHelp: 'Cantidad de caracteres del valor, sin espacios ni guiones. De 1 a 50.',
    pattern: 'Patrón de validación (opcional)',
    patternHelp:
      'Para exigir un formato más preciso. Empieza con ^ y termina con $, por ejemplo ^[0-9]{11}$ para 11 dígitos (usa [0-9], no \\d). Si lo dejas vacío, solo se controla la longitud.',
    formatHint: 'Pista de formato (opcional)',
    formatHintHelp: 'Lo que verá quien registre el documento, por ejemplo «11 dígitos, sin guiones».',
    example: 'Ejemplo (opcional)',
    exampleHelp: 'Un valor válido de muestra. Debe cumplir la longitud y el patrón.',
    icd: 'Código ICD de ISO 6523 (opcional)',
    icdHelp: 'Cuatro dígitos.',
    created: (code: string) => `Tipo de documento ${code} creado.`,
    saved: 'Cambios guardados.',
    conflict: 'Otra persona cambió este tipo de documento mientras editabas. Tus cambios siguen aquí.',
    inUseNote: 'Si ya hay documentos registrados con este tipo, solo podrás cambiar los textos y ampliar quién puede tenerlo.',
    deactivateTitle: (name: string) => `¿Desactivar el tipo de documento ${name}?`,
    deactivateBody:
      'Ya no se podrán registrar documentos nuevos de este tipo, y el país puede dejar de ofrecerse al registrar un socio de negocio. Los documentos que ya lo usan se conservan. Podrás reactivarlo.',
    deactivateConfirm: 'Desactivar',
    deactivated: (name: string) => `Tipo de documento ${name} desactivado.`,
    activateTitle: (name: string) => `¿Reactivar el tipo de documento ${name}?`,
    activateBody: 'Se podrán registrar documentos nuevos de este tipo.',
    activateConfirm: 'Reactivar',
    activated: (name: string) => `Tipo de documento ${name} reactivado.`,
    toggleConflict: 'Otra persona cambió este tipo de documento mientras lo veías.',
    checkField: 'Revisa este campo.',
  },
  en: {
    createTitle: 'New document type',
    editTitle: (name: string) => `Edit document type ${name}`,
    create: 'Create',
    save: 'Save',
    country: 'Country',
    countryHelp: 'The document’s country. It cannot be changed later.',
    countryFixed: (name: string) => `Country: ${name}. It cannot be changed.`,
    code: 'Code',
    codeHelp: 'Starts with the country code and a hyphen, for example AR-CUIT. It cannot be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    codeFixed: (code: string) => `Code: ${code}. It cannot be changed.`,
    name: 'Document name',
    issuingAuthority: 'Issuing authority (optional)',
    partyTypes: 'Who can hold it',
    fiscal: 'It is a tax document',
    fiscalHelp: 'It serves as a tax identifier for the rules that require one, such as group companies.',
    minLength: 'Minimum length',
    maxLength: 'Maximum length',
    lengthHelp: 'Number of characters in the value, without spaces or hyphens. From 1 to 50.',
    pattern: 'Validation pattern (optional)',
    patternHelp:
      'To require a more precise format. Start with ^ and end with $, for example ^[0-9]{11}$ for 11 digits (use [0-9], not \\d). If left empty, only the length is checked.',
    formatHint: 'Format hint (optional)',
    formatHintHelp: 'What the person registering the document will see, for example «11 digits, no hyphens».',
    example: 'Example (optional)',
    exampleHelp: 'A valid sample value. It must match the length and the pattern.',
    icd: 'ISO 6523 ICD code (optional)',
    icdHelp: 'Four digits.',
    created: (code: string) => `Document type ${code} created.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this document type while you were editing. Your changes are still here.',
    inUseNote: 'If documents of this type are already registered, you can only change the texts and widen who can hold it.',
    deactivateTitle: (name: string) => `Deactivate document type ${name}?`,
    deactivateBody:
      'New documents of this type can no longer be registered, and the country may stop being offered when registering a business partner. Documents that already use it are kept. You can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `Document type ${name} deactivated.`,
    activateTitle: (name: string) => `Reactivate document type ${name}?`,
    activateBody: 'New documents of this type can be registered.',
    activateConfirm: 'Reactivate',
    activated: (name: string) => `Document type ${name} reactivated.`,
    toggleConflict: 'Someone else changed this document type while you were viewing it.',
    checkField: 'Check this field.',
  },
});

const PATTERN_REASON = localized({
  es: {
    too_long: 'El patrón admite hasta 200 caracteres.',
    not_anchored: 'El patrón debe empezar con ^ y terminar con $.',
    unsupported: 'El patrón usa algo que no se admite (atajos como \\d, lookaround, referencias a grupos o grupos con nombre). Usa clases como [0-9], cuantificadores y grupos simples.',
    invalid_syntax: 'El patrón no está bien escrito. Revisa los corchetes y paréntesis.',
  },
  en: {
    too_long: 'The pattern allows up to 200 characters.',
    not_anchored: 'The pattern must start with ^ and end with $.',
    unsupported: 'The pattern uses something that is not supported (shortcuts such as \\d, lookaround, group references or named groups). Use classes such as [0-9], quantifiers and simple groups.',
    invalid_syntax: 'The pattern is not well formed. Check the brackets and parentheses.',
  },
});

interface MessageContext {
  readonly countryCode: string;
}

const REQUIRED = localized<Readonly<Record<IdentifierSchemeField, string>>>({
  es: {
    countryCode: 'Elige el país del documento.',
    code: 'Escribe un código.',
    name: 'Escribe el nombre del documento.',
    issuingAuthority: 'Revisa este campo.',
    allowedPartyTypes: 'Elige quién puede tener este documento: organización, persona o ambos.',
    minLength: 'Escribe la longitud mínima.',
    maxLength: 'Escribe la longitud máxima.',
    pattern: 'Revisa este campo.',
    formatHint: 'Revisa este campo.',
    example: 'Revisa este campo.',
    iso6523Icd: 'Revisa este campo.',
  },
  en: {
    countryCode: 'Choose the document’s country.',
    code: 'Enter a code.',
    name: 'Enter the document name.',
    issuingAuthority: 'Check this field.',
    allowedPartyTypes: 'Choose who can hold this document: organization, person or both.',
    minLength: 'Enter the minimum length.',
    maxLength: 'Enter the maximum length.',
    pattern: 'Check this field.',
    formatHint: 'Check this field.',
    example: 'Check this field.',
    iso6523Icd: 'Check this field.',
  },
});

const TOO_LONG = localized<Readonly<Partial<Record<IdentifierSchemeField, string>>>>({
  es: {
    name: 'El nombre admite hasta 200 caracteres.',
    issuingAuthority: 'La entidad emisora admite hasta 200 caracteres.',
    formatHint: 'La pista admite hasta 200 caracteres.',
    example: 'El ejemplo admite hasta 50 caracteres.',
  },
  en: {
    name: 'The name allows up to 200 characters.',
    issuingAuthority: 'The issuing authority allows up to 200 characters.',
    formatHint: 'The hint allows up to 200 characters.',
    example: 'The example allows up to 50 characters.',
  },
});

const SIMPLE = localized<Readonly<Record<'code_format' | 'taken' | 'example_invalid' | 'icd_format', string>>>({
  es: {
    code_format: 'El código lleva dos letras de país, un guion y letras, números o guion bajo. Por ejemplo, AR-CUIT.',
    taken: 'Ya existe un tipo de documento con este código, aunque esté desactivado. Usa otro código.',
    example_invalid: 'El ejemplo no cumple la longitud o el patrón de este documento. Corrígelo o quítalo.',
    icd_format: 'El código ICD son cuatro dígitos.',
  },
  en: {
    code_format: 'The code has two country letters, a hyphen, and letters, numbers or underscore. For example, AR-CUIT.',
    taken: 'A document type with this code already exists, even if deactivated. Use another code.',
    example_invalid: 'The example does not match this document’s length or pattern. Correct it or remove it.',
    icd_format: 'The ICD code is four digits.',
  },
});

const LENGTH = localized<Readonly<Record<'minLength' | 'maxLength', string>>>({
  es: {
    minLength: 'La longitud mínima va de 1 a 50 y no puede ser mayor que la máxima.',
    maxLength: 'La longitud máxima va de 1 a 50 y no puede ser menor que la mínima.',
  },
  en: {
    minLength: 'The minimum length ranges from 1 to 50 and cannot be greater than the maximum.',
    maxLength: 'The maximum length ranges from 1 to 50 and cannot be less than the minimum.',
  },
});

const OTHER_ISSUES = localized({
  es: {
    tooLong: 'El texto es demasiado largo.',
    countryMismatch: (countryCode: string) => `El código debe empezar por el país elegido: ${countryCode}-.`,
  },
  en: {
    tooLong: 'The text is too long.',
    countryMismatch: (countryCode: string) => `The code must start with the chosen country: ${countryCode}-.`,
  },
});

/** Mensaje de un error de campo: dice qué falta y cómo corregirlo. */
export function identifierSchemeFieldMessage(field: IdentifierSchemeField, issue: IdentifierSchemeIssue, context: MessageContext): string {
  switch (issue.kind) {
    case 'required':
      return REQUIRED[field];
    case 'too_long':
      return TOO_LONG[field] ?? OTHER_ISSUES.tooLong;
    case 'country_mismatch':
      return OTHER_ISSUES.countryMismatch(context.countryCode);
    case 'pattern_invalid':
      return PATTERN_REASON[issue.reason];
    case 'length_invalid':
      return LENGTH[field === 'maxLength' ? 'maxLength' : 'minLength'];
    default:
      return SIMPLE[issue.kind];
  }
}
