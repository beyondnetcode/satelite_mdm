import type { CodeRef, CorrespondenceKind, GeoPrecision, PlaceStatus, PlaceType, PrefixRule, Redistribution, SiteKind, TerritorialSchemaInput, TradeFunction, TradeLocationOrigin, UneceStatus } from './geography.ts';
import type { SortOrder } from './vocabulary.ts';

/**
 * Consultas y cuerpos de escritura de la geografía (API-MDM-003 §4 y §5). Como en Party, lo opcional es `null`
 * explícito: el cliente HTTP omite el parámetro y las claves de caché son estables.
 */

export const PLACE_SORT_FIELDS = ['name', 'path', 'updatedAt'] as const;
export type PlaceSortField = (typeof PLACE_SORT_FIELDS)[number];

/** PL-01 (§4.1). */
export interface PlaceQuery {
  /** Texto de 2 a 100 caracteres; se normaliza sin tildes ni mayúsculas en el servidor. */
  readonly name: string | null;
  readonly nameMatch: 'prefix' | 'contains';
  /** Con `code`: código exacto de ese esquema. Sin él, `code` busca en todos. */
  readonly scheme: string | null;
  readonly code: string | null;
  readonly pathPrefix: string | null;
  /** Hijos directos. */
  readonly parentId: string | null;
  readonly countryCode: string | null;
  readonly type: PlaceType | null;
  /** Orden en la escalera; solo con `countryCode`. */
  readonly level: number | null;
  /** Ausente: `Active` e `Inactive`. */
  readonly statuses: readonly PlaceStatus[] | null;
  readonly usableForAddresses: boolean;
  /** Catálogo tal como era ese día. */
  readonly asOf: string | null;
  readonly sortBy: PlaceSortField;
  readonly sortOrder: SortOrder;
  readonly page: number;
  readonly pageSize: number;
}

/** Consulta vacía: cada pantalla cambia solo lo que filtra. */
export const EMPTY_PLACE_QUERY: PlaceQuery = {
  name: null,
  nameMatch: 'prefix',
  scheme: null,
  code: null,
  pathPrefix: null,
  parentId: null,
  countryCode: null,
  type: null,
  level: null,
  statuses: null,
  usableForAddresses: false,
  asOf: null,
  sortBy: 'name',
  sortOrder: 'asc',
  page: 1,
  pageSize: 20,
};

/**
 * PL-01 por cursor (§4.4, ADR-0261): los mismos filtros que `PlaceQuery`, sin `page` ni `pageSize`. `limit` de 1 a 200 y el
 * `cursor` opaco que devolvió la página anterior (`null` en la primera). Un cursor no se reutiliza con otros filtros.
 */
export interface PlaceCursorQuery extends Omit<PlaceQuery, 'page' | 'pageSize'> {
  readonly limit: number;
  readonly cursor: string | null;
}

/** Consulta por cursor vacía: cada pantalla cambia solo lo que filtra. */
export const EMPTY_PLACE_CURSOR_QUERY: PlaceCursorQuery = {
  name: null,
  nameMatch: 'prefix',
  scheme: null,
  code: null,
  pathPrefix: null,
  parentId: null,
  countryCode: null,
  type: null,
  level: null,
  statuses: null,
  usableForAddresses: false,
  asOf: null,
  sortBy: 'name',
  sortOrder: 'asc',
  limit: 25,
  cursor: null,
};

/** PL-02 (§4.2). */
export interface ResolveQuery {
  readonly scheme: string | null;
  readonly value: string;
  readonly asOf: string | null;
}

/** CO-01. */
export interface CountryFilter {
  readonly status: PlaceStatus | null;
  readonly search: string | null;
}

/** CO-02 (§5.1). */
export interface RegisterCountryRequest {
  readonly alpha2: string;
  readonly alpha3: string;
  readonly numeric: string;
  readonly officialName: string;
  readonly englishName: string | null;
  readonly validFrom: string | null;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
}

/** PL-03 (§5.2). Las localidades se registran manualmente bajo un país o una división. */
export interface RegisterPlaceRequest {
  readonly type: 'AdministrativeDivision' | 'Locality';
  readonly parentId: string;
  /** Nulo para localidades sin UBIGEO propio. */
  readonly canonicalCode: CodeRef | null;
  readonly officialName: string;
  /** Por defecto, `es`. */
  readonly languageCode: string | null;
  /** Por defecto, hoy. */
  readonly validFrom: string | null;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
}

/** PL-05 (§5.4): el motivo es obligatorio. */
export interface CorrectOfficialNameRequest {
  readonly languageCode: string;
  readonly officialName: string;
  readonly reason: string;
}

/** PL-12 (§3.2): corrige un padre mal cargado; el motivo es obligatorio. Solo lugares sin hijos y del mismo país. */
export interface MovePlaceRequest {
  readonly newParentId: string;
  readonly reason: string;
}

/** CD-02 (§5.4). */
export interface AddCodeRequest {
  readonly schemeCode: string;
  readonly value: string;
  readonly validFrom: string | null;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
}

/** CR-01. */
export interface CorrespondenceQuery {
  /** Con `value`: el código en cualquiera de los dos extremos. */
  readonly scheme: string | null;
  readonly value: string | null;
  readonly kind: CorrespondenceKind | null;
  readonly currentOnly: boolean;
  readonly page: number;
  readonly pageSize: number;
}

/** CR-02. */
export interface RegisterCorrespondenceRequest {
  readonly from: CodeRef;
  readonly to: CodeRef;
  readonly kind: CorrespondenceKind;
  readonly validFrom: string | null;
  readonly note: string | null;
  readonly sourceCode: string;
}

/**
 * TL-01. Filtro obligatorio (0.6.0, ADR-0283 D2): `countryCode`, o `unLocode` o `name` de 3 caracteres o más; los demás
 * filtros solos no acotan y el servidor responde `422` `validation.filter_required`.
 */
export interface TradeLocationQuery {
  readonly countryCode: string | null;
  /** Prefijo del UN/LOCODE. */
  readonly unLocode: string | null;
  readonly name: string | null;
  /** Vacía: cualquier función. */
  readonly functions: readonly TradeFunction[];
  readonly uneceStatus: UneceStatus | null;
  readonly usableInTradeDocuments: boolean | null;
  /** 0.6.1 (_propuesta_ RN-CEX-15): no acota por sí solo. */
  readonly origin: TradeLocationOrigin | null;
  readonly includeSites: boolean;
  readonly asOf: string | null;
  /** Solo cursor (0.6.2, ADR-0261): `limit` de 1 a 200 y el `cursor` opaco de la página anterior (`null` en la primera). */
  readonly limit: number;
  readonly cursor: string | null;
}

/** Longitud mínima de `unLocode` o `name` en TL-01 para que acoten (0.6.0). */
export const TRADE_LOCATION_SEARCH_MIN = 3;

/**
 * TL-02 (§5.5; 0.6.0 y 0.6.1): alta **puntual** de un lugar UN/LOCODE con `geo.approve` y motivo; la carga normal es la
 * importación. El padre es una división o el país del mismo país que el UN/LOCODE. Nace con `origin: Manual`.
 */
export interface RegisterTradeLocationRequest {
  readonly unLocode: string;
  readonly officialName: string;
  readonly nameWithoutDiacritics: string | null;
  readonly parentId: string;
  /** Al menos una; `BORDER_CROSSING` no se asigna a mano (`geo.trade_location.function_deprecated`). */
  readonly functions: readonly TradeFunction[];
  readonly uneceStatus: UneceStatus;
  /** Exigida por 0.6.1 para el alta manual. */
  readonly uneceStatusDate: string;
  readonly iataCode: string | null;
  readonly geoReference: GeoReferenceInput | null;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
  /** Obligatorio (0.6.0): por qué se da de alta fuera de la importación. */
  readonly reason: string;
}

/** TL-04 (0.6.0): corrección puntual de funciones, estado UNECE, su fecha e IATA, con `geo.approve` y motivo. */
export interface UpdateTradeAttributesRequest {
  readonly functions: readonly TradeFunction[];
  readonly uneceStatus: UneceStatus;
  readonly uneceStatusDate: string | null;
  readonly iataCode: string | null;
  readonly reason: string;
}

export interface GeoReferenceInput {
  readonly latitude: number;
  readonly longitude: number;
  readonly precision: GeoPrecision;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
}

/** TL-05 (§5.5): el código empieza por el UN/LOCODE del padre (RN-GEO-09). */
export interface RegisterSiteRequest {
  readonly siteCode: string;
  readonly officialName: string;
  readonly siteKind: SiteKind;
  readonly geoReference: GeoReferenceInput | null;
}

/** SC-01. */
export interface CodeSchemeFilter {
  readonly countryCode: string | null;
  readonly appliesTo: PlaceType | null;
  readonly includeInactive: boolean;
}

/** CO-04 (§3.1): el nombre oficial y el nombre en inglés del país; `englishName: null` lo quita. Con la versión del lugar país. */
export interface UpdateCountryRequest {
  readonly officialName: string;
  readonly englishName: string | null;
}

/**
 * `CodeSchemeInput` de SC-04 (§3.9): lo editable de un esquema. El `description` del contrato no viaja: la API construida
 * no lo declara y su cuerpo estricto lo rechazaría (G-1032). El patrón y la regla de prefijo solo cambian si el esquema no
 * tiene códigos, y la longitud máxima solo crece (`409` `geo.scheme.in_use`).
 */
export interface CodeSchemeInput {
  readonly name: string;
  readonly authority: string;
  /** `null`: esquema global. Con valor, un país registrado (`422` `geo.scheme.country_unknown`). */
  readonly countryCode: string | null;
  readonly appliesTo: readonly PlaceType[];
  readonly valuePattern: string;
  readonly maxLength: number;
  readonly prefixRule: PrefixRule;
  readonly isCanonical: boolean;
  readonly defaultSourceCode: string;
}

/** SC-02 (§3.9): alta de un esquema; el código es inmutable. */
export interface RegisterCodeSchemeRequest extends CodeSchemeInput {
  readonly code: string;
}

/** SL-02 (§3.9): la fuente nace `InternalOnly`. */
export interface RegisterSourceRequest {
  readonly code: string;
  readonly authority: string;
  readonly licenseName: string;
  readonly licenseUrl: string | null;
  readonly attributionText: string | null;
}

/** SL-04 (§3.9): pasar a redistribuible exige `confirmedOn` y `evidenceRef` (`422` `geo.source.evidence_required`). */
export interface UpdateLicenseRequest {
  readonly licenseName: string;
  readonly licenseUrl: string | null;
  readonly redistribution: Redistribution;
  readonly attributionText: string | null;
  /** Fecha civil `AAAA-MM-DD`. */
  readonly confirmedOn: string | null;
  readonly evidenceRef: string | null;
}

export type { TerritorialSchemaInput };
