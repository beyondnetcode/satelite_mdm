import type {
  AddCodeRequest,
  CodeSchemeFilter,
  CorrectOfficialNameRequest,
  CorrespondenceQuery,
  GeoReferenceInput,
  CountryFilter,
  MovePlaceRequest,
  PlaceCursorQuery,
  PlaceQuery,
  RegisterCorrespondenceRequest,
  RegisterCountryRequest,
  RegisterPlaceRequest,
  RegisterSiteRequest,
  RegisterTradeLocationRequest,
  RegisterCodeSchemeRequest,
  RegisterSourceRequest,
  CodeSchemeInput,
  UpdateCountryRequest,
  UpdateLicenseRequest,
  ResolveQuery,
  TradeLocationQuery,
  UpdateTradeAttributesRequest,
} from './geo-requests.ts';
import type { DiffDecisionsRequest, ImportAccepted, ImportBatch, ImportBatchPage, ImportDiffPage, ImportDiffQuery, ImportQuery, UploadImportRequest } from './geo-imports.ts';
import type {
  CodeScheme,
  CorrespondencePage,
  Country,
  CountryList,
  Place,
  PlaceCursorPage,
  PlacePage,
  PlaceResolution,
  Source,
  TerritorialSchema,
  TerritorialSchemaInput,
  TradeLocationList,
  TradeLocationPage,
} from './geography.ts';
import type { CountryRegionInput, CurrencyFilter, CurrencyList } from './regional.ts';
import type { CatalogPage } from './catalogs.ts';
import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import type { EndValidityRequest, ReasonRequest } from './requests.ts';
import type { RequiredReasonRequest } from './service-requests.ts';

/**
 * Puerto de datos de la geografía (API-MDM-003, rutas bajo `/api/v1/geo`): un método por operación que usa la
 * interfaz en esta etapa. Lo implementa `@mdm/mock`; mañana, el cliente HTTP. Errores: `MdmProblemError` con el
 * `status` y el `code` `geo.*` del contrato. Cada agregado escribe con su propia versión (§2.1): la del lugar para
 * el lugar, sus nombres, sus códigos y sus lugares propios hijos no; la de la escalera para la escalera; la de la
 * correspondencia para la correspondencia.
 *
 * Fuera de esta etapa (sin método todavía): sucesiones, zonas postales, nombres alternativos (PL-06 a PL-08), la ficha
 * TL-03 (la pantalla de Puertos lee la ficha `full` de PL-04, que la contiene) e historial (PL-11).
 */
export interface GeoGateway {
  // Países y política territorial (CO-01 a CO-07).
  listCountries(filter: CountryFilter, options?: ReadOptions): Promise<CountryList>;
  getCountry(countryCode: string, options?: ReadOptions): Promise<Country>;
  registerCountry(request: RegisterCountryRequest): Promise<CreatedResponse>;
  /** CO-04 (`geo.approve`): nombre oficial y en inglés, con la versión del lugar país. Desactivar y reactivar el país son PL-09 y PL-10. */
  updateCountry(countryCode: string, request: UpdateCountryRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** `404` `geo.country.schema_not_declared` si el país aún no declaró su escalera. */
  getTerritorialSchema(countryCode: string, options?: ReadOptions): Promise<TerritorialSchema>;
  /** Primera declaración (`If-None-Match: *`): `412` si ya estaba declarada. */
  declareTerritorialSchema(countryCode: string, input: TerritorialSchemaInput): Promise<WriteResult>;
  /** Cambio con la versión de la escalera, no la del lugar país. */
  changeTerritorialSchema(countryCode: string, input: TerritorialSchemaInput, ifMatch: ExpectedVersion): Promise<WriteResult>;

  /** Monedas del maestro (CU-01, PROPUESTA D-068): catálogo pequeño, entero. */
  listCurrencies(filter: CurrencyFilter, options?: ReadOptions): Promise<CurrencyList>;
  /**
   * Configuración regional del país (CO-07, PROPUESTA D-068), con su propia versión. `ifMatch` nulo es la primera declaración
   * (`If-None-Match: *`): `412` si ya la tenía.
   */
  saveCountryRegion(countryCode: string, input: CountryRegionInput, ifMatch: ExpectedVersion | null): Promise<WriteResult>;

  // Lugares (PL-01 a PL-05, PL-09, PL-10, PL-12 y PL-13).
  searchPlaces(query: PlaceQuery, options?: ReadOptions): Promise<PlacePage>;
  /** PL-01 por cursor (G-773, ADR-0261): para las listas que pueden crecer; sin total, «cargar más» con `nextCursor`. */
  searchPlacesByCursor(query: PlaceCursorQuery, options?: ReadOptions): Promise<PlaceCursorPage>;
  resolvePlace(query: ResolveQuery, options?: ReadOptions): Promise<PlaceResolution>;
  /** Vista `full`. */
  getPlace(placeId: string, options?: ReadOptions): Promise<Place>;
  registerPlace(request: RegisterPlaceRequest): Promise<CreatedResponse>;
  correctOfficialName(placeId: string, request: CorrectOfficialNameRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  deactivatePlace(placeId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  reactivatePlace(placeId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /**
   * PL-12 (`geo.approve`): corrige el padre de un lugar sin hijos, del mismo país y del nivel anterior de la escalera.
   * `422` `geo.place.cycle` / `geo.place.parent_level_invalid` / `geo.place.parent_not_found` / `geo.code.hierarchy_mismatch`;
   * `409` `geo.place.has_children` / `geo.place.parent_inactive` / `geo.place.historical`.
   */
  movePlace(placeId: string, request: MovePlaceRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** PL-13 (`geo.maintain`): fija o corrige el punto de referencia WGS 84 con su fuente (el mismo cuerpo que TL-05). */
  putGeoReference(placeId: string, input: GeoReferenceInput, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Códigos oficiales del lugar (CD-02, CD-03). La lectura va en la ficha `full`.
  addPlaceCode(placeId: string, request: AddCodeRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  expirePlaceCode(placeId: string, codeId: string, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Correspondencias (CR-01, CR-02, CR-04): agregado propio.
  listCorrespondences(query: CorrespondenceQuery, options?: ReadOptions): Promise<CorrespondencePage>;
  registerCorrespondence(request: RegisterCorrespondenceRequest): Promise<CreatedResponse>;
  expireCorrespondence(correspondenceId: string, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Comercio exterior y lugares propios (TL-01, TL-02, TL-04 a TL-06).
  /** TL-01: `422` `validation.filter_required` sin país ni `unLocode`/`name` de 3 caracteres o más (0.6.0). */
  searchTradeLocations(query: TradeLocationQuery, options?: ReadOptions): Promise<TradeLocationPage>;
  /**
   * TL-02 (`geo.approve`, 0.6.0): alta puntual con motivo; nace con `origin: Manual`. `409` `geo.code.duplicate` aunque el
   * dueño esté inactivo; `422` `geo.code.country_mismatch`, `geo.code.invalid_format`, `geo.place.parent_level_invalid`,
   * `geo.trade_location.function_deprecated`.
   */
  registerTradeLocation(request: RegisterTradeLocationRequest): Promise<CreatedResponse>;
  /** TL-04 (`geo.approve`, 0.6.0): corrige funciones, estado UNECE, su fecha e IATA con la versión del lugar y motivo. */
  updateTradeAttributes(placeId: string, request: UpdateTradeAttributesRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  listSites(placeId: string, options?: ReadOptions): Promise<TradeLocationList>;
  /** Crea otro agregado: lee el padre sin escribirlo, sin `If-Match`. */
  registerSite(placeId: string, request: RegisterSiteRequest): Promise<CreatedResponse>;

  // Importaciones (IM-01 a IM-07, §3.8): agregado `ImportBatch` con su propia versión.
  listImports(query: ImportQuery, options?: ReadOptions): Promise<ImportBatchPage>;
  /** IM-02 (`geo.maintain`): `409` `geo.import.duplicate_file`, `413` `request.payload_too_large`, `415`, `422` `geo.import.file_unsupported`. */
  uploadImport(request: UploadImportRequest): Promise<ImportAccepted>;
  getImport(importId: string, options?: ReadOptions): Promise<ImportBatch>;
  listImportDiffs(importId: string, query: ImportDiffQuery, options?: ReadOptions): Promise<ImportDiffPage>;
  /** IM-05 (`geo.approve`): `409` `geo.import.not_ready`; `422` `geo.import.diff_not_found`. */
  decideImportDiffs(importId: string, request: DiffDecisionsRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** IM-06 (`geo.approve`): `409` `geo.import.not_reviewed`, `geo.import.stale`, `geo.import.already_decided`. */
  approveImport(importId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<ImportAccepted>;
  /** IM-07 (`geo.approve`): motivo obligatorio; terminal. */
  rejectImport(importId: string, request: RequiredReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Catálogos de esquemas de código y fuentes (SC-01 a SC-06, SL-01 a SL-04, §3.9): cada uno es su agregado con su versión.
  listCodeSchemes(filter: CodeSchemeFilter, options?: ReadOptions): Promise<CatalogPage<CodeScheme>>;
  getCodeScheme(schemeCode: string, options?: ReadOptions): Promise<CodeScheme>;
  /** SC-02 (`geo.approve`): `409` `geo.scheme.code_duplicate`; `422` `geo.scheme.code_invalid`, `geo.scheme.country_unknown`, `geo.source.unknown`. */
  registerCodeScheme(request: RegisterCodeSchemeRequest): Promise<CreatedResponse>;
  /** SC-04 (`geo.approve`): `409` `geo.scheme.in_use` si cambia la forma de un esquema con códigos. */
  updateCodeScheme(schemeCode: string, input: CodeSchemeInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-05 (`geo.approve`): no admite códigos nuevos; los existentes siguen resolviendo. */
  deactivateCodeScheme(schemeCode: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-06 (`geo.approve`). */
  activateCodeScheme(schemeCode: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  listSources(options?: ReadOptions): Promise<CatalogPage<Source>>;
  getSource(sourceCode: string, options?: ReadOptions): Promise<Source>;
  /** SL-02 (`geo.approve`): nace `InternalOnly`; `409` `geo.source.code_duplicate`. */
  registerSource(request: RegisterSourceRequest): Promise<CreatedResponse>;
  /** SL-04 (`geo.approve`): `422` `geo.source.evidence_required`. Sin desactivar: el contrato no lo prevé. */
  updateSourceLicense(sourceCode: string, request: UpdateLicenseRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
}
