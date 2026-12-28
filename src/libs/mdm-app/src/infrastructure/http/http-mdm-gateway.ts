import {
  MdmContractError,
  type BusinessUnitCreatedResponse,
  type ContactTypeCreatedResponse,
  type FillingSiteRef,
  type FillingZoneRef,
  type CreatedResponse,
  type PartyCreatedResponse,
  type ExternalSystemCreatedResponse,
  type IdentifierSchemeCreatedResponse,
  type LogisticsCreatedResponse,
  type ProductCreatedResponse,
  type VesselCreatedResponse,
  type MdmGateway,
  type PartyQuery,
  type RoleTypeCreatedResponse,
  type ServiceCatalogCreatedResponse,
  type TaxCatalogCreatedResponse,
  type TaxCatalogKey,
  type UsageCreatedResponse,
  type WriteResult,
  XLSX_MEDIA_TYPE,
} from '@mdm/contracts';
import { newCorrelation, type HttpTransport, type Query, type TransportResponse } from './http-transport.ts';

/*
 * Cliente HTTP de `MdmGateway`: una operación del contrato por método (API-MDM-002, -003 y -004; los códigos
 * `P-01`, `PL-04`, `S-13`… son los de cada contrato y los mismos que usa `validating-gateway.ts`). Las rutas son
 * las del contrato SIN el prefijo `/api/v1`: lo pone el BFF (o el proxy de desarrollo) al reenviar. Devuelve el
 * cuerpo tal como llega; `withResponseValidation` lo comprueba en la frontera.
 */

/**
 * Party y geografía (D-053): lo opcional va como `null` en la interfaz y el cuerpo estricto lo omite. El maestro de
 * servicios sí conserva el `null` (S-14 lo usa para quitar el tipo de rol exigido), por eso no pasa por aquí.
 */
function lean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(lean);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== null)
        .map(([key, item]) => [key, lean(item)]),
    );
  }
  return value;
}

const segment = encodeURIComponent;

/** Filtros y orden de P-01, comunes a la página por desplazamiento y a la de cursor (ADR-0261 D6). */
function partyFilters(query: Omit<PartyQuery, 'page' | 'pageSize'>): Query {
  return {
    search: query.search,
    roleTypeCode: [...(query.roleTypeCode === null ? [] : [query.roleTypeCode]), ...query.roleTypeCodes],
    asOf: query.asOf,
    include: query.include,
    status: query.status,
    type: query.type,
    countryCode: query.identifier?.countryCode ?? query.countryCode,
    schemeCode: query.identifier?.schemeCode,
    identifierValue: query.identifier?.value,
    // PROP-MDM-006 §5.1: repetible, hasta 10.
    businessUnitCode: query.businessUnitCodes,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  };
}

/**
 * C-25 (0.21.0): `null` omite el parámetro (regla actual del extremo); una lista vacía debe llegar como «presente y sin
 * códigos», y la consulta no envía valores vacíos: va como una coma, una lista separada por comas sin elementos.
 */
function proposedCodes(codes: readonly string[] | null): readonly string[] | string | undefined {
  if (codes === null) return undefined;
  return codes.length === 0 ? ',' : codes;
}

function writeResult(operation: string, response: TransportResponse): WriteResult {
  const version = response.etagVersion ?? versionOf(response.body);
  if (version === null) throw new MdmContractError(operation, 'la escritura no devolvió la versión (ETag)', newCorrelation());
  return { version };
}

function versionOf(body: unknown): number | null {
  if (typeof body !== 'object' || body === null || !('version' in body)) return null;
  return typeof body.version === 'number' ? body.version : null;
}

export function createHttpMdmGateway(transport: HttpTransport): MdmGateway {
  const get = async (path: string, query?: Query, signal?: AbortSignal): Promise<never> =>
    (await transport.request('GET', path, { ...(query === undefined ? {} : { query }), ...(signal === undefined ? {} : { signal }) })).body as never;

  /** Alta (`201` con `{ id, version }` o equivalente): el cuerpo es la respuesta. */
  const create = async <T>(path: string, body: unknown, ifMatch?: number): Promise<T> =>
    (await transport.request('POST', path, { body, ...(ifMatch === undefined ? {} : { ifMatch }) })).body as T;

  /** Acción o cambio (`204` + `ETag`): la respuesta es la versión nueva. */
  const write = async (method: 'POST' | 'PUT' | 'DELETE', path: string, ifMatch: number, body?: unknown): Promise<WriteResult> =>
    writeResult(`${method} ${path}`, await transport.request(method, path, { ifMatch, ...(body === undefined ? {} : { body }) }));

  const party = (partyId: string): string => `/parties/${segment(partyId)}`;
  const tenant = (tenantId: string): string => `/tenants/${segment(tenantId)}`;
  const tenantBranch = (tenantId: string, branchId: string): string => `${tenant(tenantId)}/branches/${segment(branchId)}`;
  const establishment = (partyId: string, establishmentId: string): string => `${party(partyId)}/establishments/${segment(establishmentId)}`;
  const role = (partyId: string, roleId: string): string => `${party(partyId)}/roles/${segment(roleId)}`;
  const contact = (partyId: string, contactId: string): string => `${party(partyId)}/contacts/${segment(contactId)}`;
  const contactType = (code: string): string => `/catalogs/contact-types/${segment(code)}`;
  const businessUnit = (code: string): string => `/catalogs/business-units/${segment(code)}`;
  const partyBusinessUnits = (partyId: string): string => `${party(partyId)}/business-units`;
  const partyBusinessUnit = (partyId: string, assignmentId: string): string => `${partyBusinessUnits(partyId)}/${segment(assignmentId)}`;
  const fillingSites = (partyId: string, establishmentId: string): string => `${establishment(partyId, establishmentId)}/filling-sites`;
  const fillingSite = (ref: FillingSiteRef): string => `${fillingSites(ref.partyId, ref.establishmentId)}/${segment(ref.fillingSiteId)}`;
  const fillingZone = (ref: FillingZoneRef): string => `${fillingSite(ref)}/zones/${segment(ref.zoneId)}`;
  const siteLocation = (locationId: string): string => `/locations/${segment(locationId)}`;
  const place = (placeId: string): string => `/geo/places/${segment(placeId)}`;
  const country = (countryCode: string): string => `/geo/countries/${segment(countryCode)}`;
  const countrySettings = (countryCode: string): string => `/catalogs/regional-settings/${segment(countryCode)}`;
  const importPath = (importId: string): string => `/geo/imports/${segment(importId)}`;
  const succession = (successionId: string): string => `/geo/successions/${segment(successionId)}`;
  const postalZone = (postalZoneId: string): string => `/geo/postal-zones/${segment(postalZoneId)}`;
  const codeScheme = (schemeCode: string): string => `/geo/code-schemes/${segment(schemeCode)}`;
  const source = (sourceCode: string): string => `/geo/sources/${segment(sourceCode)}`;
  const service = (serviceId: string): string => `/services/${segment(serviceId)}`;
  const serviceCategory = (code: string): string => `/catalogs/service-categories/${segment(code)}`;
  const unitOfMeasure = (code: string): string => `/catalogs/units-of-measure/${segment(code)}`;
  const affectation = (key: TaxCatalogKey): string => `/catalogs/tax-affectation-types/${segment(key.countryCode)}/${segment(key.code)}`;
  const detraction = (key: TaxCatalogKey): string => `/catalogs/detraction-codes/${segment(key.countryCode)}/${segment(key.code)}`;
  const operationType = (code: string): string => `/logistics/operation-types/${segment(code)}`;
  const operationRegime = (code: string): string => `/logistics/operation-regimes/${segment(code)}`;
  const containerType = (code: string): string => `/logistics/container-types/${segment(code)}`;
  const containerSize = (code: string): string => `/logistics/container-sizes/${segment(code)}`;
  const containerTechnology = (code: string): string => `/logistics/container-technologies/${segment(code)}`;
  const productType = (code: string): string => `/logistics/product-types/${segment(code)}`;
  const shipmentType = (code: string): string => `/logistics/shipment-types/${segment(code)}`;
  const dangerousGoodsClass = (code: string): string => `/logistics/dangerous-goods-classes/${segment(code)}`;
  const dangerousGoodsDivision = (code: string): string => `/logistics/dangerous-goods-divisions/${segment(code)}`;
  const dangerousGoodsImports = '/logistics/dangerous-goods-imports';
  const portInstitution = (code: string): string => `/logistics/port-institutions/${segment(code)}`;
  const usage = (serviceId: string, usageKind: string): string => `${service(serviceId)}/usages/${segment(usageKind)}`;
  const treatment = (target: { readonly serviceId: string; readonly usageKind: string; readonly taxTreatmentId: string }): string =>
    `${usage(target.serviceId, target.usageKind)}/tax-treatments/${segment(target.taxTreatmentId)}`;

  return {
    // --- Geografía (API-MDM-003) ---
    listCountries: (filter, options) => get('/geo/countries', { status: filter.status, search: filter.search }, options?.signal),
    getCountry: (countryCode, options) => get(country(countryCode), undefined, options?.signal),
    registerCountry: (request) => create<CreatedResponse>('/geo/countries', lean(request)),
    updateCountry: (countryCode, request, ifMatch) => write('PUT', country(countryCode), ifMatch, lean(request)),
    getTerritorialSchema: (countryCode, options) => get(`${country(countryCode)}/territorial-schema`, undefined, options?.signal),
    getAddressFormat: (countryCode, options) => get(`${country(countryCode)}/address-format`, undefined, options?.signal),
    declareTerritorialSchema: async (countryCode, input) =>
      writeResult('CO-06', await transport.request('PUT', `${country(countryCode)}/territorial-schema`, { body: lean(input), createOnly: true })),
    changeTerritorialSchema: (countryCode, input, ifMatch) => write('PUT', `${country(countryCode)}/territorial-schema`, ifMatch, lean(input)),
    listCurrencies: (filter, options) => get('/catalogs/currencies', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    listCountrySettings: (options) => get('/catalogs/regional-settings', undefined, options?.signal),
    getCountrySettings: (countryCode, options) => get(countrySettings(countryCode), undefined, options?.signal),
    saveCountrySettings: async (countryCode, input, ifMatch) =>
      ifMatch === null
        ? writeResult('RS-03', await transport.request('PUT', countrySettings(countryCode), { body: input, createOnly: true }))
        : write('PUT', countrySettings(countryCode), ifMatch, input),
    searchPlaces: (query, options) =>
      get(
        '/geo/places',
        {
          name: query.name,
          nameMatch: query.name === null ? null : query.nameMatch,
          scheme: query.scheme,
          code: query.code,
          pathPrefix: query.pathPrefix,
          parentId: query.parentId,
          countryCode: query.countryCode,
          type: query.type,
          level: query.level,
          status: query.statuses,
          usableForAddresses: query.usableForAddresses ? true : null,
          asOf: query.asOf,
          view: 'path',
          sortBy: query.sortBy,
          sortOrder: query.sortOrder,
          page: query.page,
          pageSize: query.pageSize,
        },
        options?.signal,
      ),
    searchPlacesByCursor: (query, options) =>
      get(
        '/geo/places',
        {
          name: query.name,
          nameMatch: query.name === null ? null : query.nameMatch,
          scheme: query.scheme,
          code: query.code,
          pathPrefix: query.pathPrefix,
          parentId: query.parentId,
          countryCode: query.countryCode,
          type: query.type,
          level: query.level,
          status: query.statuses,
          usableForAddresses: query.usableForAddresses ? true : null,
          asOf: query.asOf,
          view: 'path',
          sortBy: query.sortBy,
          sortOrder: query.sortOrder,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),
    resolvePlace: (query, options) => get('/geo/places/resolve', { scheme: query.scheme, value: query.value, asOf: query.asOf, view: 'path' }, options?.signal),
    getPlace: (placeId, options) => get(place(placeId), { view: 'full' }, options?.signal),
    registerPlace: (request) => create<CreatedResponse>('/geo/places', lean(request)),
    correctOfficialName: (placeId, request, ifMatch) => write('PUT', `${place(placeId)}/official-name`, ifMatch, lean(request)),
    addPlaceName: (placeId, request, ifMatch) => create<CreatedResponse>(`${place(placeId)}/names`, lean(request), ifMatch),
    expirePlaceName: (placeId, nameId, request, ifMatch) => write('POST', `${place(placeId)}/names/${segment(nameId)}/expire`, ifMatch, lean(request)),
    deactivatePlace: (placeId, request, ifMatch) => write('POST', `${place(placeId)}/deactivate`, ifMatch, lean(request)),
    reactivatePlace: (placeId, request, ifMatch) => write('POST', `${place(placeId)}/reactivate`, ifMatch, lean(request)),
    movePlace: (placeId, request, ifMatch) => write('POST', `${place(placeId)}/move`, ifMatch, lean(request)),
    putGeoReference: (placeId, input, ifMatch) => write('PUT', `${place(placeId)}/geo-reference`, ifMatch, lean(input)),
    addPlaceCode: (placeId, request, ifMatch) => create<CreatedResponse>(`${place(placeId)}/codes`, lean(request), ifMatch),
    expirePlaceCode: (placeId, codeId, request, ifMatch) => write('POST', `${place(placeId)}/codes/${segment(codeId)}/expire`, ifMatch, lean(request)),
    listCorrespondences: (query, options) =>
      get(
        '/geo/code-correspondences',
        { scheme: query.scheme, value: query.value, kind: query.kind, currentOnly: query.currentOnly ? true : null, page: query.page, pageSize: query.pageSize },
        options?.signal,
      ),
    registerCorrespondence: (request) => create<CreatedResponse>('/geo/code-correspondences', lean(request)),
    expireCorrespondence: (correspondenceId, request, ifMatch) => write('POST', `/geo/code-correspondences/${segment(correspondenceId)}/expire`, ifMatch, lean(request)),
    searchTradeLocations: (query, options) =>
      get(
        '/geo/trade-locations',
        {
          countryCode: query.countryCode,
          unLocode: query.unLocode,
          name: query.name,
          function: query.functions,
          uneceStatus: query.uneceStatus,
          usableInTradeDocuments: query.usableInTradeDocuments,
          origin: query.origin,
          includeSites: query.includeSites ? true : null,
          asOf: query.asOf,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),
    registerTradeLocation: (request) => create<CreatedResponse>('/geo/trade-locations', lean(request)),
    // `uneceStatusDate` ausente conserva la vigente (0.6.2); `iataCode: null` la quita, así que viaja aunque sea nulo.
    updateTradeAttributes: (placeId, request, ifMatch) =>
      write('PUT', `/geo/trade-locations/${segment(placeId)}/trade-attributes`, ifMatch, {
        functions: request.functions,
        uneceStatus: request.uneceStatus,
        ...(request.uneceStatusDate === null ? {} : { uneceStatusDate: request.uneceStatusDate }),
        iataCode: request.iataCode,
        reason: request.reason,
      }),
    listSites: (placeId, options) => get(`/geo/trade-locations/${segment(placeId)}/sites`, undefined, options?.signal),
    listSuccessions: (query, options) =>
      get(
        '/geo/successions',
        {
          status: query.status,
          type: query.type,
          placeId: query.placeId,
          effectiveFrom: query.effectiveFrom,
          effectiveTo: query.effectiveTo,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),
    getSuccession: (successionId, options) => get(succession(successionId), undefined, options?.signal),
    proposeSuccession: (request) => create<CreatedResponse>('/geo/successions', lean(request)),
    approveSuccession: async (successionId, request, ifMatch) =>
      (await transport.request('POST', `${succession(successionId)}/approve`, { ifMatch, body: lean(request) })).body as never,
    rejectSuccession: (successionId, request, ifMatch) => write('POST', `${succession(successionId)}/reject`, ifMatch, request),
    retrySuccessionParticipant: (successionId, participantId, request, ifMatch) =>
      write('POST', `${succession(successionId)}/participants/${segment(participantId)}/retry`, ifMatch, lean(request)),
    listAffectedAddresses: (successionId, query, options) =>
      get(`${succession(successionId)}/affected-addresses`, { reviewStatus: query.reviewStatus, limit: query.limit, cursor: query.cursor }, options?.signal),
    resolveAffectedAddress: (successionId, reviewId, request, ifMatch) =>
      write('POST', `${succession(successionId)}/affected-addresses/${segment(reviewId)}/resolve`, ifMatch, lean(request)),
    listPostalZones: (query, options) =>
      get(
        '/geo/postal-zones',
        { countryCode: query.countryCode, code: query.code, placeId: query.placeId, currentOnly: query.currentOnly ? true : null, limit: query.limit, cursor: query.cursor },
        options?.signal,
      ),
    getPostalZone: (postalZoneId, options) => get(postalZone(postalZoneId), undefined, options?.signal),
    registerPostalZone: (request) => create<CreatedResponse>('/geo/postal-zones', lean(request)),
    replacePostalZonePlaces: (postalZoneId, placeIds, ifMatch) => write('PUT', `${postalZone(postalZoneId)}/places`, ifMatch, { placeIds }),
    expirePostalZone: (postalZoneId, request, ifMatch) => write('POST', `${postalZone(postalZoneId)}/expire`, ifMatch, lean(request)),
    listImports: (query, options) => get('/geo/imports', { status: query.status, sourceCode: query.sourceCode, limit: query.limit, cursor: query.cursor }, options?.signal),
    uploadImport: async (request) => {
      // IM-02 (§3.8): `file` tal cual y `metadata` como parte JSON.
      const form = new FormData();
      form.append('file', request.file, request.file.name);
      form.append('metadata', new Blob([JSON.stringify(lean(request.metadata))], { type: 'application/json' }));
      return (await transport.request('POST', '/geo/imports', { body: form })).body as never;
    },
    getImport: (importId, options) => get(importPath(importId), undefined, options?.signal),
    listImportDiffs: (importId, query, options) =>
      get(
        `${importPath(importId)}/diffs`,
        { kind: query.kind, requiresDecision: query.requiresDecision, decision: query.decision, applyStatus: query.applyStatus, limit: query.limit, cursor: query.cursor },
        options?.signal,
      ),
    decideImportDiffs: (importId, request, ifMatch) => write('POST', `${importPath(importId)}/diff-decisions`, ifMatch, request),
    approveImport: async (importId, request, ifMatch) =>
      (await transport.request('POST', `${importPath(importId)}/approve`, { ifMatch, body: lean(request) })).body as never,
    rejectImport: (importId, request, ifMatch) => write('POST', `${importPath(importId)}/reject`, ifMatch, request),
    registerSite: (placeId, request) => create<CreatedResponse>(`/geo/trade-locations/${segment(placeId)}/sites`, lean(request)),
    listCodeSchemes: (filter, options) =>
      get('/geo/code-schemes', { countryCode: filter.countryCode, appliesTo: filter.appliesTo, includeInactive: filter.includeInactive ? true : null }, options?.signal),
    getCodeScheme: (schemeCode, options) => get(codeScheme(schemeCode), undefined, options?.signal),
    registerCodeScheme: (request) => create<CreatedResponse>('/geo/code-schemes', lean(request)),
    updateCodeScheme: (schemeCode, input, ifMatch) => write('PUT', codeScheme(schemeCode), ifMatch, lean(input)),
    deactivateCodeScheme: (schemeCode, request, ifMatch) => write('POST', `${codeScheme(schemeCode)}/deactivate`, ifMatch, lean(request)),
    activateCodeScheme: (schemeCode, request, ifMatch) => write('POST', `${codeScheme(schemeCode)}/activate`, ifMatch, lean(request)),
    listSources: (options) => get('/geo/sources', undefined, options?.signal),
    getSource: (sourceCode, options) => get(source(sourceCode), undefined, options?.signal),
    registerSource: (request) => create<CreatedResponse>('/geo/sources', lean(request)),
    updateSourceLicense: (sourceCode, request, ifMatch) => write('PUT', `${source(sourceCode)}/license`, ifMatch, lean(request)),

    // --- Party (API-MDM-002) ---
    listParties: (query, options) => get('/parties', { ...partyFilters(query), page: query.page, pageSize: query.pageSize }, options?.signal),
    // P-01 por cursor (ADR-0261, G-571): mismos filtros y orden, `limit` y el `cursor` opaco en vez de página.
    listPartiesByCursor: (query, options) => get('/parties', { ...partyFilters(query), limit: query.limit, cursor: query.cursor }, options?.signal),
    getParty: (partyId, options) => get(party(partyId), undefined, options?.signal),
    registerParty: (request) => create<PartyCreatedResponse>('/parties', lean(request)),
    renameParty: (partyId, request, ifMatch) => write('PUT', party(partyId), ifMatch, lean(request)),
    suspendParty: (partyId, request, ifMatch) => write('POST', `${party(partyId)}/suspend`, ifMatch, lean(request)),
    activateParty: (partyId, request, ifMatch) => write('POST', `${party(partyId)}/activate`, ifMatch, lean(request)),
    archiveParty: (partyId, ifMatch) => write('DELETE', party(partyId), ifMatch),
    addIdentifier: (partyId, request, ifMatch) => create<CreatedResponse>(`${party(partyId)}/identifiers`, lean(request), ifMatch),
    expireIdentifier: (partyId, identifierId, request, ifMatch) => write('POST', `${party(partyId)}/identifiers/${segment(identifierId)}/expire`, ifMatch, lean(request)),
    assignRole: (partyId, request, ifMatch) => create<CreatedResponse>(`${party(partyId)}/roles`, lean(request), ifMatch),
    suspendRole: (partyId, roleId, request, ifMatch) => write('POST', `${role(partyId, roleId)}/suspend`, ifMatch, lean(request)),
    activateRole: (partyId, roleId, request, ifMatch) => write('POST', `${role(partyId, roleId)}/activate`, ifMatch, lean(request)),
    terminateRole: (partyId, roleId, request, ifMatch) => write('POST', `${role(partyId, roleId)}/terminate`, ifMatch, lean(request)),
    classifyParty: (partyId, request, ifMatch) => create<CreatedResponse>(`${party(partyId)}/classifications`, lean(request), ifMatch),
    endClassification: (partyId, classificationId, request, ifMatch) =>
      write('POST', `${party(partyId)}/classifications/${segment(classificationId)}/end`, ifMatch, lean(request)),
    // P-16 responde `{ items }`; el contrato de la interfaz (y el mock) es la lista sola.
    listEstablishments: async (partyId, status, options) => ((await get(`${party(partyId)}/establishments`, { status }, options?.signal)) as { readonly items: never }).items,
    openEstablishment: (partyId, request, ifMatch) => create<CreatedResponse>(`${party(partyId)}/establishments`, lean(request), ifMatch),
    changeEstablishment: (partyId, establishmentId, request, ifMatch) => write('PUT', establishment(partyId, establishmentId), ifMatch, lean(request)),
    deactivateEstablishment: (partyId, establishmentId, request, ifMatch) => write('POST', `${establishment(partyId, establishmentId)}/deactivate`, ifMatch, lean(request)),
    reactivateEstablishment: (partyId, establishmentId, request, ifMatch) => write('POST', `${establishment(partyId, establishmentId)}/reactivate`, ifMatch, lean(request)),
    closeEstablishment: (partyId, establishmentId, ifMatch) => write('DELETE', establishment(partyId, establishmentId), ifMatch),
    reportEstablishmentsWithoutPlace: (limit, options) => get('/establishments/without-place', { limit }, options?.signal),
    linkEstablishmentPlaces: async (request, limit) => (await transport.request('POST', '/establishments/place-link', { query: { limit }, body: lean(request) })).body as never,
    listEstablishmentsByPlace: (placeId, query, options) =>
      get(`/establishments/by-place/${segment(placeId)}`, { limit: query.limit, cursor: query.cursor }, options?.signal),
    // --- Ubicaciones (API-MDM-007) ---
    listSiteLocations: ({ identifier, ...query }, options) => get('/locations', { ...query, scheme: identifier?.scheme, identifierValue: identifier?.value }, options?.signal),
    registerSiteLocation: (request) => create<CreatedResponse>('/locations', lean(request)),
    getSiteLocation: (locationId, options) => get(siteLocation(locationId), undefined, options?.signal),
    changeSiteLocation: (locationId, request, ifMatch) => write('PUT', siteLocation(locationId), ifMatch, lean(request)),
    deactivateSiteLocation: (locationId, request, ifMatch) => write('POST', `${siteLocation(locationId)}/deactivate`, ifMatch, lean(request)),
    activateSiteLocation: (locationId, request, ifMatch) => write('POST', `${siteLocation(locationId)}/activate`, ifMatch, lean(request)),
    addSiteLocationIdentifier: (locationId, request, ifMatch) => create<CreatedResponse>(`${siteLocation(locationId)}/identifiers`, lean(request), ifMatch),
    endSiteLocationIdentifier: (ref, request, ifMatch) =>
      write('POST', `${siteLocation(ref.locationId)}/identifiers/${segment(ref.identifierId)}/end`, ifMatch, lean(request)),
    listSiteLocationUses: (locationId, options) => get(`${siteLocation(locationId)}/uses`, undefined, options?.signal),
    findSimilarSiteLocations: ({ point, ...query }, options) =>
      get('/locations/duplicate-candidates', { ...query, latitude: point?.latitude, longitude: point?.longitude }, options?.signal),
    listSiteLocationTypes: (options) => get('/catalogs/location-types', undefined, options?.signal),
    proposeSiteLocationPoints: async (request) => (await transport.request('POST', '/locations/point-proposals', { body: lean(request) })).body as never,
    listRelationships: (query, options) =>
      get(
        '/party-relationships',
        { partyId: query.partyId, kindCode: query.kindCode, currentOnly: query.currentOnly ? true : null, page: query.page, pageSize: query.pageSize },
        options?.signal,
      ),
    startRelationship: (request) => create<CreatedResponse>('/party-relationships', lean(request)),
    endRelationship: (relationshipId, request, ifMatch) => write('POST', `/party-relationships/${segment(relationshipId)}/end`, ifMatch, lean(request)),
    listExternalReferences: (query, options) =>
      get(
        '/external-references',
        {
          mdmObjectType: query.mdmObject?.type,
          mdmObjectId: query.mdmObject?.id,
          partyId: query.partyId,
          systemCode: query.externalKey?.systemCode,
          systemInstance: query.externalKey?.systemInstance,
          externalObjectType: query.externalKey?.externalObjectType,
          externalKey: query.externalKey?.externalKey,
          syncStatus: query.syncStatus,
          reconciled: query.reconciled,
          page: query.page,
          pageSize: query.pageSize,
        },
        options?.signal,
      ),
    linkExternalReference: (request) => create<CreatedResponse>('/external-references', lean(request)),
    unlinkExternalReference: (externalReferenceId, ifMatch) => write('DELETE', `/external-references/${segment(externalReferenceId)}`, ifMatch),
    listIdentifierSchemes: (filter, options) =>
      get('/catalogs/identifier-schemes', { countryCode: filter.countryCode, partyType: filter.partyType, includeInactive: filter.includeInactive ? true : null }, options?.signal),
    listRoleTypes: (filter, options) =>
      get('/catalogs/party-role-types', { partyType: filter.partyType, includeInactive: filter.includeInactive ? true : null }, options?.signal),
    getRoleTypeImpact: (code, query, options) =>
      get(
        `/catalogs/party-role-types/${segment(code)}/impact`,
        { allowedPartyTypes: query.allowedPartyTypes ?? undefined, requiresFiscalIdentifier: query.requiresFiscalIdentifier, limit: query.limit, cursor: query.cursor },
        options?.signal,
      ),
    getRoleType: (code, options) => get(`/catalogs/party-role-types/${segment(code)}`, undefined, options?.signal),
    getIdentifierScheme: (code, options) => get(`/catalogs/identifier-schemes/${segment(code)}`, undefined, options?.signal),
    listClassificationSchemes: (options) => get('/catalogs/party-classification-schemes', undefined, options?.signal),
    listEstablishmentKinds: (options) => get('/catalogs/establishment-kinds', undefined, options?.signal),
    listRelationshipKinds: (options) => get('/catalogs/relationship-kinds', undefined, options?.signal),
    createRoleType: (request) => create<RoleTypeCreatedResponse>('/catalogs/party-role-types', lean(request)),
    changeRoleType: (code, request, ifMatch) => write('PUT', `/catalogs/party-role-types/${segment(code)}`, ifMatch, lean(request)),
    deactivateRoleType: (code, request, ifMatch) => write('POST', `/catalogs/party-role-types/${segment(code)}/deactivate`, ifMatch, lean(request)),
    activateRoleType: (code, request, ifMatch) => write('POST', `/catalogs/party-role-types/${segment(code)}/activate`, ifMatch, lean(request)),
    changeRelationshipKindRoleRules: (code, request, ifMatch) =>
      write('PUT', `/catalogs/relationship-kinds/${segment(code)}/role-rules`, ifMatch, { fromRoleTypeCodes: request.fromRoleTypeCodes, toRoleTypeCodes: request.toRoleTypeCodes }),
    getRelationshipKindImpact: (code, query, options) =>
      get(
        `/catalogs/relationship-kinds/${segment(code)}/role-rules/impact`,
        { fromRoleTypeCodes: proposedCodes(query.fromRoleTypeCodes), toRoleTypeCodes: proposedCodes(query.toRoleTypeCodes), limit: query.limit, cursor: query.cursor },
        options?.signal,
      ),
    listExternalSystems: (filter, options) => get('/catalogs/external-systems', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    getExternalSystem: (code, options) => get(`/catalogs/external-systems/${segment(code)}`, undefined, options?.signal),
    createExternalSystem: (request) => create<ExternalSystemCreatedResponse>('/catalogs/external-systems', lean(request)),
    changeExternalSystem: (code, request, ifMatch) => write('PUT', `/catalogs/external-systems/${segment(code)}`, ifMatch, lean(request)),
    deactivateExternalSystem: (code, ifMatch) => write('POST', `/catalogs/external-systems/${segment(code)}/deactivate`, ifMatch),
    activateExternalSystem: (code, ifMatch) => write('POST', `/catalogs/external-systems/${segment(code)}/activate`, ifMatch),
    createIdentifierScheme: (request) => create<IdentifierSchemeCreatedResponse>('/catalogs/identifier-schemes', lean(request)),
    changeIdentifierScheme: (code, request, ifMatch) => write('PUT', `/catalogs/identifier-schemes/${segment(code)}`, ifMatch, lean(request)),
    deactivateIdentifierScheme: (code, ifMatch) => write('POST', `/catalogs/identifier-schemes/${segment(code)}/deactivate`, ifMatch),
    activateIdentifierScheme: (code, ifMatch) => write('POST', `/catalogs/identifier-schemes/${segment(code)}/activate`, ifMatch),
    // Contactos de la organización (P-26 a P-29) y su catálogo (C-19 a C-23), 0.20.0. P-26 responde `{ items }`, como P-16.
    listContacts: async (partyId, filter, options) =>
      ((await get(`${party(partyId)}/contacts`, { status: filter.status, contactTypeCode: filter.contactTypeCode }, options?.signal)) as { readonly items: never }).items,
    addContact: (partyId, request, ifMatch) => create<CreatedResponse>(`${party(partyId)}/contacts`, lean(request), ifMatch),
    changeContact: (partyId, contactId, request, ifMatch) => write('PUT', contact(partyId, contactId), ifMatch, lean(request)),
    deactivateContact: (partyId, contactId, request, ifMatch) => write('POST', `${contact(partyId, contactId)}/deactivate`, ifMatch, lean(request)),
    listContactTypes: (filter, options) => get('/catalogs/contact-types', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    getContactType: (code, options) => get(contactType(code), undefined, options?.signal),
    createContactType: (request) => create<ContactTypeCreatedResponse>('/catalogs/contact-types', lean(request)),
    changeContactType: (code, request, ifMatch) => write('PUT', contactType(code), ifMatch, lean(request)),
    deactivateContactType: (code, ifMatch) => write('POST', `${contactType(code)}/deactivate`, ifMatch),
    activateContactType: (code, ifMatch) => write('POST', `${contactType(code)}/activate`, ifMatch),
    // Lugares y zonas de llenado del establecimiento (F-01 a F-14), PROP-MDM-005 §4.1. F-01 responde `{ items }`, como P-16.
    listFillingSites: async (partyId, establishmentId, status, options) =>
      ((await get(fillingSites(partyId, establishmentId), { status }, options?.signal)) as { readonly items: never }).items,
    getFillingSite: (ref, options) => get(fillingSite(ref), undefined, options?.signal),
    openFillingSite: (partyId, establishmentId, request, ifMatch) => create<CreatedResponse>(fillingSites(partyId, establishmentId), lean(request), ifMatch),
    changeFillingSite: (ref, request, ifMatch) => write('PUT', fillingSite(ref), ifMatch, lean(request)),
    deactivateFillingSite: (ref, request, ifMatch) => write('POST', `${fillingSite(ref)}/deactivate`, ifMatch, lean(request)),
    reactivateFillingSite: (ref, request, ifMatch) => write('POST', `${fillingSite(ref)}/reactivate`, ifMatch, lean(request)),
    closeFillingSite: (ref, ifMatch) => write('DELETE', fillingSite(ref), ifMatch),
    addFillingZone: (ref, request, ifMatch) => create<CreatedResponse>(`${fillingSite(ref)}/zones`, lean(request), ifMatch),
    changeFillingZone: (ref, request, ifMatch) => write('PUT', fillingZone(ref), ifMatch, lean(request)),
    deactivateFillingZone: (ref, ifMatch) => write('POST', `${fillingZone(ref)}/deactivate`, ifMatch),
    reactivateFillingZone: (ref, ifMatch) => write('POST', `${fillingZone(ref)}/reactivate`, ifMatch),
    getFillingZone: (ref, options) => get(fillingZone(ref), undefined, options?.signal),
    searchFillingSites: (query, options) =>
      get(
        '/filling-sites',
        { partyId: query.partyId, code: query.code, establishmentId: query.establishmentId, status: query.status, limit: query.limit, cursor: query.cursor },
        options?.signal,
      ),
    // Ids repetidos (`ids=a&ids=b`), como `status` de los lugares (§4.3).
    getFillingSitesBatch: (ids, options) => get('/filling-sites/batch', { ids }, options?.signal),
    listFillingSitesByPlace: (placeId, query, options) => get(`/filling-sites/by-place/${segment(placeId)}`, { limit: query.limit, cursor: query.cursor }, options?.signal),
    // Con los desactivados: hacen falta para nombrar el tipo de un lugar que ya lo tiene; el formulario ofrece solo los activos.
    listFillingSiteKinds: (options) => get('/catalogs/filling-site-kinds', { includeInactive: true }, options?.signal),
    // Unidades de negocio (PROP-MDM-006 §5.1): catálogo C-27 a C-31, asignaciones BU-01 a BU-05 (`If-Match` de la Party) y BU-06.
    // BU-01 responde `{ items }`, como P-16, P-26 y F-01.
    listBusinessUnits: (filter, options) => get('/catalogs/business-units', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    createBusinessUnit: (request) => create<BusinessUnitCreatedResponse>('/catalogs/business-units', lean(request)),
    getBusinessUnit: (code, options) => get(businessUnit(code), undefined, options?.signal),
    changeBusinessUnit: (code, request, ifMatch) => write('PUT', businessUnit(code), ifMatch, lean(request)),
    deactivateBusinessUnit: (code, ifMatch) => write('POST', `${businessUnit(code)}/deactivate`, ifMatch),
    activateBusinessUnit: (code, ifMatch) => write('POST', `${businessUnit(code)}/activate`, ifMatch),
    listPartyBusinessUnits: async (partyId, query, options) =>
      ((await get(partyBusinessUnits(partyId), { status: query.status, asOf: query.asOf }, options?.signal)) as { readonly items: never }).items,
    getPartyBusinessUnit: (partyId, assignmentId, options) => get(partyBusinessUnit(partyId, assignmentId), undefined, options?.signal),
    assignBusinessUnit: (partyId, request, ifMatch) => create<CreatedResponse>(partyBusinessUnits(partyId), lean(request), ifMatch),
    changeBusinessUnitAssignment: (partyId, assignmentId, request, ifMatch) => write('PUT', partyBusinessUnit(partyId, assignmentId), ifMatch, lean(request)),
    endBusinessUnitAssignment: (partyId, assignmentId, request, ifMatch) => write('POST', `${partyBusinessUnit(partyId, assignmentId)}/end`, ifMatch, lean(request)),
    searchBusinessUnitAssignments: (query, options) =>
      get(
        '/business-unit-assignments',
        {
          partyId: query.partyId,
          businessUnitCode: query.businessUnitCode,
          systemCode: query.systemCode,
          systemInstanceCode: query.systemInstanceCode,
          status: query.status,
          effectiveOnly: query.effectiveOnly ? true : null,
          asOf: query.asOf,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),

    // --- Maestro de servicios (API-MDM-004): los cuerpos conservan sus `null` ---
    listServices: (query, options) =>
      get(
        '/services',
        {
          search: query.search,
          usageKind: query.usageKind,
          usableOnly: query.usableOnly ? true : null,
          status: query.status,
          activationPending: query.activationPending,
          categoryCode: query.categoryCode,
          unitOfMeasureCode: query.unitOfMeasureCode,
          isIntegratedLogisticsService: query.isIntegratedLogisticsService,
          include: query.includeTaxTreatments ? ['taxTreatments'] : null,
          sortBy: query.sortBy,
          sortOrder: query.sortOrder,
          page: query.page,
          pageSize: query.pageSize,
        },
        options?.signal,
      ),
    createService: (request) => create<CreatedResponse>('/services', request),
    getService: (serviceId, options) => get(service(serviceId), undefined, options?.signal),
    updateService: (serviceId, request, ifMatch) => write('PUT', service(serviceId), ifMatch, request),
    discardService: (serviceId, request, ifMatch) => write('DELETE', service(serviceId), ifMatch, request),
    requestServiceActivation: (serviceId, request, ifMatch) => write('POST', `${service(serviceId)}/activation-request`, ifMatch, request),
    withdrawServiceActivationRequest: (serviceId, request, ifMatch) => write('DELETE', `${service(serviceId)}/activation-request`, ifMatch, request),
    approveServiceActivation: (serviceId, request, ifMatch) => write('POST', `${service(serviceId)}/activation-request/approve`, ifMatch, request),
    rejectServiceActivation: (serviceId, request, ifMatch) => write('POST', `${service(serviceId)}/activation-request/reject`, ifMatch, request),
    blockService: (serviceId, request, ifMatch) => write('POST', `${service(serviceId)}/block`, ifMatch, request),
    unblockService: (serviceId, request, ifMatch) => write('POST', `${service(serviceId)}/unblock`, ifMatch, request),
    discontinueService: (serviceId, request, ifMatch) => write('POST', `${service(serviceId)}/discontinue`, ifMatch, request),
    addServiceUsage: (serviceId, request, ifMatch) => create<UsageCreatedResponse>(`${service(serviceId)}/usages`, request, ifMatch),
    updateServiceUsage: (serviceId, usageKind, request, ifMatch) => write('PUT', usage(serviceId, usageKind), ifMatch, request),
    removeServiceUsage: (serviceId, usageKind, ifMatch) => write('DELETE', usage(serviceId, usageKind), ifMatch),
    blockServiceUsage: (serviceId, usageKind, request, ifMatch) => write('POST', `${usage(serviceId, usageKind)}/block`, ifMatch, request),
    unblockServiceUsage: (serviceId, usageKind, request, ifMatch) => write('POST', `${usage(serviceId, usageKind)}/unblock`, ifMatch, request),
    addServiceTaxTreatment: (serviceId, usageKind, request, ifMatch) => create<CreatedResponse>(`${usage(serviceId, usageKind)}/tax-treatments`, request, ifMatch),
    endServiceTaxTreatment: (target, request, ifMatch) => write('POST', `${treatment(target)}/end`, ifMatch, request),
    removeServiceTaxTreatment: (target, ifMatch) => write('DELETE', treatment(target), ifMatch),
    listServiceHistory: (serviceId, query, options) => get(`${service(serviceId)}/history`, { limit: query.limit, cursor: query.cursor }, options?.signal),
    listServiceExternalReferences: (serviceId, options) => get(`${service(serviceId)}/external-references`, undefined, options?.signal),
    linkServiceExternalReference: (serviceId, request) => create<CreatedResponse>(`${service(serviceId)}/external-references`, request),
    unlinkServiceExternalReference: (serviceId, referenceId, request, ifMatch) =>
      write('DELETE', `${service(serviceId)}/external-references/${segment(referenceId)}`, ifMatch, request),
    // Asociaciones del uso con empresa y unidad (S-25 a S-28, 0.12.0): `If-Match` con la versión del servicio.
    listServiceUsageAssignments: (serviceId, usageKind, query, options) =>
      get(`${usage(serviceId, usageKind)}/assignments`, { status: query.status, asOf: query.asOf }, options?.signal),
    addServiceUsageAssignment: (serviceId, usageKind, request, ifMatch) => create<CreatedResponse>(`${usage(serviceId, usageKind)}/assignments`, request, ifMatch),
    endServiceUsageAssignment: (target, request, ifMatch) =>
      write('POST', `${usage(target.serviceId, target.usageKind)}/assignments/${segment(target.assignmentId)}/end`, ifMatch, request),
    searchServiceUsageAssignments: (query, options) =>
      get(
        '/service-usage-assignments',
        {
          partyId: query.partyId,
          businessUnitCode: query.businessUnitCode,
          establishmentId: query.establishmentId,
          usageKind: query.usageKind,
          status: query.status,
          asOf: query.asOf,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),
    listServiceCategories: (filter, options) => get('/catalogs/service-categories', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    listUnitsOfMeasure: (filter, options) => get('/catalogs/units-of-measure', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    // Mantenimiento de categorías (SC-06 a SC-10) y unidades (SC-11 a SC-15), PROPUESTA: el cuerpo conserva el `null`
    // de los códigos UN/ECE y SUNAT (quitarlos es enviarlos nulos) y activar o desactivar va sin cuerpo.
    getServiceCategory: (code, options) => get(serviceCategory(code), undefined, options?.signal),
    createServiceCategory: (request) => create<ServiceCatalogCreatedResponse>('/catalogs/service-categories', request),
    changeServiceCategory: (code, request, ifMatch) => write('PUT', serviceCategory(code), ifMatch, request),
    activateServiceCategory: (code, ifMatch) => write('POST', `${serviceCategory(code)}/activate`, ifMatch),
    deactivateServiceCategory: (code, ifMatch) => write('POST', `${serviceCategory(code)}/deactivate`, ifMatch),
    getUnitOfMeasure: (code, options) => get(unitOfMeasure(code), undefined, options?.signal),
    createUnitOfMeasure: (request) => create<ServiceCatalogCreatedResponse>('/catalogs/units-of-measure', request),
    changeUnitOfMeasure: (code, request, ifMatch) => write('PUT', unitOfMeasure(code), ifMatch, request),
    activateUnitOfMeasure: (code, ifMatch) => write('POST', `${unitOfMeasure(code)}/activate`, ifMatch),
    deactivateUnitOfMeasure: (code, ifMatch) => write('POST', `${unitOfMeasure(code)}/deactivate`, ifMatch),
    listTaxAffectationTypes: (filter, options) =>
      get('/catalogs/tax-affectation-types', { countryCode: filter.countryCode, includeInactive: filter.includeInactive ? true : null }, options?.signal),
    listDetractionCodes: (filter, options) =>
      get('/catalogs/detraction-codes', { countryCode: filter.countryCode, includeInactive: filter.includeInactive ? true : null }, options?.signal),
    listAdditionalDataProfiles: (filter, options) =>
      get('/catalogs/additional-data-profiles', { includeInactive: filter.includeInactive ? true : null }, options?.signal),
    // Catálogos tributarios (SC-16 a SC-25, 0.10.0): la ruta lleva país y código; el cuerpo, el del contrato.
    getTaxAffectationType: (key, options) => get(affectation(key), undefined, options?.signal),
    createTaxAffectationType: (request) => create<TaxCatalogCreatedResponse>('/catalogs/tax-affectation-types', request),
    changeTaxAffectationType: (key, request, ifMatch) => write('PUT', affectation(key), ifMatch, request),
    activateTaxAffectationType: (key, ifMatch) => write('POST', `${affectation(key)}/activate`, ifMatch),
    deactivateTaxAffectationType: (key, ifMatch) => write('POST', `${affectation(key)}/deactivate`, ifMatch),
    getDetractionCode: (key, options) => get(detraction(key), undefined, options?.signal),
    createDetractionCode: (request) => create<TaxCatalogCreatedResponse>('/catalogs/detraction-codes', request),
    changeDetractionCode: (key, request, ifMatch) => write('PUT', detraction(key), ifMatch, request),
    activateDetractionCode: (key, ifMatch) => write('POST', `${detraction(key)}/activate`, ifMatch),
    deactivateDetractionCode: (key, ifMatch) => write('POST', `${detraction(key)}/deactivate`, ifMatch),
    // Catálogos de operación logística (API-MDM-005 0.2.0 §3.1 y §3.2): el cuerpo conserva el `null` de lo opcional
    // (código SUNAT, «Vigente hasta»); desactivar el tipo sin motivo no lleva cuerpo.
    listOperationTypes: (filter, options) =>
      get('/logistics/operation-types', { includeInactive: filter.includeInactive, asOf: filter.asOf }, options?.signal),
    getOperationType: (code, options) => get(operationType(code), undefined, options?.signal),
    createOperationType: (request) => create<LogisticsCreatedResponse>('/logistics/operation-types', request),
    changeOperationType: (code, request, ifMatch) => write('PUT', operationType(code), ifMatch, request),
    activateOperationType: (code, ifMatch) => write('POST', `${operationType(code)}/activate`, ifMatch),
    deactivateOperationType: (code, request, ifMatch) =>
      write('POST', `${operationType(code)}/deactivate`, ifMatch, request.reason === null ? undefined : request),
    listOperationRegimes: (filter, options) =>
      get('/logistics/operation-regimes', { includeInactive: filter.includeInactive, countryCode: filter.countryCode }, options?.signal),
    getOperationRegime: (code, options) => get(operationRegime(code), undefined, options?.signal),
    createOperationRegime: (request) => create<LogisticsCreatedResponse>('/logistics/operation-regimes', request),
    changeOperationRegime: (code, request, ifMatch) => write('PUT', operationRegime(code), ifMatch, request),
    activateOperationRegime: (code, ifMatch) => write('POST', `${operationRegime(code)}/activate`, ifMatch),
    deactivateOperationRegime: (code, ifMatch) => write('POST', `${operationRegime(code)}/deactivate`, ifMatch),
    // Catálogos de contenedor (API-MDM-005 0.3.0 §3.3 a §3.5): mismas reglas; activar y desactivar sin cuerpo.
    listContainerTypes: (filter, options) => get('/logistics/container-types', { includeInactive: filter.includeInactive }, options?.signal),
    getContainerType: (code, options) => get(containerType(code), undefined, options?.signal),
    createContainerType: (request) => create<LogisticsCreatedResponse>('/logistics/container-types', request),
    changeContainerType: (code, request, ifMatch) => write('PUT', containerType(code), ifMatch, request),
    activateContainerType: (code, ifMatch) => write('POST', `${containerType(code)}/activate`, ifMatch),
    deactivateContainerType: (code, ifMatch) => write('POST', `${containerType(code)}/deactivate`, ifMatch),
    listContainerSizes: (filter, options) => get('/logistics/container-sizes', { includeInactive: filter.includeInactive }, options?.signal),
    getContainerSize: (code, options) => get(containerSize(code), undefined, options?.signal),
    createContainerSize: (request) => create<LogisticsCreatedResponse>('/logistics/container-sizes', request),
    changeContainerSize: (code, request, ifMatch) => write('PUT', containerSize(code), ifMatch, request),
    activateContainerSize: (code, ifMatch) => write('POST', `${containerSize(code)}/activate`, ifMatch),
    deactivateContainerSize: (code, ifMatch) => write('POST', `${containerSize(code)}/deactivate`, ifMatch),
    listContainerTechnologies: (filter, options) =>
      get('/logistics/container-technologies', { includeInactive: filter.includeInactive }, options?.signal),
    getContainerTechnology: (code, options) => get(containerTechnology(code), undefined, options?.signal),
    createContainerTechnology: (request) => create<LogisticsCreatedResponse>('/logistics/container-technologies', request),
    changeContainerTechnology: (code, request, ifMatch) => write('PUT', containerTechnology(code), ifMatch, request),
    activateContainerTechnology: (code, ifMatch) => write('POST', `${containerTechnology(code)}/activate`, ifMatch),
    deactivateContainerTechnology: (code, ifMatch) => write('POST', `${containerTechnology(code)}/deactivate`, ifMatch),
    listProductTypes: (filter, options) => get('/logistics/product-types', { includeInactive: filter.includeInactive }, options?.signal),
    getProductType: (code, options) => get(productType(code), undefined, options?.signal),
    createProductType: (request) => create<LogisticsCreatedResponse>('/logistics/product-types', request),
    changeProductType: (code, request, ifMatch) => write('PUT', productType(code), ifMatch, request),
    activateProductType: (code, ifMatch) => write('POST', `${productType(code)}/activate`, ifMatch),
    deactivateProductType: (code, ifMatch) => write('POST', `${productType(code)}/deactivate`, ifMatch),
    listShipmentTypes: (filter, options) => get('/logistics/shipment-types', { includeInactive: filter.includeInactive }, options?.signal),
    getShipmentType: (code, options) => get(shipmentType(code), undefined, options?.signal),
    createShipmentType: (request) => create<LogisticsCreatedResponse>('/logistics/shipment-types', request),
    changeShipmentType: (code, request, ifMatch) => write('PUT', shipmentType(code), ifMatch, request),
    activateShipmentType: (code, ifMatch) => write('POST', `${shipmentType(code)}/activate`, ifMatch),
    deactivateShipmentType: (code, ifMatch) => write('POST', `${shipmentType(code)}/deactivate`, ifMatch),
    // Clases IMO (API-MDM-005 0.6.0 §3.7 a §3.9): `includeInactive` viaja siempre, porque por omisión vale `true`; desactivar
    // sin motivo no lleva cuerpo; la importación sube el libro en `multipart/form-data` (DI-02 y DI-03).
    listDangerousGoodsClasses: (filter, options) => get('/logistics/dangerous-goods-classes', { includeInactive: filter.includeInactive }, options?.signal),
    getDangerousGoodsClass: (code, options) => get(dangerousGoodsClass(code), undefined, options?.signal),
    changeDangerousGoodsClass: (code, request, ifMatch) => write('PUT', dangerousGoodsClass(code), ifMatch, request),
    activateDangerousGoodsClass: (code, ifMatch) => write('POST', `${dangerousGoodsClass(code)}/activate`, ifMatch),
    deactivateDangerousGoodsClass: (code, request, ifMatch) => write('POST', `${dangerousGoodsClass(code)}/deactivate`, ifMatch, request.reason === null ? undefined : request),
    listDangerousGoodsDivisions: (filter, options) =>
      get('/logistics/dangerous-goods-divisions', { classCode: filter.classCode, includeInactive: filter.includeInactive }, options?.signal),
    getDangerousGoodsDivision: (code, options) => get(dangerousGoodsDivision(code), undefined, options?.signal),
    createDangerousGoodsDivision: (request) => create<LogisticsCreatedResponse>('/logistics/dangerous-goods-divisions', request),
    changeDangerousGoodsDivision: (code, request, ifMatch) => write('PUT', dangerousGoodsDivision(code), ifMatch, request),
    activateDangerousGoodsDivision: (code, ifMatch) => write('POST', `${dangerousGoodsDivision(code)}/activate`, ifMatch),
    deactivateDangerousGoodsDivision: (code, request, ifMatch) =>
      write('POST', `${dangerousGoodsDivision(code)}/deactivate`, ifMatch, request.reason === null ? undefined : request),
    downloadDangerousGoodsTemplate: async (options) =>
      (await transport.request('GET', `${dangerousGoodsImports}/template`, { accept: { mediaType: XLSX_MEDIA_TYPE }, ...(options?.signal === undefined ? {} : { signal: options.signal }) })).body as never,
    previewDangerousGoodsImport: async (file) => {
      const form = new FormData();
      form.append('file', file, file.name);
      return (await transport.request('POST', `${dangerousGoodsImports}/preview`, { body: form })).body as never;
    },
    executeDangerousGoodsImport: async (request) => {
      const form = new FormData();
      form.append('file', request.file, request.file.name);
      form.append('expectedSha256', request.expectedSha256);
      form.append('expectedCatalogVersion', String(request.expectedCatalogVersion));
      return (await transport.request('POST', `${dangerousGoodsImports}/execute`, { body: form })).body as never;
    },
    // --- Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 §4, PI-01 a PI-07) ---
    listPortInstitutions: (query, options) =>
      get(
        '/logistics/port-institutions',
        { search: query.search, unLocode: query.unLocode, institutionPartyId: query.institutionPartyId, status: query.status, limit: query.limit, cursor: query.cursor },
        options?.signal,
      ),
    getPortInstitution: (code, options) => get(portInstitution(code), undefined, options?.signal),
    // PI-02: lo opcional ausente se omite (el servidor arma el código y la descripción).
    createPortInstitution: (request) => create<LogisticsCreatedResponse>('/logistics/port-institutions', lean(request)),
    // PI-04: `gisisNumber: null` quita el GISIS, así que el nulo viaja.
    changePortInstitution: (code, request, ifMatch) => write('PUT', portInstitution(code), ifMatch, request),
    activatePortInstitution: (code, ifMatch) => write('POST', `${portInstitution(code)}/activate`, ifMatch),
    deactivatePortInstitution: (code, ifMatch) => write('POST', `${portInstitution(code)}/deactivate`, ifMatch),
    // PI-07: el archivo tal cual como `text/csv` (la web solo admite `.csv`; Windows lo declara a veces como Excel).
    // --- Naves y productos (API-MDM-005 0.8.0, VS-01 a VS-07 y PD-01 a PD-06): la ruta lleva el Guid ---
    listVessels: (query, options) =>
      get(
        '/logistics/vessels',
        {
          search: query.search,
          imoNumber: query.imoNumber,
          shippingLinePartyId: query.shippingLinePartyId,
          flagCountryCode: query.flagCountryCode,
          shippingLineEligibility: query.shippingLineEligibility,
          status: query.status,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),
    getVessel: (vesselId, options) => get(`/logistics/vessels/${encodeURIComponent(vesselId)}`, undefined, options?.signal),
    // VS-02: `callSign` y `mmsi` ausentes se omiten.
    createVessel: (request) => create<VesselCreatedResponse>('/logistics/vessels', lean(request)),
    // VS-04: `callSign: null` y `mmsi: null` los quitan, así que el nulo viaja.
    changeVessel: (vesselId, request, ifMatch) => write('PUT', `/logistics/vessels/${encodeURIComponent(vesselId)}`, ifMatch, request),
    activateVessel: (vesselId, ifMatch) => write('POST', `/logistics/vessels/${encodeURIComponent(vesselId)}/activate`, ifMatch),
    deactivateVessel: (vesselId, ifMatch) => write('POST', `/logistics/vessels/${encodeURIComponent(vesselId)}/deactivate`, ifMatch),
    correctVesselImo: (vesselId, request, ifMatch) => write('POST', `/logistics/vessels/${encodeURIComponent(vesselId)}/imo-correction`, ifMatch, request),
    listProducts: (query, options) =>
      get(
        '/logistics/products',
        {
          search: query.search,
          productTypeCode: query.productTypeCode,
          withoutProductTypes: query.withoutProductTypes,
          hsCode: query.hsCode,
          dangerousGoodsDivisionCode: query.dangerousGoodsDivisionCode,
          status: query.status,
          limit: query.limit,
          cursor: query.cursor,
        },
        options?.signal,
      ),
    getProduct: (productId, options) => get(`/logistics/products/${encodeURIComponent(productId)}`, undefined, options?.signal),
    createProduct: (request) => create<ProductCreatedResponse>('/logistics/products', lean(request)),
    // PD-04: los opcionales nulos los quitan, así que viajan.
    changeProduct: (productId, request, ifMatch) => write('PUT', `/logistics/products/${encodeURIComponent(productId)}`, ifMatch, request),
    activateProduct: (productId, ifMatch) => write('POST', `/logistics/products/${encodeURIComponent(productId)}/activate`, ifMatch),
    deactivateProduct: (productId, ifMatch) => write('POST', `/logistics/products/${encodeURIComponent(productId)}/deactivate`, ifMatch),
    importPortInstitutions: async (request) =>
      (await transport.request('POST', '/logistics/port-institutions/imports', { query: { dryRun: request.dryRun }, body: new Blob([request.file], { type: 'text/csv; charset=utf-8' }) })).body as never,

    // --- Tenant y sus sedes (API-MDM-001 1.0.0, T-01 a T-19) ---
    listTenants: (query, options) =>
      get('/tenants', { search: query.search, status: query.status, linked: query.linked, limit: query.limit, cursor: query.cursor }, options?.signal),
    registerTenant: (request) => create<CreatedResponse>('/tenants', lean(request)),
    getTenant: (tenantId, options) => get(tenant(tenantId), undefined, options?.signal),
    // Reemplazo completo: `identifier: null` retira el identificador propio, así que viaja aunque sea nulo.
    changeTenant: (tenantId, request, ifMatch) => write('PUT', tenant(tenantId), ifMatch, { name: request.name, identifier: request.identifier }),
    suspendTenant: (tenantId, ifMatch) => write('POST', `${tenant(tenantId)}/suspend`, ifMatch),
    activateTenant: (tenantId, ifMatch) => write('POST', `${tenant(tenantId)}/activate`, ifMatch),
    archiveTenant: (tenantId, ifMatch) => write('DELETE', tenant(tenantId), ifMatch),
    linkTenantOrganization: (tenantId, request, ifMatch) => write('POST', `${tenant(tenantId)}/link-organization`, ifMatch, request),
    unlinkTenantOrganization: (tenantId, ifMatch) => write('POST', `${tenant(tenantId)}/unlink-organization`, ifMatch),
    confirmTenantBranchProposal: (tenantId, ifMatch) => write('POST', `${tenant(tenantId)}/branch-proposal/confirm`, ifMatch),
    rejectTenantBranchProposal: (tenantId, ifMatch) => write('POST', `${tenant(tenantId)}/branch-proposal/reject`, ifMatch),
    openTenantBranch: (tenantId, request, ifMatch) => create<CreatedResponse>(`${tenant(tenantId)}/branches`, lean(request), ifMatch),
    changeTenantBranch: (tenantId, branchId, request, ifMatch) => write('PUT', tenantBranch(tenantId, branchId), ifMatch, lean(request)),
    deactivateTenantBranch: (tenantId, branchId, ifMatch) => write('POST', `${tenantBranch(tenantId, branchId)}/deactivate`, ifMatch),
    reactivateTenantBranch: (tenantId, branchId, ifMatch) => write('POST', `${tenantBranch(tenantId, branchId)}/reactivate`, ifMatch),
    closeTenantBranch: (tenantId, branchId, ifMatch) => write('DELETE', tenantBranch(tenantId, branchId), ifMatch),
  };
}
