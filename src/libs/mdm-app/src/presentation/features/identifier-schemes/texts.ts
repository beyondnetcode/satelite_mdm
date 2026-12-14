import type { PartyType } from '@mdm/contracts';
import type { IdentifierSchemeField, IdentifierSchemeIssue } from '../../../domain/identifier-scheme-form.ts';
import { PARTY_TYPE_LABEL } from '../role-types/texts.ts';

/**
 * Microcopy de P-MDM-06 «Tipos de documento» (esquemas de identificador, C-14 a C-17, API-MDM-002 §3.8, 0.7.0). El
 * documento con el que se identifica una organización según su país. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const IDENTIFIER_SCHEME_TEXTS = {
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
  noneAtAll: 'Aún no hay tipos de documento. Sin ellos no se puede registrar una organización.',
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
} as const;

export const IDENTIFIER_SCHEME_COLUMNS = {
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
} as const;

/** «Organización, persona». */
export function schemePartyTypesText(types: readonly PartyType[]): string {
  const text = types.map((type) => PARTY_TYPE_LABEL[type].toLowerCase()).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Textos de los diálogos de P-MDM-06. */
export const IDENTIFIER_SCHEME_DIALOG_TEXTS = {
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
    'Ya no se podrán registrar documentos nuevos de este tipo, y el país puede dejar de ofrecerse al registrar una organización. Los documentos que ya lo usan se conservan. Podrás reactivarlo.',
  deactivateConfirm: 'Desactivar',
  deactivated: (name: string) => `Tipo de documento ${name} desactivado.`,
  activateTitle: (name: string) => `¿Reactivar el tipo de documento ${name}?`,
  activateBody: 'Se podrán registrar documentos nuevos de este tipo.',
  activateConfirm: 'Reactivar',
  activated: (name: string) => `Tipo de documento ${name} reactivado.`,
  toggleConflict: 'Otra persona cambió este tipo de documento mientras lo veías.',
} as const;

const PATTERN_REASON = {
  too_long: 'El patrón admite hasta 200 caracteres.',
  not_anchored: 'El patrón debe empezar con ^ y terminar con $.',
  unsupported: 'El patrón usa algo que no se admite (atajos como \\d, lookaround, referencias a grupos o grupos con nombre). Usa clases como [0-9], cuantificadores y grupos simples.',
  invalid_syntax: 'El patrón no está bien escrito. Revisa los corchetes y paréntesis.',
} as const;

interface MessageContext {
  readonly countryCode: string;
}

const REQUIRED: Readonly<Record<IdentifierSchemeField, string>> = {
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
};

const TOO_LONG: Readonly<Partial<Record<IdentifierSchemeField, string>>> = {
  name: 'El nombre admite hasta 200 caracteres.',
  issuingAuthority: 'La entidad emisora admite hasta 200 caracteres.',
  formatHint: 'La pista admite hasta 200 caracteres.',
  example: 'El ejemplo admite hasta 50 caracteres.',
};

const SIMPLE: Readonly<Record<'code_format' | 'taken' | 'example_invalid' | 'icd_format', string>> = {
  code_format: 'El código lleva dos letras de país, un guion y letras, números o guion bajo. Por ejemplo, AR-CUIT.',
  taken: 'Ya existe un tipo de documento con este código, aunque esté desactivado. Usa otro código.',
  example_invalid: 'El ejemplo no cumple la longitud o el patrón de este documento. Corrígelo o quítalo.',
  icd_format: 'El código ICD son cuatro dígitos.',
};

const LENGTH: Readonly<Record<'minLength' | 'maxLength', string>> = {
  minLength: 'La longitud mínima va de 1 a 50 y no puede ser mayor que la máxima.',
  maxLength: 'La longitud máxima va de 1 a 50 y no puede ser menor que la mínima.',
};

/** Mensaje de un error de campo: dice qué falta y cómo corregirlo. */
export function identifierSchemeFieldMessage(field: IdentifierSchemeField, issue: IdentifierSchemeIssue, context: MessageContext): string {
  switch (issue.kind) {
    case 'required':
      return REQUIRED[field];
    case 'too_long':
      return TOO_LONG[field] ?? 'El texto es demasiado largo.';
    case 'country_mismatch':
      return `El código debe empezar por el país elegido: ${context.countryCode}-.`;
    case 'pattern_invalid':
      return PATTERN_REASON[issue.reason];
    case 'length_invalid':
      return LENGTH[field === 'maxLength' ? 'maxLength' : 'minLength'];
    default:
      return SIMPLE[issue.kind];
  }
}
