import { catalogOf, parseClassificationScheme, parseEstablishmentKind, parseIdentifierScheme, parsePartyRoleType, parseRelationshipKind } from './catalogs.ts';
import { parseIdentifierSchemeCreatedResponse } from './identifier-schemes.ts';
import { parseExternalSystem, parseExternalSystemCreatedResponse } from './external-systems.ts';
import { parseCreatedResponse, parsePartyCreatedResponse, parseRoleTypeCreatedResponse, parseWriteResult, type MdmGateway } from './gateway.ts';
import { array, type Parser } from './parse.ts';
import { parseEstablishment, parseParty, parsePartyCursorPage, parsePartyPage } from './party.ts';
import { MdmContractError } from './problem.ts';
import { parsePlaceEstablishmentPage, parsePlaceLinkReport } from './place-link.ts';
import { parseExternalReferencePage, parsePartyRelationshipPage } from './relationships.ts';
import { parseRoleTypeImpact } from './role-types.ts';
import { parseContactType, parseContactTypeCreatedResponse, parsePartyContactsOf } from './contacts.ts';
import { parseRelationshipKindImpact } from './relationship-kinds.ts';
import {
  parseBusinessUnit,
  parseBusinessUnitAssignmentPage,
  parseBusinessUnitCreatedResponse,
  parsePartyBusinessUnitOf,
  parsePartyBusinessUnitsOf,
} from './business-units.ts';
import { parsePointProposals, parseSimilarLocations, parseSiteLocation, parseSiteLocationPage, parseSiteLocationTypes, parseSiteLocationUses } from './site-locations.ts';
import { parseFillingSiteBatch, parseFillingSiteKind, parseFillingZone, parseFillingSiteOf, parseFillingSitePage, parseFillingSitesOf } from './filling-sites.ts';
import {
  parseCodeScheme,
  parseCountry,
  parseCountryList,
  parseCorrespondencePage,
  parsePlace,
  parsePlaceCursorPage,
  parsePlacePage,
  parsePlaceResolution,
  parseSource,
  parseAddressFormat,
  parseTerritorialSchema,
  parseTradeLocationList,
  parseTradeLocationPage,
} from './geography.ts';
import { parseCountrySettings, parseCountrySettingsList, parseCurrencyList } from './regional.ts';
import { parseAffectedAddressPage, parsePostalZone, parsePostalZonePage, parseSuccession, parseSuccessionApproval, parseSuccessionPage } from './geo-changes.ts';
import { parseImportAccepted, parseImportBatch, parseImportBatchPage, parseImportDiffPage } from './geo-imports.ts';
import {
  parseDetractionCode,
  parseService,
  parseServiceCatalogEntry,
  parseServiceExternalReferenceList,
  parseServiceHistoryPage,
  parseServicePage,
  parseTaxAffectationType,
  parseUnitOfMeasure,
  parseUsageCreatedResponse,
  serviceCatalogOf,
} from './services.ts';
import { parseServiceCatalogCreatedResponse } from './service-catalog-maintenance.ts';
import { parseServiceUsageAssignmentListOf, parseServiceUsageAssignmentPage } from './service-usage-assignments.ts';
import { parseTaxCatalogCreatedResponse } from './tax-catalogs.ts';
import { parseTenant, parseTenantPage } from './tenants.ts';
import {
  parseContainerSize,
  parseContainerSizeList,
  parseContainerTechnology,
  parseContainerTechnologyList,
  parseProductType,
  parseProductTypeList,
  parseShipmentType,
  parseShipmentTypeList,
  parseContainerType,
  parseContainerTypeList,
  parseLogisticsCreatedResponse,
  parseOperationRegime,
  parseOperationRegimeList,
  parseOperationType,
  parseOperationTypeList,
} from './logistics.ts';
import { parseDangerousGoodsImportResult, parseXlsxBlob } from './dangerous-goods-imports.ts';
import { parseDangerousGoodsClass, parseDangerousGoodsClassList, parseDangerousGoodsCreatedResponse, parseDangerousGoodsDivision, parseDangerousGoodsDivisionList } from './dangerous-goods.ts';
import { parsePortInstitutionCreated, parsePortInstitutionDetail, parsePortInstitutionImportReport, parsePortInstitutionPage } from './port-institutions.ts';
import { parseVesselCreated, parseVesselDetail, parseVesselPage } from './vessels.ts';
import { parseProductCreated, parseProductDetail, parseProductPage } from './products.ts';

let sequence = 0;

function correlation(): string {
  sequence += 1;
  return `mdm-contrato-${String(sequence).padStart(4, '0')}`;
}

/** Valida la respuesta de una operación; si no cumple el contrato, falla cerrado con `MdmContractError`. */
async function checked<T>(operation: string, parser: Parser<T>, response: Promise<unknown>): Promise<T> {
  const result = parser(await response, '$');
  if (!result.ok) throw new MdmContractError(operation, `${result.path}: se esperaba ${result.expected}`, correlation());
  return result.value;
}

const created = parseCreatedResponse;
const written = parseWriteResult;

/**
 * Frontera validada (ADR-0109 P-FE-06): envuelve cualquier implementación de `MdmGateway` —el mock hoy, el
 * cliente HTTP mañana— y comprueba en tiempo de ejecución cada respuesta antes de que llegue a la interfaz.
 * Los errores del servidor pasan tal cual: ya son `MdmProblemError` validados por quien los produce.
 */
export function withResponseValidation(base: MdmGateway): MdmGateway {
  return {
    listCountries: (filter, options) => checked('CO-01', parseCountryList, base.listCountries(filter, options)),
    getCountry: (countryCode, options) => checked('CO-03', parseCountry, base.getCountry(countryCode, options)),
    registerCountry: (request) => checked('CO-02', created, base.registerCountry(request)),
    updateCountry: (countryCode, request, ifMatch) => checked('CO-04', written, base.updateCountry(countryCode, request, ifMatch)),
    getTerritorialSchema: (countryCode, options) =>
      checked('CO-05', parseTerritorialSchema, base.getTerritorialSchema(countryCode, options)),
    getAddressFormat: (countryCode, options) => checked('CO-08', parseAddressFormat, base.getAddressFormat(countryCode, options)),
    declareTerritorialSchema: (countryCode, input) =>
      checked('CO-06', written, base.declareTerritorialSchema(countryCode, input)),
    changeTerritorialSchema: (countryCode, input, ifMatch) =>
      checked('CO-06', written, base.changeTerritorialSchema(countryCode, input, ifMatch)),
    listCountrySettings: (options) => checked('RS-01', parseCountrySettingsList, base.listCountrySettings(options)),
    getCountrySettings: (countryCode, options) => checked('RS-02', parseCountrySettings, base.getCountrySettings(countryCode, options)),
    saveCountrySettings: (countryCode, input, ifMatch) => checked('RS-03', written, base.saveCountrySettings(countryCode, input, ifMatch)),
    listCurrencies: (filter, options) => checked('RS-04', parseCurrencyList, base.listCurrencies(filter, options)),
    searchPlaces: (query, options) => checked('PL-01', parsePlacePage, base.searchPlaces(query, options)),
    searchPlacesByCursor: (query, options) => checked('PL-01', parsePlaceCursorPage, base.searchPlacesByCursor(query, options)),
    resolvePlace: (query, options) => checked('PL-02', parsePlaceResolution, base.resolvePlace(query, options)),
    getPlace: (placeId, options) => checked('PL-04', parsePlace, base.getPlace(placeId, options)),
    registerPlace: (request) => checked('PL-03', created, base.registerPlace(request)),
    correctOfficialName: (placeId, request, ifMatch) =>
      checked('PL-05', written, base.correctOfficialName(placeId, request, ifMatch)),
    addPlaceName: (placeId, request, ifMatch) => checked('PL-07', created, base.addPlaceName(placeId, request, ifMatch)),
    expirePlaceName: (placeId, nameId, request, ifMatch) => checked('PL-08', written, base.expirePlaceName(placeId, nameId, request, ifMatch)),
    deactivatePlace: (placeId, request, ifMatch) =>
      checked('PL-09', written, base.deactivatePlace(placeId, request, ifMatch)),
    reactivatePlace: (placeId, request, ifMatch) =>
      checked('PL-10', written, base.reactivatePlace(placeId, request, ifMatch)),
    movePlace: (placeId, request, ifMatch) => checked('PL-12', written, base.movePlace(placeId, request, ifMatch)),
    putGeoReference: (placeId, input, ifMatch) => checked('PL-13', written, base.putGeoReference(placeId, input, ifMatch)),
    addPlaceCode: (placeId, request, ifMatch) =>
      checked('CD-02', created, base.addPlaceCode(placeId, request, ifMatch)),
    expirePlaceCode: (placeId, codeId, request, ifMatch) =>
      checked('CD-03', written, base.expirePlaceCode(placeId, codeId, request, ifMatch)),
    listCorrespondences: (query, options) =>
      checked('CR-01', parseCorrespondencePage, base.listCorrespondences(query, options)),
    registerCorrespondence: (request) =>
      checked('CR-02', created, base.registerCorrespondence(request)),
    expireCorrespondence: (correspondenceId, request, ifMatch) =>
      checked('CR-04', written, base.expireCorrespondence(correspondenceId, request, ifMatch)),
    searchTradeLocations: (query, options) =>
      checked('TL-01', parseTradeLocationPage, base.searchTradeLocations(query, options)),
    registerTradeLocation: (request) => checked('TL-02', created, base.registerTradeLocation(request)),
    updateTradeAttributes: (placeId, request, ifMatch) => checked('TL-04', written, base.updateTradeAttributes(placeId, request, ifMatch)),
    listSites: (placeId, options) => checked('TL-06', parseTradeLocationList, base.listSites(placeId, options)),
    listSuccessions: (query, options) => checked('SU-01', parseSuccessionPage, base.listSuccessions(query, options)),
    proposeSuccession: (request) => checked('SU-02', created, base.proposeSuccession(request)),
    getSuccession: (successionId, options) => checked('SU-03', parseSuccession, base.getSuccession(successionId, options)),
    approveSuccession: (successionId, request, ifMatch) => checked('SU-04', parseSuccessionApproval, base.approveSuccession(successionId, request, ifMatch)),
    rejectSuccession: (successionId, request, ifMatch) => checked('SU-05', written, base.rejectSuccession(successionId, request, ifMatch)),
    listAffectedAddresses: (successionId, query, options) => checked('SU-06', parseAffectedAddressPage, base.listAffectedAddresses(successionId, query, options)),
    resolveAffectedAddress: (successionId, reviewId, request, ifMatch) =>
      checked('SU-07', written, base.resolveAffectedAddress(successionId, reviewId, request, ifMatch)),
    retrySuccessionParticipant: (successionId, participantId, request, ifMatch) =>
      checked('SU-08', written, base.retrySuccessionParticipant(successionId, participantId, request, ifMatch)),
    listPostalZones: (query, options) => checked('PZ-01', parsePostalZonePage, base.listPostalZones(query, options)),
    registerPostalZone: (request) => checked('PZ-02', created, base.registerPostalZone(request)),
    getPostalZone: (postalZoneId, options) => checked('PZ-03', parsePostalZone, base.getPostalZone(postalZoneId, options)),
    replacePostalZonePlaces: (postalZoneId, placeIds, ifMatch) => checked('PZ-04', written, base.replacePostalZonePlaces(postalZoneId, placeIds, ifMatch)),
    expirePostalZone: (postalZoneId, request, ifMatch) => checked('PZ-05', written, base.expirePostalZone(postalZoneId, request, ifMatch)),
    listImports: (query, options) => checked('IM-01', parseImportBatchPage, base.listImports(query, options)),
    uploadImport: (request) => checked('IM-02', parseImportAccepted, base.uploadImport(request)),
    getImport: (importId, options) => checked('IM-03', parseImportBatch, base.getImport(importId, options)),
    listImportDiffs: (importId, query, options) => checked('IM-04', parseImportDiffPage, base.listImportDiffs(importId, query, options)),
    decideImportDiffs: (importId, request, ifMatch) => checked('IM-05', written, base.decideImportDiffs(importId, request, ifMatch)),
    approveImport: (importId, request, ifMatch) => checked('IM-06', parseImportAccepted, base.approveImport(importId, request, ifMatch)),
    rejectImport: (importId, request, ifMatch) => checked('IM-07', written, base.rejectImport(importId, request, ifMatch)),
    registerSite: (placeId, request) => checked('TL-05', created, base.registerSite(placeId, request)),
    listCodeSchemes: (filter, options) =>
      checked('SC-01', catalogOf(parseCodeScheme), base.listCodeSchemes(filter, options)),
    getCodeScheme: (schemeCode, options) => checked('SC-03', parseCodeScheme, base.getCodeScheme(schemeCode, options)),
    registerCodeScheme: (request) => checked('SC-02', created, base.registerCodeScheme(request)),
    updateCodeScheme: (schemeCode, input, ifMatch) => checked('SC-04', written, base.updateCodeScheme(schemeCode, input, ifMatch)),
    deactivateCodeScheme: (schemeCode, request, ifMatch) => checked('SC-05', written, base.deactivateCodeScheme(schemeCode, request, ifMatch)),
    activateCodeScheme: (schemeCode, request, ifMatch) => checked('SC-06', written, base.activateCodeScheme(schemeCode, request, ifMatch)),
    listSources: (options) => checked('SL-01', catalogOf(parseSource), base.listSources(options)),
    getSource: (sourceCode, options) => checked('SL-03', parseSource, base.getSource(sourceCode, options)),
    registerSource: (request) => checked('SL-02', created, base.registerSource(request)),
    updateSourceLicense: (sourceCode, request, ifMatch) => checked('SL-04', written, base.updateSourceLicense(sourceCode, request, ifMatch)),
    listParties: (query, options) => checked('P-01', parsePartyPage, base.listParties(query, options)),
    listPartiesByCursor: (query, options) => checked('P-01', parsePartyCursorPage, base.listPartiesByCursor(query, options)),
    getParty: (partyId, options) => checked('P-03', parseParty, base.getParty(partyId, options)),
    registerParty: (request) => checked('P-02', parsePartyCreatedResponse, base.registerParty(request)),
    renameParty: (partyId, request, ifMatch) => checked('P-04', written, base.renameParty(partyId, request, ifMatch)),
    suspendParty: (partyId, request, ifMatch) => checked('P-05', written, base.suspendParty(partyId, request, ifMatch)),
    activateParty: (partyId, request, ifMatch) => checked('P-06', written, base.activateParty(partyId, request, ifMatch)),
    archiveParty: (partyId, ifMatch) => checked('P-07', written, base.archiveParty(partyId, ifMatch)),
    addIdentifier: (partyId, request, ifMatch) => checked('P-09', created, base.addIdentifier(partyId, request, ifMatch)),
    expireIdentifier: (partyId, identifierId, request, ifMatch) =>
      checked('P-10', written, base.expireIdentifier(partyId, identifierId, request, ifMatch)),
    assignRole: (partyId, request, ifMatch) => checked('P-12', created, base.assignRole(partyId, request, ifMatch)),
    suspendRole: (partyId, roleId, request, ifMatch) => checked('P-13', written, base.suspendRole(partyId, roleId, request, ifMatch)),
    activateRole: (partyId, roleId, request, ifMatch) => checked('P-14', written, base.activateRole(partyId, roleId, request, ifMatch)),
    terminateRole: (partyId, roleId, request, ifMatch) => checked('P-15', written, base.terminateRole(partyId, roleId, request, ifMatch)),
    classifyParty: (partyId, request, ifMatch) => checked('P-30', created, base.classifyParty(partyId, request, ifMatch)),
    endClassification: (partyId, classificationId, request, ifMatch) =>
      checked('P-31', written, base.endClassification(partyId, classificationId, request, ifMatch)),
    listClassificationSchemes: (options) => checked('C-37', catalogOf(parseClassificationScheme), base.listClassificationSchemes(options)),
    listEstablishments: (partyId, status, options) => checked('P-16', array(parseEstablishment), base.listEstablishments(partyId, status, options)),
    openEstablishment: (partyId, request, ifMatch) => checked('P-18', created, base.openEstablishment(partyId, request, ifMatch)),
    changeEstablishment: (partyId, establishmentId, request, ifMatch) =>
      checked('P-19', written, base.changeEstablishment(partyId, establishmentId, request, ifMatch)),
    deactivateEstablishment: (partyId, establishmentId, request, ifMatch) =>
      checked('P-20', written, base.deactivateEstablishment(partyId, establishmentId, request, ifMatch)),
    reactivateEstablishment: (partyId, establishmentId, request, ifMatch) =>
      checked('P-21', written, base.reactivateEstablishment(partyId, establishmentId, request, ifMatch)),
    closeEstablishment: (partyId, establishmentId, ifMatch) => checked('P-22', written, base.closeEstablishment(partyId, establishmentId, ifMatch)),
    reportEstablishmentsWithoutPlace: (limit, options) => checked('P-23', parsePlaceLinkReport, base.reportEstablishmentsWithoutPlace(limit, options)),
    linkEstablishmentPlaces: (request, limit) => checked('P-24', parsePlaceLinkReport, base.linkEstablishmentPlaces(request, limit)),
    listEstablishmentsByPlace: (placeId, query, options) =>
      checked('P-25', parsePlaceEstablishmentPage, base.listEstablishmentsByPlace(placeId, query, options)),
    // Ubicaciones (API-MDM-007, LO-01 a LO-12).
    listSiteLocations: (query, options) => checked('LO-01', parseSiteLocationPage, base.listSiteLocations(query, options)),
    registerSiteLocation: (request) => checked('LO-02', created, base.registerSiteLocation(request)),
    getSiteLocation: (locationId, options) => checked('LO-03', parseSiteLocation, base.getSiteLocation(locationId, options)),
    changeSiteLocation: (locationId, request, ifMatch) => checked('LO-04', written, base.changeSiteLocation(locationId, request, ifMatch)),
    deactivateSiteLocation: (locationId, request, ifMatch) => checked('LO-05', written, base.deactivateSiteLocation(locationId, request, ifMatch)),
    activateSiteLocation: (locationId, request, ifMatch) => checked('LO-06', written, base.activateSiteLocation(locationId, request, ifMatch)),
    addSiteLocationIdentifier: (locationId, request, ifMatch) => checked('LO-07', created, base.addSiteLocationIdentifier(locationId, request, ifMatch)),
    endSiteLocationIdentifier: (ref, request, ifMatch) => checked('LO-08', written, base.endSiteLocationIdentifier(ref, request, ifMatch)),
    listSiteLocationUses: (locationId, options) => checked('LO-09', parseSiteLocationUses, base.listSiteLocationUses(locationId, options)),
    findSimilarSiteLocations: (query, options) => checked('LO-10', parseSimilarLocations, base.findSimilarSiteLocations(query, options)),
    listSiteLocationTypes: (options) => checked('LO-11', parseSiteLocationTypes, base.listSiteLocationTypes(options)),
    proposeSiteLocationPoints: (request) => checked('LO-12', parsePointProposals, base.proposeSiteLocationPoints(request)),
    listRelationships: (query, options) => checked('R-01', parsePartyRelationshipPage, base.listRelationships(query, options)),
    startRelationship: (request) => checked('R-02', created, base.startRelationship(request)),
    endRelationship: (relationshipId, request, ifMatch) => checked('R-04', written, base.endRelationship(relationshipId, request, ifMatch)),
    listExternalReferences: (query, options) => checked('X-01', parseExternalReferencePage, base.listExternalReferences(query, options)),
    linkExternalReference: (request) => checked('X-02', created, base.linkExternalReference(request)),
    unlinkExternalReference: (externalReferenceId, ifMatch) => checked('X-04', written, base.unlinkExternalReference(externalReferenceId, ifMatch)),
    listIdentifierSchemes: (filter, options) => checked('C-01', catalogOf(parseIdentifierScheme), base.listIdentifierSchemes(filter, options)),
    listRoleTypes: (filter, options) => checked('C-02', catalogOf(parsePartyRoleType), base.listRoleTypes(filter, options)),
    getRoleType: (code, options) => checked('C-32', parsePartyRoleType, base.getRoleType(code, options)),
    getIdentifierScheme: (code, options) => checked('C-33', parseIdentifierScheme, base.getIdentifierScheme(code, options)),
    getRoleTypeImpact: (code, query, options) => checked('C-18', parseRoleTypeImpact, base.getRoleTypeImpact(code, query, options)),
    listEstablishmentKinds: (options) => checked('C-03', catalogOf(parseEstablishmentKind), base.listEstablishmentKinds(options)),
    listRelationshipKinds: (options) => checked('C-04', catalogOf(parseRelationshipKind), base.listRelationshipKinds(options)),
    createRoleType: (request) => checked('C-05', parseRoleTypeCreatedResponse, base.createRoleType(request)),
    changeRoleType: (code, request, ifMatch) => checked('C-06', written, base.changeRoleType(code, request, ifMatch)),
    deactivateRoleType: (code, request, ifMatch) => checked('C-07', written, base.deactivateRoleType(code, request, ifMatch)),
    activateRoleType: (code, request, ifMatch) => checked('C-08', written, base.activateRoleType(code, request, ifMatch)),
    changeRelationshipKindRoleRules: (code, request, ifMatch) => checked('C-24', written, base.changeRelationshipKindRoleRules(code, request, ifMatch)),
    getRelationshipKindImpact: (code, query, options) => checked('C-25', parseRelationshipKindImpact, base.getRelationshipKindImpact(code, query, options)),
    listExternalSystems: (filter, options) => checked('C-09', catalogOf(parseExternalSystem), base.listExternalSystems(filter, options)),
    getExternalSystem: (code, options) => checked('C-35', parseExternalSystem, base.getExternalSystem(code, options)),
    createExternalSystem: (request) => checked('C-10', parseExternalSystemCreatedResponse, base.createExternalSystem(request)),
    changeExternalSystem: (code, request, ifMatch) => checked('C-11', written, base.changeExternalSystem(code, request, ifMatch)),
    deactivateExternalSystem: (code, ifMatch) => checked('C-12', written, base.deactivateExternalSystem(code, ifMatch)),
    activateExternalSystem: (code, ifMatch) => checked('C-13', written, base.activateExternalSystem(code, ifMatch)),
    createIdentifierScheme: (request) => checked('C-14', parseIdentifierSchemeCreatedResponse, base.createIdentifierScheme(request)),
    changeIdentifierScheme: (code, request, ifMatch) => checked('C-15', written, base.changeIdentifierScheme(code, request, ifMatch)),
    deactivateIdentifierScheme: (code, ifMatch) => checked('C-16', written, base.deactivateIdentifierScheme(code, ifMatch)),
    activateIdentifierScheme: (code, ifMatch) => checked('C-17', written, base.activateIdentifierScheme(code, ifMatch)),
    // Maestro de servicios (API-MDM-004): los 29 `operationId`.
    listServices: (query, options) => checked('S-01', parseServicePage, base.listServices(query, options)),
    createService: (request) => checked('S-02', created, base.createService(request)),
    getService: (serviceId, options) => checked('S-03', parseService, base.getService(serviceId, options)),
    updateService: (serviceId, request, ifMatch) => checked('S-04', written, base.updateService(serviceId, request, ifMatch)),
    discardService: (serviceId, request, ifMatch) => checked('S-05', written, base.discardService(serviceId, request, ifMatch)),
    requestServiceActivation: (serviceId, request, ifMatch) => checked('S-06', written, base.requestServiceActivation(serviceId, request, ifMatch)),
    withdrawServiceActivationRequest: (serviceId, request, ifMatch) =>
      checked('S-07', written, base.withdrawServiceActivationRequest(serviceId, request, ifMatch)),
    approveServiceActivation: (serviceId, request, ifMatch) => checked('S-08', written, base.approveServiceActivation(serviceId, request, ifMatch)),
    rejectServiceActivation: (serviceId, request, ifMatch) => checked('S-09', written, base.rejectServiceActivation(serviceId, request, ifMatch)),
    blockService: (serviceId, request, ifMatch) => checked('S-10', written, base.blockService(serviceId, request, ifMatch)),
    unblockService: (serviceId, request, ifMatch) => checked('S-11', written, base.unblockService(serviceId, request, ifMatch)),
    discontinueService: (serviceId, request, ifMatch) => checked('S-12', written, base.discontinueService(serviceId, request, ifMatch)),
    addServiceUsage: (serviceId, request, ifMatch) => checked('S-13', parseUsageCreatedResponse, base.addServiceUsage(serviceId, request, ifMatch)),
    updateServiceUsage: (serviceId, kind, request, ifMatch) => checked('S-14', written, base.updateServiceUsage(serviceId, kind, request, ifMatch)),
    removeServiceUsage: (serviceId, kind, ifMatch) => checked('S-15', written, base.removeServiceUsage(serviceId, kind, ifMatch)),
    blockServiceUsage: (serviceId, kind, request, ifMatch) => checked('S-16', written, base.blockServiceUsage(serviceId, kind, request, ifMatch)),
    unblockServiceUsage: (serviceId, kind, request, ifMatch) => checked('S-17', written, base.unblockServiceUsage(serviceId, kind, request, ifMatch)),
    addServiceTaxTreatment: (serviceId, kind, request, ifMatch) => checked('S-18', created, base.addServiceTaxTreatment(serviceId, kind, request, ifMatch)),
    endServiceTaxTreatment: (target, request, ifMatch) => checked('S-19', written, base.endServiceTaxTreatment(target, request, ifMatch)),
    removeServiceTaxTreatment: (target, ifMatch) => checked('S-20', written, base.removeServiceTaxTreatment(target, ifMatch)),
    listServiceHistory: (serviceId, query, options) => checked('S-21', parseServiceHistoryPage, base.listServiceHistory(serviceId, query, options)),
    listServiceExternalReferences: (serviceId, options) =>
      checked('S-22', parseServiceExternalReferenceList(serviceId), base.listServiceExternalReferences(serviceId, options)),
    linkServiceExternalReference: (serviceId, request) => checked('S-23', created, base.linkServiceExternalReference(serviceId, request)),
    unlinkServiceExternalReference: (serviceId, referenceId, request, ifMatch) =>
      checked('S-24', written, base.unlinkServiceExternalReference(serviceId, referenceId, request, ifMatch)),
    // Asociaciones del uso con empresa y unidad (S-25 a S-28, 0.12.0).
    listServiceUsageAssignments: (serviceId, kind, query, options) =>
      checked('S-25', parseServiceUsageAssignmentListOf(serviceId, kind), base.listServiceUsageAssignments(serviceId, kind, query, options)),
    addServiceUsageAssignment: (serviceId, kind, request, ifMatch) => checked('S-26', created, base.addServiceUsageAssignment(serviceId, kind, request, ifMatch)),
    endServiceUsageAssignment: (target, request, ifMatch) => checked('S-27', written, base.endServiceUsageAssignment(target, request, ifMatch)),
    searchServiceUsageAssignments: (query, options) => checked('S-28', parseServiceUsageAssignmentPage, base.searchServiceUsageAssignments(query, options)),
    listServiceCategories: (filter, options) => checked('SC-01', serviceCatalogOf(parseServiceCatalogEntry), base.listServiceCategories(filter, options)),
    listUnitsOfMeasure: (filter, options) => checked('SC-02', serviceCatalogOf(parseUnitOfMeasure), base.listUnitsOfMeasure(filter, options)),
    listTaxAffectationTypes: (filter, options) => checked('SC-03', serviceCatalogOf(parseTaxAffectationType), base.listTaxAffectationTypes(filter, options)),
    listDetractionCodes: (filter, options) => checked('SC-04', serviceCatalogOf(parseDetractionCode), base.listDetractionCodes(filter, options)),
    listAdditionalDataProfiles: (filter, options) =>
      checked('SC-05', serviceCatalogOf(parseServiceCatalogEntry), base.listAdditionalDataProfiles(filter, options)),
    // Mantenimiento de categorías (SC-06 a SC-10) y unidades de medida (SC-11 a SC-15), PROPUESTA.
    getServiceCategory: (code, options) => checked('SC-06', parseServiceCatalogEntry, base.getServiceCategory(code, options)),
    createServiceCategory: (request) => checked('SC-07', parseServiceCatalogCreatedResponse, base.createServiceCategory(request)),
    changeServiceCategory: (code, request, ifMatch) => checked('SC-08', written, base.changeServiceCategory(code, request, ifMatch)),
    activateServiceCategory: (code, ifMatch) => checked('SC-09', written, base.activateServiceCategory(code, ifMatch)),
    deactivateServiceCategory: (code, ifMatch) => checked('SC-10', written, base.deactivateServiceCategory(code, ifMatch)),
    getUnitOfMeasure: (code, options) => checked('SC-11', parseUnitOfMeasure, base.getUnitOfMeasure(code, options)),
    createUnitOfMeasure: (request) => checked('SC-12', parseServiceCatalogCreatedResponse, base.createUnitOfMeasure(request)),
    changeUnitOfMeasure: (code, request, ifMatch) => checked('SC-13', written, base.changeUnitOfMeasure(code, request, ifMatch)),
    activateUnitOfMeasure: (code, ifMatch) => checked('SC-14', written, base.activateUnitOfMeasure(code, ifMatch)),
    deactivateUnitOfMeasure: (code, ifMatch) => checked('SC-15', written, base.deactivateUnitOfMeasure(code, ifMatch)),
    // Catálogos tributarios (0.10.0, SC-16 a SC-25).
    getTaxAffectationType: (key, options) => checked('SC-17', parseTaxAffectationType, base.getTaxAffectationType(key, options)),
    createTaxAffectationType: (request) => checked('SC-16', parseTaxCatalogCreatedResponse, base.createTaxAffectationType(request)),
    changeTaxAffectationType: (key, request, ifMatch) => checked('SC-18', written, base.changeTaxAffectationType(key, request, ifMatch)),
    activateTaxAffectationType: (key, ifMatch) => checked('SC-19', written, base.activateTaxAffectationType(key, ifMatch)),
    deactivateTaxAffectationType: (key, ifMatch) => checked('SC-20', written, base.deactivateTaxAffectationType(key, ifMatch)),
    getDetractionCode: (key, options) => checked('SC-22', parseDetractionCode, base.getDetractionCode(key, options)),
    createDetractionCode: (request) => checked('SC-21', parseTaxCatalogCreatedResponse, base.createDetractionCode(request)),
    changeDetractionCode: (key, request, ifMatch) => checked('SC-23', written, base.changeDetractionCode(key, request, ifMatch)),
    activateDetractionCode: (key, ifMatch) => checked('SC-24', written, base.activateDetractionCode(key, ifMatch)),
    deactivateDetractionCode: (key, ifMatch) => checked('SC-25', written, base.deactivateDetractionCode(key, ifMatch)),
    // Catálogos de operación logística (API-MDM-005 0.2.0, OT-01 a OT-06 y RG-01 a RG-06).
    listOperationTypes: (filter, options) => checked('OT-01', parseOperationTypeList, base.listOperationTypes(filter, options)),
    getOperationType: (code, options) => checked('OT-03', parseOperationType, base.getOperationType(code, options)),
    createOperationType: (request) => checked('OT-02', parseLogisticsCreatedResponse, base.createOperationType(request)),
    changeOperationType: (code, request, ifMatch) => checked('OT-04', written, base.changeOperationType(code, request, ifMatch)),
    activateOperationType: (code, ifMatch) => checked('OT-05', written, base.activateOperationType(code, ifMatch)),
    deactivateOperationType: (code, request, ifMatch) => checked('OT-06', written, base.deactivateOperationType(code, request, ifMatch)),
    listOperationRegimes: (filter, options) => checked('RG-01', parseOperationRegimeList, base.listOperationRegimes(filter, options)),
    getOperationRegime: (code, options) => checked('RG-03', parseOperationRegime, base.getOperationRegime(code, options)),
    createOperationRegime: (request) => checked('RG-02', parseLogisticsCreatedResponse, base.createOperationRegime(request)),
    changeOperationRegime: (code, request, ifMatch) => checked('RG-04', written, base.changeOperationRegime(code, request, ifMatch)),
    activateOperationRegime: (code, ifMatch) => checked('RG-05', written, base.activateOperationRegime(code, ifMatch)),
    deactivateOperationRegime: (code, ifMatch) => checked('RG-06', written, base.deactivateOperationRegime(code, ifMatch)),
    // Contactos de la organización (P-26 a P-29) y su catálogo (C-19 a C-23), API-MDM-002 0.20.0, ADR-0294.
    listContacts: (partyId, filter, options) => checked('P-26', parsePartyContactsOf(partyId), base.listContacts(partyId, filter, options)),
    addContact: (partyId, request, ifMatch) => checked('P-27', created, base.addContact(partyId, request, ifMatch)),
    changeContact: (partyId, contactId, request, ifMatch) => checked('P-28', written, base.changeContact(partyId, contactId, request, ifMatch)),
    deactivateContact: (partyId, contactId, request, ifMatch) => checked('P-29', written, base.deactivateContact(partyId, contactId, request, ifMatch)),
    listContactTypes: (filter, options) => checked('C-19', catalogOf(parseContactType), base.listContactTypes(filter, options)),
    getContactType: (code, options) => checked('C-34', parseContactType, base.getContactType(code, options)),
    createContactType: (request) => checked('C-20', parseContactTypeCreatedResponse, base.createContactType(request)),
    changeContactType: (code, request, ifMatch) => checked('C-21', written, base.changeContactType(code, request, ifMatch)),
    deactivateContactType: (code, ifMatch) => checked('C-22', written, base.deactivateContactType(code, ifMatch)),
    activateContactType: (code, ifMatch) => checked('C-23', written, base.activateContactType(code, ifMatch)),

    // Lugares y zonas de llenado del establecimiento (F-01 a F-15 y C-26, API-MDM-002 0.23.0 §3.12), PROP-MDM-005 (D-961).
    listFillingSites: (partyId, establishmentId, status, options) =>
      checked('F-01', parseFillingSitesOf(partyId, establishmentId), base.listFillingSites(partyId, establishmentId, status, options)),
    getFillingSite: (ref, options) => checked('F-02', parseFillingSiteOf(ref.partyId, ref.establishmentId), base.getFillingSite(ref, options)),
    openFillingSite: (partyId, establishmentId, request, ifMatch) => checked('F-03', created, base.openFillingSite(partyId, establishmentId, request, ifMatch)),
    changeFillingSite: (ref, request, ifMatch) => checked('F-04', written, base.changeFillingSite(ref, request, ifMatch)),
    deactivateFillingSite: (ref, request, ifMatch) => checked('F-05', written, base.deactivateFillingSite(ref, request, ifMatch)),
    reactivateFillingSite: (ref, request, ifMatch) => checked('F-06', written, base.reactivateFillingSite(ref, request, ifMatch)),
    closeFillingSite: (ref, ifMatch) => checked('F-07', written, base.closeFillingSite(ref, ifMatch)),
    addFillingZone: (ref, request, ifMatch) => checked('F-08', created, base.addFillingZone(ref, request, ifMatch)),
    changeFillingZone: (ref, request, ifMatch) => checked('F-09', written, base.changeFillingZone(ref, request, ifMatch)),
    deactivateFillingZone: (ref, ifMatch) => checked('F-10', written, base.deactivateFillingZone(ref, ifMatch)),
    reactivateFillingZone: (ref, ifMatch) => checked('F-11', written, base.reactivateFillingZone(ref, ifMatch)),
    getFillingZone: (ref, options) => checked('F-15', parseFillingZone, base.getFillingZone(ref, options)),
    searchFillingSites: (query, options) => checked('F-12', parseFillingSitePage, base.searchFillingSites(query, options)),
    getFillingSitesBatch: (ids, options) => checked('F-13', parseFillingSiteBatch, base.getFillingSitesBatch(ids, options)),
    listFillingSitesByPlace: (placeId, query, options) => checked('F-14', parseFillingSitePage, base.listFillingSitesByPlace(placeId, query, options)),
    listFillingSiteKinds: (options) => checked('C-26', catalogOf(parseFillingSiteKind), base.listFillingSiteKinds(options)),
    // Unidades de negocio (PROP-MDM-006 §5.1): catálogo C-27 a C-31, asignaciones BU-01 a BU-05 y consulta BU-06.
    listBusinessUnits: (filter, options) => checked('C-27', catalogOf(parseBusinessUnit), base.listBusinessUnits(filter, options)),
    getBusinessUnit: (code, options) => checked('C-36', parseBusinessUnit, base.getBusinessUnit(code, options)),
    createBusinessUnit: (request) => checked('C-28', parseBusinessUnitCreatedResponse, base.createBusinessUnit(request)),
    changeBusinessUnit: (code, request, ifMatch) => checked('C-29', written, base.changeBusinessUnit(code, request, ifMatch)),
    deactivateBusinessUnit: (code, ifMatch) => checked('C-30', written, base.deactivateBusinessUnit(code, ifMatch)),
    activateBusinessUnit: (code, ifMatch) => checked('C-31', written, base.activateBusinessUnit(code, ifMatch)),
    listPartyBusinessUnits: (partyId, query, options) => checked('BU-01', parsePartyBusinessUnitsOf(partyId), base.listPartyBusinessUnits(partyId, query, options)),
    getPartyBusinessUnit: (partyId, assignmentId, options) =>
      checked('BU-02', parsePartyBusinessUnitOf(partyId, assignmentId), base.getPartyBusinessUnit(partyId, assignmentId, options)),
    assignBusinessUnit: (partyId, request, ifMatch) => checked('BU-03', created, base.assignBusinessUnit(partyId, request, ifMatch)),
    changeBusinessUnitAssignment: (partyId, assignmentId, request, ifMatch) =>
      checked('BU-04', written, base.changeBusinessUnitAssignment(partyId, assignmentId, request, ifMatch)),
    endBusinessUnitAssignment: (partyId, assignmentId, request, ifMatch) => checked('BU-05', written, base.endBusinessUnitAssignment(partyId, assignmentId, request, ifMatch)),
    searchBusinessUnitAssignments: (query, options) => checked('BU-06', parseBusinessUnitAssignmentPage, base.searchBusinessUnitAssignments(query, options)),
    // Catálogos de contenedor (API-MDM-005 0.3.0, CT, CZ y CX).
    listContainerTypes: (filter, options) => checked('CT-01', parseContainerTypeList, base.listContainerTypes(filter, options)),
    getContainerType: (code, options) => checked('CT-03', parseContainerType, base.getContainerType(code, options)),
    createContainerType: (request) => checked('CT-02', parseLogisticsCreatedResponse, base.createContainerType(request)),
    changeContainerType: (code, request, ifMatch) => checked('CT-04', written, base.changeContainerType(code, request, ifMatch)),
    activateContainerType: (code, ifMatch) => checked('CT-05', written, base.activateContainerType(code, ifMatch)),
    deactivateContainerType: (code, ifMatch) => checked('CT-06', written, base.deactivateContainerType(code, ifMatch)),
    listContainerSizes: (filter, options) => checked('CZ-01', parseContainerSizeList, base.listContainerSizes(filter, options)),
    getContainerSize: (code, options) => checked('CZ-03', parseContainerSize, base.getContainerSize(code, options)),
    createContainerSize: (request) => checked('CZ-02', parseLogisticsCreatedResponse, base.createContainerSize(request)),
    changeContainerSize: (code, request, ifMatch) => checked('CZ-04', written, base.changeContainerSize(code, request, ifMatch)),
    activateContainerSize: (code, ifMatch) => checked('CZ-05', written, base.activateContainerSize(code, ifMatch)),
    deactivateContainerSize: (code, ifMatch) => checked('CZ-06', written, base.deactivateContainerSize(code, ifMatch)),
    listContainerTechnologies: (filter, options) => checked('CX-01', parseContainerTechnologyList, base.listContainerTechnologies(filter, options)),
    getContainerTechnology: (code, options) => checked('CX-03', parseContainerTechnology, base.getContainerTechnology(code, options)),
    createContainerTechnology: (request) => checked('CX-02', parseLogisticsCreatedResponse, base.createContainerTechnology(request)),
    changeContainerTechnology: (code, request, ifMatch) => checked('CX-04', written, base.changeContainerTechnology(code, request, ifMatch)),
    activateContainerTechnology: (code, ifMatch) => checked('CX-05', written, base.activateContainerTechnology(code, ifMatch)),
    deactivateContainerTechnology: (code, ifMatch) => checked('CX-06', written, base.deactivateContainerTechnology(code, ifMatch)),
    listProductTypes: (filter, options) => checked('PT-01', parseProductTypeList, base.listProductTypes(filter, options)),
    getProductType: (code, options) => checked('PT-03', parseProductType, base.getProductType(code, options)),
    createProductType: (request) => checked('PT-02', parseLogisticsCreatedResponse, base.createProductType(request)),
    changeProductType: (code, request, ifMatch) => checked('PT-04', written, base.changeProductType(code, request, ifMatch)),
    activateProductType: (code, ifMatch) => checked('PT-05', written, base.activateProductType(code, ifMatch)),
    deactivateProductType: (code, ifMatch) => checked('PT-06', written, base.deactivateProductType(code, ifMatch)),
    listShipmentTypes: (filter, options) => checked('ST-01', parseShipmentTypeList, base.listShipmentTypes(filter, options)),
    getShipmentType: (code, options) => checked('ST-03', parseShipmentType, base.getShipmentType(code, options)),
    createShipmentType: (request) => checked('ST-02', parseLogisticsCreatedResponse, base.createShipmentType(request)),
    changeShipmentType: (code, request, ifMatch) => checked('ST-04', written, base.changeShipmentType(code, request, ifMatch)),
    activateShipmentType: (code, ifMatch) => checked('ST-05', written, base.activateShipmentType(code, ifMatch)),
    deactivateShipmentType: (code, ifMatch) => checked('ST-06', written, base.deactivateShipmentType(code, ifMatch)),
    // Clases IMO (API-MDM-005 0.6.0, DG-01 a DG-05 y DD-01 a DD-06).
    listDangerousGoodsClasses: (filter, options) => checked('DG-01', parseDangerousGoodsClassList, base.listDangerousGoodsClasses(filter, options)),
    getDangerousGoodsClass: (code, options) => checked('DG-02', parseDangerousGoodsClass, base.getDangerousGoodsClass(code, options)),
    changeDangerousGoodsClass: (code, request, ifMatch) => checked('DG-03', written, base.changeDangerousGoodsClass(code, request, ifMatch)),
    activateDangerousGoodsClass: (code, ifMatch) => checked('DG-04', written, base.activateDangerousGoodsClass(code, ifMatch)),
    deactivateDangerousGoodsClass: (code, request, ifMatch) => checked('DG-05', written, base.deactivateDangerousGoodsClass(code, request, ifMatch)),
    listDangerousGoodsDivisions: (filter, options) => checked('DD-01', parseDangerousGoodsDivisionList, base.listDangerousGoodsDivisions(filter, options)),
    getDangerousGoodsDivision: (code, options) => checked('DD-03', parseDangerousGoodsDivision, base.getDangerousGoodsDivision(code, options)),
    createDangerousGoodsDivision: (request) => checked('DD-02', parseDangerousGoodsCreatedResponse, base.createDangerousGoodsDivision(request)),
    changeDangerousGoodsDivision: (code, request, ifMatch) => checked('DD-04', written, base.changeDangerousGoodsDivision(code, request, ifMatch)),
    activateDangerousGoodsDivision: (code, ifMatch) => checked('DD-05', written, base.activateDangerousGoodsDivision(code, ifMatch)),
    deactivateDangerousGoodsDivision: (code, request, ifMatch) => checked('DD-06', written, base.deactivateDangerousGoodsDivision(code, request, ifMatch)),
    downloadDangerousGoodsTemplate: (options) => checked('DI-01', parseXlsxBlob, base.downloadDangerousGoodsTemplate(options)),
    previewDangerousGoodsImport: (file) => checked('DI-02', parseDangerousGoodsImportResult, base.previewDangerousGoodsImport(file)),
    executeDangerousGoodsImport: (request) => checked('DI-03', parseDangerousGoodsImportResult, base.executeDangerousGoodsImport(request)),
    // Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 §4, PI-01 a PI-07).
    listPortInstitutions: (query, options) => checked('PI-01', parsePortInstitutionPage, base.listPortInstitutions(query, options)),
    getPortInstitution: (code, options) => checked('PI-03', parsePortInstitutionDetail, base.getPortInstitution(code, options)),
    createPortInstitution: (request) => checked('PI-02', parsePortInstitutionCreated, base.createPortInstitution(request)),
    changePortInstitution: (code, request, ifMatch) => checked('PI-04', written, base.changePortInstitution(code, request, ifMatch)),
    activatePortInstitution: (code, ifMatch) => checked('PI-05', written, base.activatePortInstitution(code, ifMatch)),
    deactivatePortInstitution: (code, ifMatch) => checked('PI-06', written, base.deactivatePortInstitution(code, ifMatch)),
    importPortInstitutions: (request) => checked('PI-07', parsePortInstitutionImportReport, base.importPortInstitutions(request)),
    // Naves y productos (API-MDM-005 0.8.0, VS-01 a VS-07 y PD-01 a PD-06).
    listVessels: (query, options) => checked('VS-01', parseVesselPage, base.listVessels(query, options)),
    getVessel: (vesselId, options) => checked('VS-03', parseVesselDetail, base.getVessel(vesselId, options)),
    createVessel: (request) => checked('VS-02', parseVesselCreated, base.createVessel(request)),
    changeVessel: (vesselId, request, ifMatch) => checked('VS-04', written, base.changeVessel(vesselId, request, ifMatch)),
    activateVessel: (vesselId, ifMatch) => checked('VS-05', written, base.activateVessel(vesselId, ifMatch)),
    deactivateVessel: (vesselId, ifMatch) => checked('VS-06', written, base.deactivateVessel(vesselId, ifMatch)),
    correctVesselImo: (vesselId, request, ifMatch) => checked('VS-07', written, base.correctVesselImo(vesselId, request, ifMatch)),
    listProducts: (query, options) => checked('PD-01', parseProductPage, base.listProducts(query, options)),
    getProduct: (productId, options) => checked('PD-03', parseProductDetail, base.getProduct(productId, options)),
    createProduct: (request) => checked('PD-02', parseProductCreated, base.createProduct(request)),
    changeProduct: (productId, request, ifMatch) => checked('PD-04', written, base.changeProduct(productId, request, ifMatch)),
    activateProduct: (productId, ifMatch) => checked('PD-05', written, base.activateProduct(productId, ifMatch)),
    deactivateProduct: (productId, ifMatch) => checked('PD-06', written, base.deactivateProduct(productId, ifMatch)),
    // Tenant y sus sedes (API-MDM-001 1.0.0, T-01 a T-19).
    listTenants: (query, options) => checked('T-01', parseTenantPage, base.listTenants(query, options)),
    registerTenant: (request) => checked('T-02', created, base.registerTenant(request)),
    getTenant: (tenantId, options) => checked('T-03', parseTenant, base.getTenant(tenantId, options)),
    changeTenant: (tenantId, request, ifMatch) => checked('T-04', written, base.changeTenant(tenantId, request, ifMatch)),
    suspendTenant: (tenantId, ifMatch) => checked('T-05', written, base.suspendTenant(tenantId, ifMatch)),
    activateTenant: (tenantId, ifMatch) => checked('T-06', written, base.activateTenant(tenantId, ifMatch)),
    archiveTenant: (tenantId, ifMatch) => checked('T-07', written, base.archiveTenant(tenantId, ifMatch)),
    linkTenantOrganization: (tenantId, request, ifMatch) => checked('T-08', written, base.linkTenantOrganization(tenantId, request, ifMatch)),
    unlinkTenantOrganization: (tenantId, ifMatch) => checked('T-09', written, base.unlinkTenantOrganization(tenantId, ifMatch)),
    confirmTenantBranchProposal: (tenantId, ifMatch) => checked('T-10', written, base.confirmTenantBranchProposal(tenantId, ifMatch)),
    rejectTenantBranchProposal: (tenantId, ifMatch) => checked('T-11', written, base.rejectTenantBranchProposal(tenantId, ifMatch)),
    openTenantBranch: (tenantId, request, ifMatch) => checked('T-14', created, base.openTenantBranch(tenantId, request, ifMatch)),
    changeTenantBranch: (tenantId, branchId, request, ifMatch) => checked('T-16', written, base.changeTenantBranch(tenantId, branchId, request, ifMatch)),
    deactivateTenantBranch: (tenantId, branchId, ifMatch) => checked('T-17', written, base.deactivateTenantBranch(tenantId, branchId, ifMatch)),
    reactivateTenantBranch: (tenantId, branchId, ifMatch) => checked('T-18', written, base.reactivateTenantBranch(tenantId, branchId, ifMatch)),
    closeTenantBranch: (tenantId, branchId, ifMatch) => checked('T-19', written, base.closeTenantBranch(tenantId, branchId, ifMatch)),
  };
}
