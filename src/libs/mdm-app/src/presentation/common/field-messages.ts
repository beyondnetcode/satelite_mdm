import { formatCivilDate, localized } from '@suite/ui';
import type { FieldIssue } from '../../domain/field-rules.ts';

/**
 * Mensajes de validación por campo (UX-MDM-001 §6.3): dicen qué falta y cómo corregirlo. Propuesta sin validar con
 * usuarios (SU-MDM-15).
 */
export type FieldKind =
  | 'code'
  | 'legalName'
  | 'tradeName'
  | 'countryCode'
  | 'schemeCode'
  | 'value'
  | 'roleTypeCode'
  | 'date'
  | 'validTo'
  | 'expireDate'
  | 'terminationDate'
  | 'establishmentCode'
  | 'establishmentName'
  | 'kindCode'
  | 'taxEstablishmentCode'
  | 'addressLine1'
  | 'addressLine2'
  | 'geoPlace'
  | 'registeredSite'
  | 'postalCode'
  | 'addressCity'
  | 'addressRegion'
  | 'addressCountry'
  | 'reference'
  | 'relationshipKind'
  | 'otherParty'
  | 'systemCode'
  | 'systemInstance'
  | 'externalObjectType'
  | 'externalKey'
  | 'tenantName'
  | 'organization';

/** Piezas de los mensajes de formato de un esquema, por idioma. */
const SCHEME_TEXTS = localized({
  es: {
    range: (min: number, max: number) => `de ${min} a ${max}`,
    digits: (length: string) => `${length} dígitos`,
    mixed: (length: string) => `${length} caracteres, con dígitos y letras`,
    characters: (length: string) => `${length} caracteres`,
    format: (text: string) => `Formato: ${text}`,
    example: (example: string) => `Ejemplo: ${example}.`,
    checkFormatOf: (schemeName: string) => `Revisa el formato de ${schemeName}.`,
    expected: (description: string) => `El formato no es válido: se esperan ${description}, sin puntos ni guiones.`,
    invalidWithHint: (hint: string) => `El formato no es válido. ${hint}`,
  },
  en: {
    range: (min: number, max: number) => `${min} to ${max}`,
    digits: (length: string) => `${length} digits`,
    mixed: (length: string) => `${length} characters, digits and letters`,
    characters: (length: string) => `${length} characters`,
    format: (text: string) => `Format: ${text}`,
    example: (example: string) => `Example: ${example}.`,
    checkFormatOf: (schemeName: string) => `Check the ${schemeName} format.`,
    expected: (description: string) => `Invalid format: expected ${description}, without dots or hyphens.`,
    invalidWithHint: (hint: string) => `Invalid format. ${hint}`,
  },
});

/** Un átomo del patrón del esquema: de cuántos a cuántos caracteres y de qué clase. */
interface PatternAtom {
  readonly min: number;
  readonly max: number;
  readonly digits: boolean;
  readonly letters: boolean;
}

const ATOM = /^(\[[^\]]+\]|\\d|[A-Z0-9])(?:\{(\d+)(?:,(\d+))?\}|(\?))?/;

function classOf(source: string): { readonly digits: boolean; readonly letters: boolean } {
  const body = source.startsWith('[') ? source.slice(1, -1) : source;
  const digits = /\\d|[0-9]/.test(body);
  // `\d` es una clase de dígitos: su «d» no es una letra del conjunto.
  const letters = /[A-Za-z]/.test(body.replaceAll(/\\./g, ''));
  return { digits, letters };
}

/** Cuántos caracteres admite un átomo: `{n}`, `{a,b}`, `?` o exactamente uno. */
function quantifier(low: string | undefined, high: string | undefined, optional: string | undefined): { readonly min: number; readonly max: number } {
  if (optional !== undefined) return { min: 0, max: 1 };
  const min = Number(low ?? 1);
  return { min, max: Number(high ?? min) };
}

/** Descompone un patrón simple (`^[0-9]{7,8}[0-9K]$`); `null` si usa algo que no se sabe describir. */
function parsePattern(pattern: string): readonly PatternAtom[] | null {
  if (!pattern.startsWith('^') || !pattern.endsWith('$')) return null;
  const atoms: PatternAtom[] = [];
  for (let rest = pattern.slice(1, -1); rest !== ''; ) {
    const match = ATOM.exec(rest);
    if (match === null) return null;
    const [whole, source = '', low, high, optional] = match;
    atoms.push({ ...quantifier(low, high, optional), ...classOf(source) });
    rest = rest.slice(whole.length);
  }
  return atoms;
}

/**
 * Formato de un esquema del catálogo, en palabras y generado desde su patrón («11 dígitos», «de 8 a 9 caracteres,
 * con dígitos y letras»): no se escribe a mano por esquema. `null` si el patrón no es de los que se saben describir.
 */
export function describeSchemePattern(pattern: string): string | null {
  const atoms = parsePattern(pattern);
  if (atoms === null || atoms.length === 0) return null;
  const min = atoms.reduce((sum, atom) => sum + atom.min, 0);
  const max = atoms.reduce((sum, atom) => sum + atom.max, 0);
  const digitsOnly = atoms.every((atom) => atom.digits && !atom.letters);
  const length = min === max ? String(min) : SCHEME_TEXTS.range(min, max);
  return digitsOnly ? SCHEME_TEXTS.digits(length) : SCHEME_TEXTS.mixed(length);
}

/** Ayuda bajo el campo del valor, antes de escribir. */
export function schemeFormatHelp(pattern: string): string | undefined {
  const description = describeSchemePattern(pattern);
  return description === null ? undefined : `${SCHEME_TEXTS.format(description)}.`;
}

/** Mensaje cuando el valor no cumple el patrón del esquema; sin descripción posible, con el nombre del esquema. */
export function schemeHint(pattern: string, schemeName: string): string {
  const description = describeSchemePattern(pattern);
  return description === null ? SCHEME_TEXTS.checkFormatOf(schemeName) : SCHEME_TEXTS.expected(description);
}

/** Lo que de un esquema hace falta para decirle a la persona cómo escribir el valor. */
export interface SchemeFormat {
  readonly name: string;
  readonly pattern: string | null;
  readonly minLength: number;
  readonly maxLength: number;
  readonly formatHint: string | null;
  readonly example: string | null;
}

function lengthText({ minLength, maxLength }: SchemeFormat): string {
  return SCHEME_TEXTS.characters(minLength === maxLength ? String(minLength) : SCHEME_TEXTS.range(minLength, maxLength));
}

function withExample(sentence: string, example: string | null): string {
  return example === null ? sentence : `${sentence} ${SCHEME_TEXTS.example(example)}`;
}

function endWithPeriod(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Formato en palabras desde el patrón (si se sabe describir) o, sin patrón, desde la longitud; `null` si el patrón es complejo. */
function describeScheme(scheme: SchemeFormat): string | null {
  return scheme.pattern === null ? lengthText(scheme) : describeSchemePattern(scheme.pattern);
}

/** Resumen del formato para una tabla: «11 dígitos», «De 8 a 9 caracteres» o la pista del esquema, sin punto final. */
export function schemeFormatSummary(scheme: SchemeFormat): string {
  const text = scheme.formatHint ?? describeScheme(scheme) ?? lengthText(scheme);
  const clean = text.replace(/[.!?]+$/, '');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Ayuda bajo el campo del valor, antes de escribir: la pista del esquema, o su formato, con el ejemplo. */
export function schemeFormatText(scheme: SchemeFormat): string | undefined {
  if (scheme.formatHint !== null) return withExample(SCHEME_TEXTS.format(endWithPeriod(scheme.formatHint)), scheme.example);
  const description = describeScheme(scheme);
  // Un patrón complejo no se muestra: queda la longitud, que siempre es una pista cierta.
  return withExample(`${SCHEME_TEXTS.format(description ?? lengthText(scheme))}.`, scheme.example);
}

/** Mensaje cuando el valor no cumple el esquema (patrón o longitud). */
export function schemeFailureText(scheme: SchemeFormat): string {
  if (scheme.formatHint !== null) return withExample(SCHEME_TEXTS.invalidWithHint(endWithPeriod(scheme.formatHint)), scheme.example);
  const description = describeScheme(scheme);
  return withExample(
    description === null ? SCHEME_TEXTS.checkFormatOf(scheme.name) : SCHEME_TEXTS.expected(description),
    scheme.example,
  );
}

interface FieldTexts {
  readonly required: Readonly<Record<FieldKind, string>>;
  readonly tooLong: Readonly<Partial<Record<FieldKind, string>>>;
  /** Formato fijo de cada campo que lo tiene (UX-MDM-001 §6.3; lugar y país, propuesta). */
  readonly format: Readonly<Partial<Record<FieldKind, string>>>;
  readonly expireBefore: (date: string) => string;
  readonly terminationBefore: (date: string) => string;
  readonly endBefore: (date: string) => string;
  readonly noEnd: string;
  readonly overlap: (role: string, from: string, until: string) => string;
  readonly dateFormat: string;
  readonly outOfRange: (from: string, to: string) => string;
  readonly sameParty: (code: string) => string;
  readonly tooLongGeneric: string;
  readonly checkDigit: string;
  readonly formatGeneric: string;
  readonly taken: string;
}

const DATE_FORMAT_ES = 'Escribe la fecha como dd/mm/aaaa, por ejemplo 24/10/2026.';
const DATE_FORMAT_EN = 'Enter the date as dd/mm/yyyy, for example 24/10/2026.';

const FIELD_TEXTS = localized<FieldTexts>({
  es: {
    required: {
      code: 'Escribe un código.',
      legalName: 'Escribe la razón social.',
      tradeName: 'Escribe el nombre comercial.',
      countryCode: 'Elige el país del identificador.',
      schemeCode: 'Elige el tipo de identificador.',
      value: 'Escribe el número del identificador.',
      roleTypeCode: 'Elige el tipo de rol.',
      date: 'Escribe la fecha como dd/mm/aaaa, por ejemplo 24/10/2026.',
      validTo: 'Escribe la fecha como dd/mm/aaaa, por ejemplo 24/10/2026.',
      expireDate: 'Escribe la fecha como dd/mm/aaaa, por ejemplo 24/10/2026.',
      terminationDate: 'Escribe la fecha como dd/mm/aaaa, por ejemplo 24/10/2026.',
      establishmentCode: 'Escribe un código.',
      establishmentName: 'Escribe el nombre del establecimiento.',
      // Propuesta (no figura en UX-MDM-001 §6.3).
      kindCode: 'Elige el tipo de establecimiento.',
      taxEstablishmentCode: 'El anexo tiene 4 dígitos, por ejemplo 0001.',
      addressLine1: 'Escribe la dirección.',
      addressLine2: 'Escribe la dirección.',
      // D-074: en Perú el lugar es obligatorio en el alta; la lista es una cascada, no texto libre.
      geoPlace: 'Elige el departamento, la provincia y el distrito.',
      registeredSite: 'Elige un sitio de la lista.',
      postalCode: 'Escribe el código postal.',
      addressCity: 'Escribe la ciudad.',
      addressRegion: 'Escribe la región.',
      // UX pide «Elige el país.» con un selector; el contrato no publica catálogo de países: es un campo de texto con el código ISO.
      addressCountry: 'Elige el país.',
      reference: 'Escribe la referencia.',
      // Propuesta (UX-MDM-001 §6.3 solo da el de la otra organización y «Escribe el {…}.» de la referencia).
      relationshipKind: 'Elige el tipo de relación.',
      otherParty: 'Elige el otro socio de negocio.',
      systemCode: 'Escribe el sistema.',
      systemInstance: 'Escribe la instancia.',
      externalObjectType: 'Escribe el tipo de objeto.',
      externalKey: 'Escribe la clave.',
      tenantName: 'Escribe el nombre del inquilino.',
      organization: 'Elige el socio de negocio.',
    },
    tooLong: {
      code: 'El código admite hasta 100 caracteres.',
      legalName: 'La razón social admite hasta 200 caracteres.',
      tradeName: 'El nombre comercial admite hasta 200 caracteres.',
      value: 'El identificador admite hasta 50 caracteres.',
      establishmentCode: 'El código admite hasta 100 caracteres.',
      establishmentName: 'El nombre admite hasta 200 caracteres.',
      addressLine1: 'La dirección admite hasta 200 caracteres.',
      addressLine2: 'La dirección admite hasta 200 caracteres.',
      postalCode: 'El código postal admite hasta 20 caracteres.',
      addressCity: 'La ciudad admite hasta 100 caracteres.',
      addressRegion: 'La región admite hasta 100 caracteres.',
      reference: 'La referencia admite hasta 200 caracteres.',
      systemCode: 'El sistema admite hasta 50 caracteres.',
      systemInstance: 'La instancia admite hasta 50 caracteres.',
      externalObjectType: 'El tipo de objeto admite hasta 50 caracteres.',
      externalKey: 'La clave admite hasta 100 caracteres.',
      tenantName: 'El nombre admite hasta 200 caracteres.',
    },
    format: {
      taxEstablishmentCode: 'El anexo tiene 4 dígitos, por ejemplo 0001.',
      geoPlace: 'El lugar elegido no es válido: vuelve a elegirlo de la lista.',
      addressCountry: 'Elige el país.',
    },
    expireBefore: (date) => `La fecha de vencimiento no puede ser anterior al ${date}.`,
    terminationBefore: (date) => `La fecha de término no puede ser anterior al ${date}.`,
    endBefore: (date) => `La fecha de fin no puede ser anterior a la de inicio (${date}).`,
    noEnd: 'sin fin',
    overlap: (role, from, until) => `Se cruza con el rol ${role} del ${from} al ${until}.`,
    dateFormat: DATE_FORMAT_ES,
    outOfRange: (from, to) => `La fecha de término debe estar entre el ${from} y el ${to}.`,
    sameParty: (code) => `Elige un socio de negocio distinto de ${code}.`,
    tooLongGeneric: 'El texto es demasiado largo.',
    checkDigit: 'El RUC no es válido: revisa el último dígito.',
    formatGeneric: 'Revisa el formato.',
    taken: 'Ya usaste este código en este socio de negocio.',
  },
  en: {
    required: {
      code: 'Enter a code.',
      legalName: 'Enter the legal name.',
      tradeName: 'Enter the trade name.',
      countryCode: 'Choose the identifier country.',
      schemeCode: 'Choose the identifier type.',
      value: 'Enter the identifier number.',
      roleTypeCode: 'Choose the role type.',
      date: DATE_FORMAT_EN,
      validTo: DATE_FORMAT_EN,
      expireDate: DATE_FORMAT_EN,
      terminationDate: DATE_FORMAT_EN,
      establishmentCode: 'Enter a code.',
      establishmentName: 'Enter the establishment name.',
      kindCode: 'Choose the establishment type.',
      taxEstablishmentCode: 'The establishment code (anexo) has 4 digits, for example 0001.',
      addressLine1: 'Enter the address.',
      addressLine2: 'Enter the address.',
      geoPlace: 'Choose the department, province and district.',
      registeredSite: 'Choose a site from the list.',
      postalCode: 'Enter the postal code.',
      addressCity: 'Enter the city.',
      addressRegion: 'Enter the region.',
      addressCountry: 'Choose the country.',
      reference: 'Enter the reference.',
      relationshipKind: 'Choose the relationship type.',
      otherParty: 'Choose the other business partner.',
      systemCode: 'Enter the system.',
      systemInstance: 'Enter the instance.',
      externalObjectType: 'Enter the object type.',
      externalKey: 'Enter the key.',
      tenantName: 'Enter the tenant name.',
      organization: 'Choose the business partner.',
    },
    tooLong: {
      code: 'The code allows up to 100 characters.',
      legalName: 'The legal name allows up to 200 characters.',
      tradeName: 'The trade name allows up to 200 characters.',
      value: 'The identifier allows up to 50 characters.',
      establishmentCode: 'The code allows up to 100 characters.',
      establishmentName: 'The name allows up to 200 characters.',
      addressLine1: 'The address allows up to 200 characters.',
      addressLine2: 'The address allows up to 200 characters.',
      postalCode: 'The postal code allows up to 20 characters.',
      addressCity: 'The city allows up to 100 characters.',
      addressRegion: 'The region allows up to 100 characters.',
      reference: 'The reference allows up to 200 characters.',
      systemCode: 'The system allows up to 50 characters.',
      systemInstance: 'The instance allows up to 50 characters.',
      externalObjectType: 'The object type allows up to 50 characters.',
      externalKey: 'The key allows up to 100 characters.',
      tenantName: 'The name allows up to 200 characters.',
    },
    format: {
      taxEstablishmentCode: 'The establishment code (anexo) has 4 digits, for example 0001.',
      geoPlace: 'The selected place is not valid: choose it again from the list.',
      addressCountry: 'Choose the country.',
    },
    expireBefore: (date) => `The expiry date can't be earlier than ${date}.`,
    terminationBefore: (date) => `The termination date can't be earlier than ${date}.`,
    endBefore: (date) => `The end date can't be earlier than the start date (${date}).`,
    noEnd: 'no end',
    overlap: (role, from, until) => `Overlaps with the ${role} role from ${from} to ${until}.`,
    dateFormat: DATE_FORMAT_EN,
    outOfRange: (from, to) => `The termination date must be between ${from} and ${to}.`,
    sameParty: (code) => `Choose a business partner other than ${code}.`,
    tooLongGeneric: 'The text is too long.',
    checkDigit: 'The RUC is not valid: check the last digit.',
    formatGeneric: 'Check the format.',
    taken: 'You already used this code in this business partner.',
  },
});

function beforeMessage(kind: FieldKind, from: string): string {
  const date = formatCivilDate(from);
  if (kind === 'expireDate') return FIELD_TEXTS.expireBefore(date);
  if (kind === 'terminationDate') return FIELD_TEXTS.terminationBefore(date);
  return FIELD_TEXTS.endBefore(date);
}

function overlapMessage(issue: Extract<FieldIssue, { kind: 'overlap' }>, roleNames: RoleNames): string {
  const until = issue.validTo === null ? FIELD_TEXTS.noEnd : formatCivilDate(issue.validTo);
  return FIELD_TEXTS.overlap(roleNames[issue.roleTypeCode] ?? issue.roleTypeCode, formatCivilDate(issue.validFrom), until);
}

/** Nombre visible de cada tipo de rol (C-02); sin catálogo, el código. */
export type RoleNames = Readonly<Record<string, string>>;

type DatedIssue = Extract<FieldIssue, { readonly kind: 'before' | 'out_of_range' | 'overlap' | 'pattern' | 'same_party' }>;
type PlainIssue = Exclude<FieldIssue, DatedIssue>;

function isDated(issue: FieldIssue): issue is DatedIssue {
  return issue.kind === 'before' || issue.kind === 'out_of_range' || issue.kind === 'overlap' || issue.kind === 'pattern' || issue.kind === 'same_party';
}

/** Problemas cuyo mensaje lleva datos (fechas, rol, esquema). */
function datedMessage(kind: FieldKind, issue: DatedIssue, roleNames: RoleNames): string {
  switch (issue.kind) {
    case 'pattern':
      return schemeFailureText({ ...issue, name: issue.schemeName });
    case 'before':
      return beforeMessage(kind, issue.from);
    case 'out_of_range':
      return FIELD_TEXTS.outOfRange(formatCivilDate(issue.from), formatCivilDate(issue.to));
    case 'overlap':
      return overlapMessage(issue, roleNames);
    case 'same_party':
      return FIELD_TEXTS.sameParty(issue.code);
  }
}

function plainMessage(kind: FieldKind, issue: PlainIssue): string {
  switch (issue.kind) {
    case 'required':
      return FIELD_TEXTS.required[kind];
    case 'too_long':
      return FIELD_TEXTS.tooLong[kind] ?? FIELD_TEXTS.tooLongGeneric;
    case 'check_digit':
      return FIELD_TEXTS.checkDigit;
    case 'date_invalid':
      return FIELD_TEXTS.dateFormat;
    case 'format':
      return FIELD_TEXTS.format[kind] ?? FIELD_TEXTS.formatGeneric;
    case 'taken':
      return FIELD_TEXTS.taken;
  }
}

/** Texto del problema de un campo. */
export function fieldMessage(kind: FieldKind, issue: FieldIssue, roleNames: RoleNames = {}): string {
  return isDated(issue) ? datedMessage(kind, issue, roleNames) : plainMessage(kind, issue);
}
