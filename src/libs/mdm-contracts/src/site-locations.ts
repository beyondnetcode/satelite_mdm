import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import { absentAs, absentAsNull, array, boolean, civilDate, failure, instant, integer, object, oneOf, success, text, uuid, type Parser } from './parse.ts';
import { auditShape, catalogCode, countryCode, parseAddressGeoPlace, partyCode, type AddressGeoPlace, type Audit } from './party.ts';
import type { EndValidityRequest, ReasonRequest } from './requests.ts';

/**
 * Ubicaciones del tenant (API-MDM-007, ADR-MDM-003): un sitio físico concreto, que se registra una vez y usan varios. Se llama
 * `SiteLocation` porque `PartyLocation` ya nombra otra cosa: el país y el lugar propios de un socio (D-1057).
 */

export const SITE_LOCATION_STATUSES = ['Active', 'Inactive'] as const;
export type SiteLocationStatus = (typeof SITE_LOCATION_STATUSES)[number];

/** Con cuánto detalle señala el punto el sitio, del más fino al más grueso. */
export const LOCATION_PRECISIONS = ['Exact', 'Address', 'Locality', 'Area'] as const;
export type LocationPrecision = (typeof LOCATION_PRECISIONS)[number];

export const GEO_POINT_SOURCES = ['Manual', 'Device', 'Imported', 'Geocoded'] as const;
export type GeoPointSource = (typeof GEO_POINT_SOURCES)[number];

/** `GLN` de GS1; `ERP`, el código que le da un sistema externo; `INTERNAL`, un código propio distinto del de MDM. */
export const LOCATION_SCHEMES = ['GLN', 'ERP', 'INTERNAL'] as const;
export type LocationScheme = (typeof LOCATION_SCHEMES)[number];

export const DUPLICATE_REASONS = ['NAME', 'ADDRESS', 'POINT'] as const;
export type DuplicateReason = (typeof DUPLICATE_REASONS)[number];

export const SITE_LOCATION_NAME_MAX = 200;
export const LOCATION_IDENTIFIER_MAX = 50;
export const SITE_LOCATION_PAGE_SIZE = 50;

/** Trece dígitos; el último verifica: suma con pesos 1 y 3 alternados, módulo 10. */
export function isValidGln(value: string): boolean {
  return /^[0-9]{13}$/.test(value) && Array.from(value).reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0) % 10 === 0;
}

/** Lo mínimo para nombrar una ubicación donde se usa. */
export interface SiteLocationRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** Las líneas de la dirección. El país y el lugar son los de la ubicación. */
export interface SiteLocationAddress {
  readonly line1: string;
  readonly line2: string | null;
  readonly localityText: string | null;
  readonly administrativeAreaText: string | null;
  readonly postalCode: string | null;
  readonly reference: string | null;
  /** Escrita como en su país; solo lectura. */
  readonly formattedLines: readonly string[];
}

export type SiteLocationAddressInput = Omit<SiteLocationAddress, 'formattedLines'>;

/** Con qué licencia se guarda un punto geocodificado y qué texto hay que mostrar con él (ADR-MDM-004). */
export interface PointLicense {
  readonly sourceCode: string;
  readonly authority: string;
  readonly name: string;
  readonly url: string | null;
  readonly attributionText: string | null;
}

/** Punto en WGS 84. */
export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
  readonly elevationMeters: number | null;
  readonly precision: LocationPrecision;
  readonly source: GeoPointSource;
  /** Solo en `Geocoded`, y ahí siempre: el código de su fuente. */
  readonly sourceCode: string | null;
  /** La de esa fuente; solo lectura. */
  readonly license: PointLicense | null;
  readonly capturedAt: string;
}

/** Sin `capturedAt`, el servidor pone el momento de la escritura. */
export interface GeoPointInput extends Omit<GeoPoint, 'capturedAt' | 'license'> {
  readonly capturedAt: string | null;
}

export interface SiteLocationIdentifier {
  readonly identifierId: string;
  readonly scheme: LocationScheme;
  readonly value: string;
  /** Solo en `ERP`: de qué sistema es el código. */
  readonly externalSystemId: string | null;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly isCurrent: boolean;
}

export interface SiteLocation extends Audit {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly locationTypeCode: string;
  readonly countryCode: string;
  readonly status: SiteLocationStatus;
  readonly version: number;
  readonly geoPlaceId: string | null;
  readonly geoPlace: AddressGeoPlace | null;
  readonly address: SiteLocationAddress | null;
  readonly point: GeoPoint | null;
  readonly parentLocationId: string | null;
  readonly parent: SiteLocationRef | null;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** Activa y vigente hoy: admite usos nuevos. */
  readonly isUsable: boolean;
  readonly identifiers: readonly SiteLocationIdentifier[];
}

/** LO-04: reemplaza los datos. El país no cambia y una dirección no se quita. */
export interface SiteLocationInput {
  readonly name: string;
  readonly locationTypeCode: string;
  readonly countryCode: string;
  readonly geoPlaceId: string | null;
  readonly address: SiteLocationAddressInput | null;
  readonly point: GeoPointInput | null;
  readonly parentLocationId: string | null;
  /** Por defecto, hoy. */
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** LO-02. */
export interface RegisterSiteLocationRequest extends SiteLocationInput {
  readonly code: string;
}

/** LO-07. */
export interface AddLocationIdentifierRequest {
  readonly scheme: LocationScheme;
  readonly value: string;
  readonly externalSystemId: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** LO-01: exige al menos un filtro (`422` `validation.filter_required`). `identifier` busca el código exacto. */
export interface SiteLocationQuery {
  readonly search: string | null;
  readonly locationTypeCode: string | null;
  readonly countryCode: string | null;
  readonly geoPlaceId: string | null;
  readonly status: SiteLocationStatus | null;
  readonly identifier: { readonly scheme: LocationScheme; readonly value: string } | null;
  readonly limit: number;
  readonly cursor: string | null;
}

export interface SiteLocationPage {
  readonly items: readonly SiteLocation[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** LO-09: quién la usa: las sedes de los socios y sus lugares de llenado (0.6.0). */
export interface SiteLocationUse {
  readonly kind: 'ESTABLISHMENT' | 'FILLING_SITE';
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly partyId: string;
  readonly partyCode: string;
  readonly partyLegalName: string;
}

/** LO-10: el nombre, la primera línea con su lugar o el punto. Al menos uno. */
export interface SimilarLocationQuery {
  readonly countryCode: string;
  readonly name: string | null;
  readonly geoPlaceId: string | null;
  readonly line1: string | null;
  readonly point: { readonly latitude: number; readonly longitude: number } | null;
  readonly excludeId: string | null;
}

export interface SimilarLocation {
  readonly location: SiteLocation;
  readonly matchedBy: readonly DuplicateReason[];
}

/** LO-10: como mucho diez, las que más se parecen. */
export interface SimilarLocations {
  readonly items: readonly SimilarLocation[];
  /** Hay más que no vienen. */
  readonly hasMore: boolean;
}

export interface SiteLocationType {
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
}

export interface LocationIdentifierRef {
  readonly locationId: string;
  readonly identifierId: string;
}

const name200 = text({ min: 1, max: SITE_LOCATION_NAME_MAX });
const items = <T extends object>(parser: Parser<T>): Parser<{ readonly items: readonly T[] }> => object<{ readonly items: readonly T[] }>({ items: array(parser) });

function between(min: number, max: number): Parser<number> {
  return (input, path) =>
    typeof input === 'number' && Number.isFinite(input) && input >= min && input <= max ? success(input) : failure(path, `número de ${String(min)} a ${String(max)}`);
}

/** LO-12: la dirección para la que se pide un punto. Ni la segunda línea ni la referencia hacen falta. */
export interface PointProposalRequest {
  readonly countryCode: string;
  readonly geoPlaceId: string | null;
  readonly address: Omit<SiteLocationAddressInput, 'line2' | 'reference'>;
}

/** Un punto propuesto. No está guardado: lo elige una persona. */
export interface PointProposal {
  readonly latitude: number;
  readonly longitude: number;
  readonly precision: LocationPrecision;
  readonly label: string;
  /** Cuánto coincide con lo escrito, de 0 a 1. */
  readonly confidence: number | null;
  /** Calculado entre dos números vecinos. */
  readonly isEstimated: boolean;
}

export interface PointProposals {
  readonly items: readonly PointProposal[];
  readonly license: PointLicense;
}

export const parseSiteLocationRef: Parser<SiteLocationRef> = object<SiteLocationRef>({ id: uuid, code: partyCode, name: name200 });

const parseSiteLocationAddress: Parser<SiteLocationAddress> = object<SiteLocationAddress>({
  line1: name200,
  line2: absentAsNull(text({ max: 200 })),
  localityText: absentAsNull(text({ max: 100 })),
  administrativeAreaText: absentAsNull(text({ max: 100 })),
  postalCode: absentAsNull(text({ max: 20 })),
  reference: absentAsNull(text({ max: 200 })),
  formattedLines: absentAs(array(text({ min: 1, max: 700 }), 5), []),
});

const parsePointLicense: Parser<PointLicense> = object<PointLicense>({
  sourceCode: text({ min: 1, max: 20 }),
  authority: name200,
  name: name200,
  url: absentAsNull(text({ max: 500 })),
  attributionText: absentAsNull(text({ max: 500 })),
});

export const parsePointProposals: Parser<PointProposals> = object<PointProposals>({
  items: array(
    object<PointProposal>({
      latitude: between(-90, 90),
      longitude: between(-180, 180),
      precision: oneOf(LOCATION_PRECISIONS),
      label: text({ max: 200 }),
      confidence: absentAsNull(between(0, 1)),
      isEstimated: boolean,
    }),
  ),
  license: parsePointLicense,
});

const parseGeoPoint: Parser<GeoPoint> = object<GeoPoint>({
  latitude: between(-90, 90),
  longitude: between(-180, 180),
  elevationMeters: absentAsNull(between(-500, 9000)),
  precision: oneOf(LOCATION_PRECISIONS),
  source: oneOf(GEO_POINT_SOURCES),
  sourceCode: absentAsNull(text({ min: 1, max: 20 })),
  license: absentAsNull(parsePointLicense),
  capturedAt: instant,
});

const parseSiteLocationIdentifier: Parser<SiteLocationIdentifier> = object<SiteLocationIdentifier>({
  identifierId: uuid,
  scheme: oneOf(LOCATION_SCHEMES),
  value: text({ min: 1, max: LOCATION_IDENTIFIER_MAX }),
  externalSystemId: absentAsNull(uuid),
  validFrom: civilDate,
  validTo: absentAsNull(civilDate),
  isCurrent: boolean,
});

export const parseSiteLocation: Parser<SiteLocation> = object<SiteLocation>({
  ...auditShape,
  updatedAt: absentAsNull(auditShape.updatedAt),
  updatedBy: absentAsNull(auditShape.updatedBy),
  id: uuid,
  code: partyCode,
  name: name200,
  locationTypeCode: catalogCode,
  countryCode,
  status: oneOf(SITE_LOCATION_STATUSES),
  version: integer(1),
  geoPlaceId: absentAsNull(uuid),
  geoPlace: absentAsNull(parseAddressGeoPlace),
  address: absentAsNull(parseSiteLocationAddress),
  point: absentAsNull(parseGeoPoint),
  parentLocationId: absentAsNull(uuid),
  parent: absentAsNull(parseSiteLocationRef),
  validFrom: civilDate,
  validTo: absentAsNull(civilDate),
  isUsable: boolean,
  identifiers: array(parseSiteLocationIdentifier),
});

export const parseSiteLocationPage: Parser<SiteLocationPage> = object<SiteLocationPage>({
  items: array(parseSiteLocation),
  nextCursor: absentAsNull(text({ min: 1, max: 1000 })),
  hasMore: boolean,
});

export const parseSiteLocationUses = items(
  object<SiteLocationUse>({
    kind: oneOf(['ESTABLISHMENT', 'FILLING_SITE']),
    id: uuid,
    code: partyCode,
    name: name200,
    isActive: boolean,
    partyId: uuid,
    partyCode,
    partyLegalName: name200,
  }),
);

export const parseSimilarLocations = object<SimilarLocations>({
  items: array(object<SimilarLocation>({ location: parseSiteLocation, matchedBy: array(oneOf(DUPLICATE_REASONS)) })),
  hasMore: boolean,
});

export const parseSiteLocationTypes = items(object<SiteLocationType>({ code: catalogCode, name: name200, isActive: boolean }));

/** Leer es de quien lee socios; escribir, de quien mantiene sus establecimientos (los permisos de Organización). */
export interface SiteLocationGateway {
  /** LO-01. */
  listSiteLocations(query: SiteLocationQuery, options?: ReadOptions): Promise<SiteLocationPage>;
  /** LO-02. */
  registerSiteLocation(request: RegisterSiteLocationRequest): Promise<CreatedResponse>;
  /** LO-03. */
  getSiteLocation(locationId: string, options?: ReadOptions): Promise<SiteLocation>;
  /** LO-04: corrige el sitio para todos los que lo usan. */
  changeSiteLocation(locationId: string, request: SiteLocationInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** LO-05: no admite usos nuevos y conserva los que tiene. */
  deactivateSiteLocation(locationId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** LO-06. */
  activateSiteLocation(locationId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** LO-07. */
  addSiteLocationIdentifier(locationId: string, request: AddLocationIdentifierRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  /** LO-08. */
  endSiteLocationIdentifier(ref: LocationIdentifierRef, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** LO-09. */
  listSiteLocationUses(locationId: string, options?: ReadOptions): Promise<{ readonly items: readonly SiteLocationUse[] }>;
  /** LO-10: avisa, nunca fusiona. */
  findSimilarSiteLocations(query: SimilarLocationQuery, options?: ReadOptions): Promise<SimilarLocations>;
  /** LO-11: los activos. */
  listSiteLocationTypes(options?: ReadOptions): Promise<{ readonly items: readonly SiteLocationType[] }>;
  /** LO-12: pregunta al geocodificador y no guarda nada. Cada consulta se paga: se hace solo cuando la persona la pide. */
  proposeSiteLocationPoints(request: PointProposalRequest): Promise<PointProposals>;
}
