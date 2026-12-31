import { parsePartyBusinessUnit, type PartyBusinessUnit } from './business-units.ts';
import { absentAs, absentAsNull, array, boolean, civilDate, instant, integer, isRecord, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import {
  ESTABLISHMENT_PURPOSE_CODES,
  MAX_PAGE_SIZE,
  PARTY_STATUSES,
  PARTY_TYPES,
  ROLE_STATUSES,
  type EstablishmentPurposeCode,
  type PartyStatus,
  type PartyType,
  type RoleStatus,
} from './vocabulary.ts';

/** Lecturas de Party (API-MDM-002 §5.2, `PartySummary`, `Party`, `PartyIdentifier`, `PartyRole`, `Establishment`). */

export interface PartyIdentifier {
  readonly identifierId: string;
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
  readonly isPrimary: boolean;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** Vigente hoy (en la zona horaria del tenant, G-731). */
  readonly isCurrent: boolean;
  /** Campos que la vista mínima omitió (ADR-0293 D8); solo con un portador `act`, nunca en la interfaz web. */
  readonly redactedFields?: readonly string[];
}

export interface PartyRole {
  readonly roleId: string;
  readonly roleTypeCode: string;
  readonly status: RoleStatus;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** `Active` y dentro de su vigencia hoy: la vigencia manda sobre el estado. */
  readonly isCurrent: boolean;
  /**
   * Empresa del grupo para la que vale el rol (0.33.0, D-074), o `null` si vale para todo el tenant. Un servidor que aún no lo
   * emite se lee como `null`.
   */
  readonly companyPartyId: string | null;
  /** Código y razón social de esa empresa, para no pedir su ficha; `null` si el rol vale para todo el tenant. */
  readonly companyParty: RoleCompany | null;
}

/** Cómo se nombra la empresa de un rol. */
export interface RoleCompany {
  readonly code: string;
  readonly legalName: string;
}

/**
 * Clasificación del socio de negocio (0.33.0, D-074): lo que ES, con vigencia (forma jurídica, sector, entidad pública). No es
 * un rol. Como mucho una vigente por esquema (`INV-PTY-35`).
 */
export interface PartyClassification {
  readonly classificationId: string;
  readonly schemeCode: string;
  readonly value: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly isCurrent: boolean;
}

/** Propósito de la dirección de un establecimiento; `isDefault`, el que se propone para ese uso (como mucho uno por propósito). */
export interface EstablishmentPurpose {
  readonly purposeCode: EstablishmentPurposeCode;
  readonly isDefault: boolean;
}

/** Vista mínima del lugar de geografía al que enlaza una dirección (API-MDM-002 0.5.0 §5.5; solo lectura). */
export interface AddressGeoPlace {
  readonly id: string;
  readonly officialName: string;
  readonly canonicalCode: { readonly schemeCode: string; readonly value: string };
}

/**
 * Dirección en lectura. Desde 0.5.0 (D-074) `geoPlaceId` y `geoPlace` enlazan con la geografía (`null` en las sedes
 * anteriores) y `ubigeo`, `department`, `province` y `district` son lectura derivada del lugar.
 */
export interface Address {
  readonly line1: string;
  readonly line2: string | null;
  readonly geoPlaceId: string | null;
  readonly geoPlace: AddressGeoPlace | null;
  /** Derivado del lugar (código `UBIGEO-INEI`); obsoleto como entrada. */
  readonly ubigeo: string | null;
  readonly department: string | null;
  readonly province: string | null;
  readonly district: string | null;
  readonly postalCode: string | null;
  readonly countryCode: string;
  readonly reference: string | null;
  /** Ciudad y región en texto libre (0.34.0): solo en un país sin niveles cargados; con lugar, `null`. */
  readonly localityText: string | null;
  readonly administrativeAreaText: string | null;
  /** La dirección escrita como en su país (0.34.0, AddressFormat); vacía si el servidor no la calcula. Solo lectura. */
  readonly formattedLines: readonly string[];
}

/**
 * Dirección en entrada (P-18, P-19): `geoPlaceId` opcional; `geoPlace` no se envía; los textos son obsoletos y solo
 * se admiten sin `geoPlaceId` (países sin escalera o sedes anteriores).
 */
export interface AddressInput extends Omit<Address, 'geoPlaceId' | 'geoPlace' | 'formattedLines' | 'localityText' | 'administrativeAreaText'> {
  readonly geoPlaceId?: string | null;
  readonly localityText?: string | null;
  readonly administrativeAreaText?: string | null;
}

/** Cómo se nombra la ubicación de un establecimiento. */
export interface EstablishmentLocation {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface Establishment {
  readonly id: string;
  readonly partyId: string;
  readonly code: string;
  readonly kindCode: string;
  readonly name: string;
  readonly taxEstablishmentCode: string | null;
  readonly isPrincipal: boolean;
  /** Un establecimiento cerrado se publica con `false`. */
  readonly isActive: boolean;
  readonly isClosed: boolean;
  readonly closedAt: string | null;
  readonly closedBy: string | null;
  /** La suya o, con `locationId`, la de la ubicación. */
  readonly address: Address;
  /** Ubicación registrada que usa (0.35.0, ADR-MDM-003), o `null` si su dirección es propia o el servidor aún no la emite. */
  readonly locationId: string | null;
  readonly location: EstablishmentLocation | null;
  /** Para qué sirve su dirección (0.33.0, D-074); vacío si no se ha dicho o si el servidor aún no lo emite. */
  readonly purposes: readonly EstablishmentPurpose[];
  /** Campos que la vista mínima omitió (ADR-0293 D8); solo con un portador `act`, nunca en la interfaz web. */
  readonly redactedFields?: readonly string[];
}

/**
 * Un nivel de la ruta territorial de la ubicación de la organización (D-1057): del nivel 1 al del lugar, de arriba
 * abajo y sin el país. `code` es el código canónico del lugar (en Perú, el ubigeo del INEI).
 */
export interface PartyLocationStep {
  readonly placeId: string;
  readonly level: number;
  readonly code: string;
  readonly name: string;
}

/**
 * Ubicación propia de la organización (D-1057): país y lugar territorial, SIN líneas de dirección (las direcciones
 * viven en los establecimientos). `placeId` es `null` en un país sin escalera territorial; entonces `path` va vacío.
 * Con lugar, el último paso de `path` es el propio lugar.
 */
export interface PartyLocation {
  readonly countryCode: string;
  readonly countryName: string;
  readonly placeId: string | null;
  readonly path: readonly PartyLocationStep[];
}

export interface Audit {
  readonly createdAt: string;
  readonly createdBy: string;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

export interface Party extends Audit {
  readonly id: string;
  readonly type: PartyType;
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly status: PartyStatus;
  /** Versión del agregado: es su `ETag` y la que exige `If-Match` en toda escritura sobre la Party y sus partes. */
  readonly version: number;
  readonly identifiers: readonly PartyIdentifier[];
  readonly roles: readonly PartyRole[];
  readonly establishments: readonly Establishment[];
  /**
   * Unidades de negocio de la empresa del grupo (PROP-MDM-006 §5.1, aditivo en P-03): todas, también las terminadas, con la
   * forma de BU-01 evaluada hoy. Un servidor que aún no lo emite se lee como lista vacía.
   */
  readonly businessUnits: readonly PartyBusinessUnit[];
  /** Ubicación propia (D-1057), o `null` si no la tiene. Un servidor que aún no la emite se lee como `null`. */
  readonly location: PartyLocation | null;
  /** Clasificaciones (0.33.0, D-074), también las terminadas. Un servidor que aún no las emite se lee como lista vacía. */
  readonly classifications: readonly PartyClassification[];
  /** Campos que la vista mínima omitió (ADR-0293 D8); solo con un portador `act`, nunca en la interfaz web. */
  readonly redactedFields?: readonly string[];
}

export interface PartySummary {
  readonly id: string;
  readonly type: PartyType;
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly status: PartyStatus;
  readonly primaryIdentifier: PartyIdentifier | null;
  readonly currentRoleTypeCodes: readonly string[];
  readonly version: number;
  readonly updatedAt: string | null;
  /** Solo con `include=roles` (P-01, 0.3.0): todos los roles, en cualquier estado, con `isCurrent` evaluado en `asOf`. */
  readonly roles?: readonly PartyRole[];
  /** Campos que la vista mínima omitió (ADR-0293 D8); solo con un portador `act`, nunca en la interfaz web. */
  readonly redactedFields?: readonly string[];
}

export interface PageInfo {
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
  readonly totalPages: number;
}

export interface PartyPage extends PageInfo {
  readonly items: readonly PartySummary[];
}

/** P-01 por cursor (API-MDM-002 §4, ADR-0261 D5): sin total; `hasMore` y `nextCursor` dicen si hay otra página. */
export interface PartyCursorPage {
  readonly items: readonly PartySummary[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Tope de `limit` de P-01 por cursor (ADR-0261 D4). */
export const PARTY_CURSOR_LIMIT_MAX = 200;

// Analizadores: la forma exacta del OpenAPI (longitudes, patrones y enumeraciones).

export const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
export const CATALOG_CODE_PATTERN = /^[A-Z0-9_-]+$/;

export const countryCode = text({ min: 2, max: 2, pattern: COUNTRY_CODE_PATTERN });
export const catalogCode = text({ min: 1, max: 50, pattern: CATALOG_CODE_PATTERN });
export const partyCode = text({ min: 1, max: 100 });
export const actor = text({ max: 200 });
export const version = integer(1);
const name200 = text({ max: 200 });
const optionalText = (max: number) => nullable(text({ max }));

/** `redactedFields` (ADR-0293 D8): si llega, se valida y se conserva; si no, no se inventa. */
function withRedactedFields<T extends object>(parser: Parser<T>): Parser<T> {
  return (input, path) => {
    const result = parser(input, path);
    if (!result.ok || !isRecord(input) || input.redactedFields === undefined) return result;
    const fields = array(text({ min: 1, max: 100 }))(input.redactedFields, `${path}.redactedFields`);
    return fields.ok ? { ok: true, value: { ...result.value, redactedFields: fields.value } } : fields;
  };
}

export const parsePartyIdentifier: Parser<PartyIdentifier> = withRedactedFields(object<PartyIdentifier>({
  identifierId: uuid,
  countryCode,
  schemeCode: catalogCode,
  value: text({ min: 1, max: 50 }),
  isPrimary: boolean,
  validFrom: civilDate,
  validTo: nullable(civilDate),
  isCurrent: boolean,
}));

export const parsePartyRole: Parser<PartyRole> = object<PartyRole>({
  roleId: uuid,
  roleTypeCode: catalogCode,
  status: oneOf(ROLE_STATUSES),
  validFrom: civilDate,
  validTo: nullable(civilDate),
  isCurrent: boolean,
  // 0.33.0, lector tolerante: sin ámbito, el rol vale para todo el tenant.
  companyPartyId: absentAsNull(uuid),
  companyParty: absentAsNull(object<RoleCompany>({ code: partyCode, legalName: text({ min: 1, max: 200 }) })),
});

export const parsePartyClassification: Parser<PartyClassification> = object<PartyClassification>({
  classificationId: uuid,
  schemeCode: catalogCode,
  value: catalogCode,
  validFrom: civilDate,
  validTo: nullable(civilDate),
  isCurrent: boolean,
});

export const parseEstablishmentPurpose: Parser<EstablishmentPurpose> = object<EstablishmentPurpose>({
  purposeCode: oneOf(ESTABLISHMENT_PURPOSE_CODES),
  isDefault: boolean,
});

export const parseAddressGeoPlace: Parser<AddressGeoPlace> = object<AddressGeoPlace>({
  id: uuid,
  officialName: text({ min: 1, max: 200 }),
  canonicalCode: object<AddressGeoPlace['canonicalCode']>({ schemeCode: catalogCode, value: text({ min: 1, max: 50 }) }),
});

export const parseAddress: Parser<Address> = object<Address>({
  line1: text({ min: 1, max: 200 }),
  line2: optionalText(200),
  geoPlaceId: nullable(uuid),
  geoPlace: nullable(parseAddressGeoPlace),
  ubigeo: nullable(text({ pattern: /^[0-9]{6}$/ })),
  department: optionalText(100),
  province: optionalText(100),
  district: optionalText(100),
  postalCode: optionalText(20),
  countryCode,
  reference: optionalText(200),
  // Un servidor anterior a 0.34.0 no las emite.
  localityText: absentAs(optionalText(100), null),
  administrativeAreaText: absentAs(optionalText(100), null),
  formattedLines: absentAs(array(text({ min: 1, max: 700 }), 5), []),
});

export const parseEstablishment: Parser<Establishment> = withRedactedFields(object<Establishment>({
  id: uuid,
  partyId: uuid,
  code: partyCode,
  kindCode: catalogCode,
  name: name200,
  taxEstablishmentCode: nullable(text({ pattern: /^[0-9]{4}$/ })),
  isPrincipal: boolean,
  isActive: boolean,
  isClosed: boolean,
  closedAt: nullable(instant),
  closedBy: nullable(actor),
  address: parseAddress,
  locationId: absentAsNull(uuid),
  location: absentAsNull(object<EstablishmentLocation>({ id: uuid, code: partyCode, name: name200 })),
  purposes: absentAs(array(parseEstablishmentPurpose, ESTABLISHMENT_PURPOSE_CODES.length), []),
}));

export const parsePartyLocationStep: Parser<PartyLocationStep> = object<PartyLocationStep>({
  placeId: uuid,
  level: integer(1),
  code: text({ min: 1, max: 50 }),
  name: text({ min: 1, max: 200 }),
});

const parseLocationFields = object<PartyLocation>({
  countryCode,
  countryName: text({ min: 1, max: 200 }),
  placeId: nullable(uuid),
  path: array(parsePartyLocationStep, 10),
});

/**
 * Ubicación (D-1057). Además de la forma: sin lugar, la ruta va vacía; con lugar, la ruta termina en él y sus niveles
 * bajan de uno en uno desde el 1.
 */
export const parsePartyLocation: Parser<PartyLocation> = (input, path) => {
  const result = parseLocationFields(input, path);
  if (!result.ok) return result;
  const { placeId, path: steps } = result.value;
  if (placeId === null) return steps.length === 0 ? result : { ok: false, path: `${path}.path`, expected: 'ruta vacía sin lugar' };
  if (steps.at(-1)?.placeId !== placeId) return { ok: false, path: `${path}.path`, expected: 'ruta que termina en placeId' };
  const broken = steps.findIndex((step, index) => step.level !== index + 1);
  return broken === -1 ? result : { ok: false, path: `${path}.path[${broken}].level`, expected: `nivel ${broken + 1}` };
};

export const auditShape = {
  createdAt: instant,
  createdBy: actor,
  updatedAt: nullable(instant),
  updatedBy: nullable(actor),
} as const;

const parsePartyFields = withRedactedFields(object<Party>({
  ...auditShape,
  id: uuid,
  type: oneOf(PARTY_TYPES),
  code: partyCode,
  legalName: text({ min: 1, max: 200 }),
  tradeName: optionalText(200),
  status: oneOf(PARTY_STATUSES),
  version,
  identifiers: array(parsePartyIdentifier),
  roles: array(parsePartyRole),
  establishments: array(parseEstablishment),
  businessUnits: absentAs(array(parsePartyBusinessUnit), []),
  location: absentAsNull(parsePartyLocation),
  classifications: absentAs(array(parsePartyClassification), []),
}));

/** La ficha (P-03). Además de la forma, comprueba que cada establecimiento y cada unidad de negocio sean de esta Party. */
export const parseParty: Parser<Party> = (input, path) => {
  const result = parsePartyFields(input, path);
  if (!result.ok) return result;
  const foreign = result.value.establishments.findIndex((establishment) => establishment.partyId !== result.value.id);
  if (foreign !== -1) return { ok: false, path: `${path}.establishments[${foreign}].partyId`, expected: 'el id de la Party' };
  const foreignUnit = result.value.businessUnits.findIndex((unit) => unit.partyId !== result.value.id);
  return foreignUnit === -1 ? result : { ok: false, path: `${path}.businessUnits[${foreignUnit}].partyId`, expected: 'el id de la Party' };
};

const parseSummaryFields = withRedactedFields(object<Omit<PartySummary, 'roles'>>({
  id: uuid,
  type: oneOf(PARTY_TYPES),
  code: partyCode,
  legalName: text({ min: 1, max: 200 }),
  tradeName: optionalText(200),
  status: oneOf(PARTY_STATUSES),
  primaryIdentifier: nullable(parsePartyIdentifier),
  currentRoleTypeCodes: array(catalogCode),
  version,
  updatedAt: nullable(instant),
}));

/** Resumen de P-01. `roles` solo viaja con `include=roles`: si llega, se valida; si no, no se inventa. */
export const parsePartySummary: Parser<PartySummary> = (input, path) => {
  const fields = parseSummaryFields(input, path);
  if (!fields.ok || !isRecord(input) || input.roles === undefined) return fields;
  const roles = array(parsePartyRole)(input.roles, `${path}.roles`);
  return roles.ok ? { ok: true, value: { ...fields.value, roles: roles.value } } : roles;
};

export const pageInfoShape = {
  page: integer(1),
  pageSize: integer(1, MAX_PAGE_SIZE),
  totalCount: integer(0),
  totalPages: integer(0),
} as const;

/** Una página de P-01. Además de la forma, que no traiga más elementos que su tamaño de página. */
export function pageOf<T extends PageInfo & { readonly items: readonly unknown[] }>(parser: Parser<T>): Parser<T> {
  return (input, path) => {
    const result = parser(input, path);
    if (!result.ok) return result;
    return result.value.items.length <= result.value.pageSize ? result : { ok: false, path: `${path}.items`, expected: 'no más elementos que pageSize' };
  };
}

export const parsePartyPage: Parser<PartyPage> = pageOf(object<PartyPage>({ ...pageInfoShape, items: array(parsePartySummary) }));

/** Página de P-01 por cursor: `hasMore` si y solo si hay `nextCursor`. */
export const parsePartyCursorPage: Parser<PartyCursorPage> = (input, path) => {
  const result = object<PartyCursorPage>({ items: array(parsePartySummary, PARTY_CURSOR_LIMIT_MAX), nextCursor: nullable(text({ min: 1, max: 500 })), hasMore: boolean })(input, path);
  if (!result.ok) return result;
  return result.value.hasMore === (result.value.nextCursor !== null) ? result : { ok: false, path: `${path}.nextCursor`, expected: 'cursor presente si y solo si hasMore' };
};
