import { formatCivilDate } from '@suite/ui';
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
  const length = min === max ? String(min) : `de ${min} a ${max}`;
  return digitsOnly ? `${length} dígitos` : `${length} caracteres, con dígitos y letras`;
}

/** Ayuda bajo el campo del valor, antes de escribir. */
export function schemeFormatHelp(pattern: string): string | undefined {
  const description = describeSchemePattern(pattern);
  return description === null ? undefined : `Formato: ${description}.`;
}

/** Mensaje cuando el valor no cumple el patrón del esquema; sin descripción posible, con el nombre del esquema. */
export function schemeHint(pattern: string, schemeName: string): string {
  const description = describeSchemePattern(pattern);
  return description === null ? `Revisa el formato de ${schemeName}.` : `El formato no es válido: se esperan ${description}, sin puntos ni guiones.`;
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
  return minLength === maxLength ? `${minLength} caracteres` : `de ${minLength} a ${maxLength} caracteres`;
}

function withExample(sentence: string, example: string | null): string {
  return example === null ? sentence : `${sentence} Ejemplo: ${example}.`;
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
  if (scheme.formatHint !== null) return withExample(`Formato: ${endWithPeriod(scheme.formatHint)}`, scheme.example);
  const description = describeScheme(scheme);
  // Un patrón complejo no se muestra: queda la longitud, que siempre es una pista cierta.
  return withExample(`Formato: ${description ?? lengthText(scheme)}.`, scheme.example);
}

/** Mensaje cuando el valor no cumple el esquema (patrón o longitud). */
export function schemeFailureText(scheme: SchemeFormat): string {
  if (scheme.formatHint !== null) return withExample(`El formato no es válido. ${endWithPeriod(scheme.formatHint)}`, scheme.example);
  const description = describeScheme(scheme);
  return withExample(
    description === null ? `Revisa el formato de ${scheme.name}.` : `El formato no es válido: se esperan ${description}, sin puntos ni guiones.`,
    scheme.example,
  );
}

const REQUIRED: Readonly<Record<FieldKind, string>> = {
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
  postalCode: 'Escribe el código postal.',
  addressCity: 'Escribe la ciudad.',
  addressRegion: 'Escribe la región.',
  // UX pide «Elige el país.» con un selector; el contrato no publica catálogo de países: es un campo de texto con el código ISO.
  addressCountry: 'Elige el país.',
  reference: 'Escribe la referencia.',
  // Propuesta (UX-MDM-001 §6.3 solo da el de la otra organización y «Escribe el {…}.» de la referencia).
  relationshipKind: 'Elige el tipo de relación.',
  otherParty: 'Elige la otra organización.',
  systemCode: 'Escribe el sistema.',
  systemInstance: 'Escribe la instancia.',
  externalObjectType: 'Escribe el tipo de objeto.',
  externalKey: 'Escribe la clave.',
  tenantName: 'Escribe el nombre del inquilino.',
  organization: 'Elige la organización.',
};

const TOO_LONG: Readonly<Partial<Record<FieldKind, string>>> = {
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
};

/** Formato fijo de cada campo que lo tiene (UX-MDM-001 §6.3; lugar y país, propuesta). */
const FORMAT: Readonly<Partial<Record<FieldKind, string>>> = {
  taxEstablishmentCode: 'El anexo tiene 4 dígitos, por ejemplo 0001.',
  geoPlace: 'El lugar elegido no es válido: vuelve a elegirlo de la lista.',
  addressCountry: 'Elige el país.',
};

function beforeMessage(kind: FieldKind, from: string): string {
  const date = formatCivilDate(from);
  if (kind === 'expireDate') return `La fecha de vencimiento no puede ser anterior al ${date}.`;
  if (kind === 'terminationDate') return `La fecha de término no puede ser anterior al ${date}.`;
  return `La fecha de fin no puede ser anterior a la de inicio (${date}).`;
}

function overlapMessage(issue: Extract<FieldIssue, { kind: 'overlap' }>, roleNames: RoleNames): string {
  const until = issue.validTo === null ? 'sin fin' : formatCivilDate(issue.validTo);
  return `Se cruza con el rol ${roleNames[issue.roleTypeCode] ?? issue.roleTypeCode} del ${formatCivilDate(issue.validFrom)} al ${until}.`;
}

const DATE_FORMAT = 'Escribe la fecha como dd/mm/aaaa, por ejemplo 24/10/2026.';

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
      return `La fecha de término debe estar entre el ${formatCivilDate(issue.from)} y el ${formatCivilDate(issue.to)}.`;
    case 'overlap':
      return overlapMessage(issue, roleNames);
    case 'same_party':
      return `Elige una organización distinta de ${issue.code}.`;
  }
}

function plainMessage(kind: FieldKind, issue: PlainIssue): string {
  switch (issue.kind) {
    case 'required':
      return REQUIRED[kind];
    case 'too_long':
      return TOO_LONG[kind] ?? 'El texto es demasiado largo.';
    case 'check_digit':
      return 'El RUC no es válido: revisa el último dígito.';
    case 'date_invalid':
      return DATE_FORMAT;
    case 'format':
      return FORMAT[kind] ?? 'Revisa el formato.';
    case 'taken':
      return 'Ya usaste este código en esta organización.';
  }
}

/** Texto del problema de un campo. */
export function fieldMessage(kind: FieldKind, issue: FieldIssue, roleNames: RoleNames = {}): string {
  return isDated(issue) ? datedMessage(kind, issue, roleNames) : plainMessage(kind, issue);
}
