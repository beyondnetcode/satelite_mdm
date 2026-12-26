import type {
  AddPlaceNameRequest,
  AffectedAddressQuery,
  PostalZoneQuery,
  ProposeSuccessionRequest,
  RegisterPostalZoneRequest,
  ResolveAffectedAddressRequest,
  SuccessionQuery,
  AddLocationIdentifierRequest,
  LocationIdentifierRef,
  OpenPartyEstablishmentRequest,
  PartyEstablishmentInput,
  RegisterSiteLocationRequest,
  PointProposalRequest,
  SimilarLocationQuery,
  SiteLocationInput,
  SiteLocationQuery,
  ClassificationScheme,
  ClassifyPartyRequest,
  AssignBusinessUnitRequest,
  BusinessUnit,
  BusinessUnitAssignmentPage,
  BusinessUnitAssignmentQuery,
  BusinessUnitCreatedResponse,
  BusinessUnitFilter,
  BusinessUnitInput,
  ChangeBusinessUnitAssignmentRequest,
  CreateBusinessUnitRequest,
  EndBusinessUnitAssignmentRequest,
  PartyBusinessUnit,
  PartyBusinessUnitQuery,
  AddFillingZoneRequest,
  FillingSite,
  FillingSiteBatch,
  FillingSiteByPlaceQuery,
  FillingSiteInput,
  FillingSiteKind,
  FillingSitePage,
  FillingSiteQuery,
  FillingSiteRef,
  FillingSiteStatusFilter,
  FillingZone,
  FillingZoneInput,
  FillingZoneRef,
  OpenFillingSiteRequest,
  ContactFilter,
  ContactInput,
  ContactType,
  ContactTypeCreatedResponse,
  ContactTypeFilter,
  ContactTypeInput,
  CreateContactTypeRequest,
  PartyContact,
  CommentRequest,
  CountryCatalogFilter,
  CreateServiceRequest,
  LinkServiceExternalReferenceRequest,
  RequiredReasonRequest,
  ServiceCatalogFilter,
  ServiceHistoryQuery,
  ServiceCategoryInput,
  UnitOfMeasureInput,
  CreateDetractionCodeInput,
  CreateTaxAffectationTypeInput,
  DetractionCodeInput,
  TaxAffectationTypeInput,
  TaxCatalogKey,
  LogisticsDeactivateRequest,
  DangerousGoodsClassChange,
  DangerousGoodsClassFilter,
  DangerousGoodsDivisionFilter,
  DangerousGoodsDivisionInput,
  DangerousGoodsImportExecution,
  DangerousGoodsImportResult,
  ContainerCatalogFilter,
  ContainerSizeInput,
  ContainerTechnologyInput,
  ProductTypeInput,
  ShipmentTypeInput,
  ContainerTypeInput,
  OperationRegimeChange,
  OperationRegimeFilter,
  OperationRegimeInput,
  OperationTypeFilter,
  OperationTypeInput,
  ServicePage,
  ServiceQuery,
  TaxTreatmentInput,
  TaxTreatmentTarget,
  AddServiceUsageAssignmentRequest,
  EndServiceUsageAssignmentRequest,
  ServiceUsageAssignmentQuery,
  ServiceUsageAssignmentSearchQuery,
  ServiceUsageAssignmentTarget,
  UpdateServiceRequest,
  UpdateUsageRequest,
  UsageInput,
  UsageKind,
  AddIdentifierRequest,
  CatalogPage,
  AddCodeRequest,
  CodeSchemeFilter,
  CorrectOfficialNameRequest,
  GeoReferenceInput,
  MovePlaceRequest,
  CorrespondenceQuery,
  CountryFilter,
  CreateRoleTypeRequest,
  CreateExternalSystemRequest,
  CreateIdentifierSchemeRequest,
  IdentifierSchemeCreatedResponse,
  IdentifierSchemeInput,
  ExternalSystem,
  ExternalSystemCreatedResponse,
  ExternalSystemFilter,
  ExternalSystemInput,
  CreatedResponse,
  EndValidityRequest,
  Establishment,
  EstablishmentInput,
  EstablishmentKind,
  EstablishmentStatusFilter,
  ExternalReferencePage,
  ExternalReferenceQuery,
  IdentifierScheme,
  IdentifierSchemeFilter,
  LinkExternalReferenceRequest,
  MdmGateway,
  MdmRole,
  MdmScope,
  OpenEstablishmentRequest,
  PlaceEstablishmentPage,
  PlaceEstablishmentQuery,
  PlaceLinkReport,
  RoleTypeImpact,
  RoleTypeImpactQuery,
  PlaceLinkRequest,
  Party,
  PartyCursorPage,
  PartyCursorQuery,
  PartyPage,
  PartyQuery,
  PartyRelationshipPage,
  PartyRoleType,
  Place,
  PlaceCursorPage,
  PlaceCursorQuery,
  PlacePage,
  PlaceQuery,
  PlaceResolution,
  ReadOptions,
  ReasonRequest,
  PartyCreatedResponse,
  RegisterPartyRequest,
  RelationshipKind,
  RelationshipKindImpact,
  RelationshipKindImpactQuery,
  RelationshipKindRoleRulesInput,
  RelationshipQuery,
  RegisterCountryRequest,
  RenamePartyRequest,
  RoleInput,
  RoleTypeCreatedResponse,
  RoleTypeFilter,
  RoleTypeInput,
  RegisterCorrespondenceRequest,
  RegisterPlaceRequest,
  RegisterSiteRequest,
  ResolveQuery,
  StartRelationshipRequest,
  AddressFormat,
  TerritorialSchema,
  TerritorialSchemaInput,
  CountrySettingsInput,
  CurrencyFilter,
  TradeLocationList,
  TradeLocationPage,
  TradeLocationQuery,
  RegisterTradeLocationRequest,
  UpdateTradeAttributesRequest,
  ImportQuery,
  ImportDiffQuery,
  UploadImportRequest,
  DiffDecisionsRequest,
  WriteResult,
  CodeSchemeInput,
  RegisterCodeSchemeRequest,
  RegisterSourceRequest,
  UpdateCountryRequest,
  UpdateLicenseRequest,
  ChangeTenantRequest,
  LinkTenantOrganizationRequest,
  RegisterTenantRequest,
  Tenant,
  TenantPage,
  TenantQuery,
  ChangePortInstitutionRequest,
  CreatePortInstitutionRequest,
  PortInstitutionImportRequest,
  PortInstitutionPage,
  PortInstitutionQuery,
  ChangeVesselRequest,
  CorrectVesselImoRequest,
  CreateVesselRequest,
  ProductPage,
  ProductQuery,
  ProductRequest,
  VesselPage,
  VesselQuery,
} from '@mdm/contracts';
import { canApproveServices, canReadContacts, canValidateSeeded, isGranted, type MockWriteOperation } from './authorization.ts';
import * as businessUnits from './business-unit-writes.ts';
import * as contacts from './contact-writes.ts';
import * as fillingSites from './filling-site-writes.ts';
import { proposePoints } from './point-proposals.ts';
import * as siteLocations from './site-location-writes.ts';
import * as serviceQueries from './service-queries.ts';
import type { ServiceContext } from './service-rules.ts';
import * as serviceUsages from './service-usage-writes.ts';
import * as serviceAssignments from './service-assignment-writes.ts';
import * as services from './service-writes.ts';
import * as serviceCatalogs from './service-catalog-writes.ts';
import * as taxCatalogs from './tax-catalog-writes.ts';
import * as logistics from './logistics-writes.ts';
import type { LogisticsWriteContext } from './logistics-writes.ts';
import * as dangerousGoods from './dangerous-goods-writes.ts';
import * as dangerousGoodsImport from './dangerous-goods-import.ts';
import * as portInstitutions from './port-institution-writes.ts';
import * as portInstitutionImports from './port-institution-import.ts';
import { CLASSIFICATION_SCHEMES, ESTABLISHMENT_KINDS } from './catalogs.ts';
import { SITE_LOCATION_TYPES } from './site-location-seed.ts';
import * as classifications from './classification-writes.ts';
import * as identifierSchemes from './identifier-scheme-writes.ts';
import { systemClock, type MockClock } from './clock.ts';
import { findParty, type MockContext } from './context.ts';
import { forbidden, serverError } from './errors.ts';
import { getAddressFormat } from './address-formats.ts';
import * as geoQueries from './geo-queries.ts';
import * as geoWrites from './geo-writes.ts';
import * as geoImports from './geo-imports.ts';
import * as geoChanges from './geo-changes.ts';
import * as geoCatalogs from './geo-catalog-writes.ts';
import * as tradeWrites from './trade-location-writes.ts';
import * as establishments from './establishment-writes.ts';
import * as tenants from './tenant-writes.ts';
import * as placeLink from './place-link.ts';
import * as roleTypeImpact from './role-type-impact.ts';
import * as links from './link-writes.ts';
import * as parties from './party-writes.ts';
import * as queries from './queries.ts';
import * as externalSystems from './external-system-writes.ts';
import * as roleTypes from './role-type-writes.ts';
import * as relationshipKinds from './relationship-kind-writes.ts';
import * as roles from './role-writes.ts';
import { MdmMockStore } from './store.ts';
import { normalizedTenantCode } from './tenant-stores.ts';
import * as bodies from './strict-body.ts';
import * as regional from './regional.ts';
import * as vesselProducts from './vessel-product-writes.ts';
import { toLocation } from './party-location.ts';
import { toParty } from './views.ts';

/** Simulaciones de red (`?simulation=`): `empty` deja el maestro sin organizaciones y `error` falla cada llamada con `500`. */
export type MdmSimulationMode = 'normal' | 'empty' | 'error';

export interface MockMdmGatewayOptions {
  readonly store?: MdmMockStore;
  /** Latencia simulada de cada llamada, en milisegundos. */
  readonly latencyMs?: number;
  readonly mode?: MdmSimulationMode;
  readonly clock?: MockClock;
  /** Quién escribe (el `sub` del portador): queda en la auditoría. */
  readonly actor?: string;
  /**
   * Rol de MDM del portador. Con rol, las escrituras que la matriz supuesta no le concede responden `403`
   * `auth.forbidden` (`authorization.ts`); sin rol, como el contrato vigente, no se comprueba.
   */
  readonly role?: MdmRole | null;
  /**
   * Alcance de la sesión: solo el tenant, que debe ser el dueño del almacén; dentro de él se ve todo (no hay filtro por sede,
   * decisión del propietario 2026-12-18). Sin alcance, como el contrato a secas (pruebas del contrato).
   */
  readonly scope?: MdmScope | null;
  /** Se guardó una escritura: hay datos nuevos que leer. */
  readonly onWrite?: () => void;
}

function wait(milliseconds: number, signal: AbortSignal | undefined): Promise<void> {
  if (milliseconds <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason instanceof Error ? signal.reason : new DOMException('Cancelada', 'AbortError'));
      },
      { once: true },
    );
  });
}

/** Nunca se ve nada de otro tenant: un almacén con dueño (`MdmMockTenantStores`) solo lo abre un gateway de ese mismo tenant. */
function assertStoreOfTenant(store: MdmMockStore, scope: MdmScope | null): void {
  if (scope === null || store.tenantCode === null || store.tenantCode === normalizedTenantCode(scope.tenantCode)) return;
  throw new Error(`El almacén del tenant ${store.tenantCode} no se abre con el alcance del tenant ${scope.tenantCode}`);
}

const EMPTY_PAGE: PartyPage = { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 };

/**
 * `MdmGateway` en memoria: un servidor en miniatura que cumple las invariantes `INV-PTY-02` a `INV-PTY-13`, el
 * orden de evaluación y los códigos de error de API-MDM-002, con concurrencia optimista por versión (`412`).
 * Desaparece al conectar la API: solo `mdm-app/infrastructure` lo conoce.
 */
export class MockMdmGateway implements MdmGateway {
  readonly store: MdmMockStore;
  private readonly context: MockContext;
  private readonly latencyMs: number;
  private readonly mode: MdmSimulationMode;
  private readonly role: MdmRole | null;
  private readonly onWrite: (() => void) | undefined;

  constructor(options: MockMdmGatewayOptions = {}) {
    this.store = options.store ?? new MdmMockStore();
    const scope = options.scope ?? null;
    assertStoreOfTenant(this.store, scope);
    this.context = { store: this.store, clock: options.clock ?? systemClock, actor: options.actor ?? 'usuario.mock', scope };
    this.latencyMs = options.latencyMs ?? 0;
    this.mode = options.mode ?? 'normal';
    this.role = options.role ?? null;
    this.onWrite = options.onWrite;
  }

  /** Latencia y simulación de fallo; después, la operación en sí (síncrona sobre el almacén). */
  private async run<T>(operation: () => T, options?: ReadOptions): Promise<T> {
    await wait(this.latencyMs, options?.signal);
    if (this.mode === 'error') serverError();
    return operation();
  }

  /**
   * Escritura: además, la autorización (`403`), que el contrato evalúa justo tras la autenticación, y todo o nada
   * como la transacción del API: si la operación falla a mitad, el almacén queda como estaba (`transaction`).
   */
  private async write<T>(id: MockWriteOperation, operation: () => T): Promise<Awaited<T>> {
    const result = await this.run(() => {
      if (!isGranted(this.role, id)) forbidden();
      return this.store.transaction(operation);
    });
    this.onWrite?.();
    return result;
  }

  /** Contexto de las escrituras del servicio: además, si el portador puede aprobar (operaciones M/A, §8). */
  private serviceContext(): ServiceContext {
    return { ...this.context, canApprove: canApproveServices(this.role) };
  }

  /** Escritura del maestro de servicios: `403` base, cuerpo estricto (`400`) y la operación. */
  private serviceWrite<T>(id: MockWriteOperation, body: unknown, shape: bodies.BodyShape | null, operation: (context: ServiceContext) => T): Promise<T> {
    return this.write(id, () => {
      if (shape !== null) bodies.assertDeclared(body, shape);
      return operation(this.serviceContext());
    });
  }

  /** Escritura con cuerpo estricto (catálogos logísticos de API-MDM-005 y Tenant): `403` base, cuerpo (`400`) y la operación. */
  private logisticsWrite<T>(id: MockWriteOperation, body: unknown, shape: bodies.BodyShape | null, operation: (context: LogisticsWriteContext) => T): Promise<T> {
    return this.write(id, () => {
      if (shape !== null) bodies.assertDeclared(body, shape);
      return operation({ ...this.context, canValidateSeeded: canValidateSeeded(this.role) });
    });
  }

  /** `empty`: sin filas, pero las reglas de consulta (400 y 422) siguen: no dependen del volumen (G-229). */
  private emptyServices(query: ServiceQuery): ServicePage {
    serviceQueries.checkServiceListing(query);
    return { items: [], page: 1, pageSize: query.pageSize, totalCount: 0, totalPages: 0 };
  }

  private emptyParties(query: PartyQuery): PartyPage {
    queries.checkPartyListing(query);
    return { ...EMPTY_PAGE, pageSize: query.pageSize };
  }

  private emptyPartiesByCursor(query: PartyCursorQuery): PartyCursorPage {
    queries.checkPartyCursorListing(query);
    return { items: [], nextCursor: null, hasMore: false };
  }

  listServices(query: ServiceQuery, options?: ReadOptions): Promise<ServicePage> {
    return this.run(
      () => (this.mode === 'empty' ? this.emptyServices(query) : serviceQueries.listServices(this.context, query)),
      options,
    );
  }

  createService(request: CreateServiceRequest) {
    return this.serviceWrite('S-02', request, bodies.CREATE_SERVICE, (context) => services.createService(context, request));
  }

  getService(serviceId: string, options?: ReadOptions) {
    return this.run(() => serviceQueries.getService(this.context, serviceId), options);
  }

  updateService(serviceId: string, request: UpdateServiceRequest, ifMatch: number) {
    return this.serviceWrite('S-04', request, bodies.UPDATE_SERVICE, (context) => services.updateService(context, serviceId, request, ifMatch));
  }

  discardService(serviceId: string, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-05', request, bodies.REASON, (context) => services.discardService(context, serviceId, request, ifMatch));
  }

  requestServiceActivation(serviceId: string, request: CommentRequest, ifMatch: number) {
    return this.serviceWrite('S-06', request, bodies.COMMENT, (context) => services.requestActivation(context, serviceId, request, ifMatch));
  }

  withdrawServiceActivationRequest(serviceId: string, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-07', request, bodies.REASON, (context) => services.withdrawActivation(context, serviceId, request, ifMatch));
  }

  approveServiceActivation(serviceId: string, request: CommentRequest, ifMatch: number) {
    return this.serviceWrite('S-08', request, bodies.COMMENT, (context) => services.approveActivation(context, serviceId, request, ifMatch));
  }

  rejectServiceActivation(serviceId: string, request: RequiredReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-09', request, bodies.REASON, (context) => services.rejectActivation(context, serviceId, request, ifMatch));
  }

  blockService(serviceId: string, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-10', request, bodies.REASON, (context) => services.blockService(context, serviceId, request, ifMatch));
  }

  unblockService(serviceId: string, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-11', request, bodies.REASON, (context) => services.unblockService(context, serviceId, request, ifMatch));
  }

  discontinueService(serviceId: string, request: RequiredReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-12', request, bodies.REASON, (context) => services.discontinueService(context, serviceId, request, ifMatch));
  }

  addServiceUsage(serviceId: string, request: UsageInput, ifMatch: number) {
    return this.serviceWrite('S-13', request, bodies.USAGE, (context) => serviceUsages.addUsage(context, serviceId, request, ifMatch));
  }

  updateServiceUsage(serviceId: string, usageKind: UsageKind, request: UpdateUsageRequest, ifMatch: number) {
    return this.serviceWrite('S-14', request, bodies.UPDATE_USAGE, (context) => serviceUsages.updateUsage(context, { serviceId, kind: usageKind }, request, ifMatch));
  }

  removeServiceUsage(serviceId: string, usageKind: UsageKind, ifMatch: number) {
    return this.serviceWrite('S-15', null, null, (context) => serviceUsages.removeUsage(context, serviceId, usageKind, ifMatch));
  }

  blockServiceUsage(serviceId: string, usageKind: UsageKind, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-16', request, bodies.REASON, (context) => serviceUsages.setUsageBlocked(context, { serviceId, kind: usageKind, blocked: true }, request, ifMatch));
  }

  unblockServiceUsage(serviceId: string, usageKind: UsageKind, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-17', request, bodies.REASON, (context) => serviceUsages.setUsageBlocked(context, { serviceId, kind: usageKind, blocked: false }, request, ifMatch));
  }

  addServiceTaxTreatment(serviceId: string, usageKind: UsageKind, request: TaxTreatmentInput, ifMatch: number) {
    return this.serviceWrite('S-18', request, bodies.TAX_TREATMENT, (context) => serviceUsages.addTaxTreatment(context, { serviceId, kind: usageKind }, request, ifMatch));
  }

  endServiceTaxTreatment({ serviceId, usageKind, taxTreatmentId }: TaxTreatmentTarget, request: EndValidityRequest, ifMatch: number) {
    return this.serviceWrite('S-19', request, bodies.END_VALIDITY, (context) => serviceUsages.endTaxTreatment(context, { serviceId, kind: usageKind, taxTreatmentId }, request, ifMatch));
  }

  removeServiceTaxTreatment({ serviceId, usageKind, taxTreatmentId }: TaxTreatmentTarget, ifMatch: number) {
    return this.serviceWrite('S-20', null, null, (context) => serviceUsages.removeTaxTreatment(context, { serviceId, kind: usageKind, taxTreatmentId }, ifMatch));
  }

  listServiceHistory(serviceId: string, query: ServiceHistoryQuery, options?: ReadOptions) {
    return this.run(() => serviceQueries.listServiceHistory(this.context, serviceId, query), options);
  }

  listServiceExternalReferences(serviceId: string, options?: ReadOptions) {
    return this.run(() => serviceQueries.listServiceExternalReferences(this.context, serviceId), options);
  }

  linkServiceExternalReference(serviceId: string, request: LinkServiceExternalReferenceRequest) {
    return this.serviceWrite('S-23', request, bodies.LINK_SERVICE_REFERENCE, (context) => serviceUsages.linkReference(context, serviceId, request));
  }

  unlinkServiceExternalReference(serviceId: string, externalReferenceId: string, request: ReasonRequest, ifMatch: number) {
    return this.serviceWrite('S-24', request, bodies.REASON, (context) => serviceUsages.unlinkReference(context, { serviceId, externalReferenceId }, request, ifMatch));
  }

  // Asociaciones del uso con empresa y unidad (S-25 a S-28, 0.12.0).
  listServiceUsageAssignments(serviceId: string, usageKind: UsageKind, query: ServiceUsageAssignmentQuery, options?: ReadOptions) {
    return this.run(() => serviceAssignments.listAssignments(this.context, serviceId, usageKind, query), options);
  }

  addServiceUsageAssignment(serviceId: string, usageKind: UsageKind, request: AddServiceUsageAssignmentRequest, ifMatch: number) {
    return this.serviceWrite('S-26', request, bodies.ADD_USAGE_ASSIGNMENT, (context) => serviceAssignments.addAssignment(context, { serviceId, usageKind }, request, ifMatch));
  }

  endServiceUsageAssignment(target: ServiceUsageAssignmentTarget, request: EndServiceUsageAssignmentRequest, ifMatch: number) {
    return this.serviceWrite('S-27', request, bodies.END_VALIDITY, (context) => serviceAssignments.endAssignment(context, target, request, ifMatch));
  }

  searchServiceUsageAssignments(query: ServiceUsageAssignmentSearchQuery, options?: ReadOptions) {
    return this.run(() => {
      if (this.mode !== 'empty') return serviceAssignments.searchAssignments(this.context, query);
      // `empty`: sin filas, pero las reglas de consulta (400 y 422) siguen (G-229).
      serviceAssignments.checkAssignmentSearch(this.context, query);
      return { items: [], nextCursor: null, hasMore: false };
    }, options);
  }

  listServiceCategories(filter: ServiceCatalogFilter, options?: ReadOptions) {
    return this.run(() => serviceQueries.listServiceCategories(this.context, filter), options);
  }

  listUnitsOfMeasure(filter: ServiceCatalogFilter, options?: ReadOptions) {
    return this.run(() => serviceQueries.listUnitsOfMeasure(this.context, filter), options);
  }

  listTaxAffectationTypes(filter: CountryCatalogFilter, options?: ReadOptions) {
    return this.run(() => serviceQueries.listTaxAffectationTypes(this.context, filter), options);
  }

  listDetractionCodes(filter: CountryCatalogFilter, options?: ReadOptions) {
    return this.run(() => serviceQueries.listDetractionCodes(this.context, filter), options);
  }

  listAdditionalDataProfiles(filter: ServiceCatalogFilter, options?: ReadOptions) {
    return this.run(() => serviceQueries.listAdditionalDataProfiles(this.context, filter), options);
  }

  // Categorías (SC-06 a SC-10) y unidades de medida (SC-11 a SC-15): escritura con `service.catalog_admin` (0.13.0, D-996).
  getServiceCategory(code: string, options?: ReadOptions) {
    return this.run(() => serviceCatalogs.getServiceCategory(this.context, code), options);
  }

  createServiceCategory(request: ServiceCategoryInput) {
    return this.serviceWrite('SC-07', request, bodies.SERVICE_CATEGORY, (context) => serviceCatalogs.createServiceCategory(context, request));
  }

  changeServiceCategory(code: string, request: ServiceCategoryInput, ifMatch: number) {
    return this.serviceWrite('SC-08', request, bodies.SERVICE_CATEGORY, (context) => serviceCatalogs.changeServiceCategory(context, code, request, ifMatch));
  }

  activateServiceCategory(code: string, ifMatch: number) {
    return this.serviceWrite('SC-09', null, null, (context) => serviceCatalogs.activateServiceCategory(context, code, ifMatch));
  }

  deactivateServiceCategory(code: string, ifMatch: number) {
    return this.serviceWrite('SC-10', null, null, (context) => serviceCatalogs.deactivateServiceCategory(context, code, ifMatch));
  }

  getUnitOfMeasure(code: string, options?: ReadOptions) {
    return this.run(() => serviceCatalogs.getUnitOfMeasure(this.context, code), options);
  }

  createUnitOfMeasure(request: UnitOfMeasureInput) {
    return this.serviceWrite('SC-12', request, bodies.UNIT_OF_MEASURE, (context) => serviceCatalogs.createUnitOfMeasure(context, request));
  }

  changeUnitOfMeasure(code: string, request: UnitOfMeasureInput, ifMatch: number) {
    return this.serviceWrite('SC-13', request, bodies.UNIT_OF_MEASURE, (context) => serviceCatalogs.changeUnitOfMeasure(context, code, request, ifMatch));
  }

  activateUnitOfMeasure(code: string, ifMatch: number) {
    return this.serviceWrite('SC-14', null, null, (context) => serviceCatalogs.activateUnitOfMeasure(context, code, ifMatch));
  }

  deactivateUnitOfMeasure(code: string, ifMatch: number) {
    return this.serviceWrite('SC-15', null, null, (context) => serviceCatalogs.deactivateUnitOfMeasure(context, code, ifMatch));
  }

  // Catálogos tributarios (SC-16 a SC-25, API-MDM-004 0.10.0): escritura con `service.approve` y cuerpo estricto.
  getTaxAffectationType(key: TaxCatalogKey, options?: ReadOptions) {
    return this.run(() => taxCatalogs.getTaxAffectationType(this.context, key), options);
  }

  createTaxAffectationType(request: CreateTaxAffectationTypeInput) {
    return this.serviceWrite('SC-16', request, bodies.CREATE_TAX_AFFECTATION_TYPE, (context) => taxCatalogs.createTaxAffectationType(context, request));
  }

  changeTaxAffectationType(key: TaxCatalogKey, request: TaxAffectationTypeInput, ifMatch: number) {
    return this.serviceWrite('SC-18', request, bodies.TAX_AFFECTATION_TYPE, (context) => taxCatalogs.changeTaxAffectationType(context, key, request, ifMatch));
  }

  activateTaxAffectationType(key: TaxCatalogKey, ifMatch: number) {
    return this.serviceWrite('SC-19', null, null, (context) => taxCatalogs.setTaxAffectationTypeActive(context, key, ifMatch, true));
  }

  deactivateTaxAffectationType(key: TaxCatalogKey, ifMatch: number) {
    return this.serviceWrite('SC-20', null, null, (context) => taxCatalogs.setTaxAffectationTypeActive(context, key, ifMatch, false));
  }

  getDetractionCode(key: TaxCatalogKey, options?: ReadOptions) {
    return this.run(() => taxCatalogs.getDetractionCode(this.context, key), options);
  }

  createDetractionCode(request: CreateDetractionCodeInput) {
    return this.serviceWrite('SC-21', request, bodies.CREATE_DETRACTION_CODE, (context) => taxCatalogs.createDetractionCode(context, request));
  }

  changeDetractionCode(key: TaxCatalogKey, request: DetractionCodeInput, ifMatch: number) {
    return this.serviceWrite('SC-23', request, bodies.DETRACTION_CODE, (context) => taxCatalogs.changeDetractionCode(context, key, request, ifMatch));
  }

  activateDetractionCode(key: TaxCatalogKey, ifMatch: number) {
    return this.serviceWrite('SC-24', null, null, (context) => taxCatalogs.setDetractionCodeActive(context, key, ifMatch, true));
  }

  deactivateDetractionCode(key: TaxCatalogKey, ifMatch: number) {
    return this.serviceWrite('SC-25', null, null, (context) => taxCatalogs.setDetractionCodeActive(context, key, ifMatch, false));
  }

  // Catálogos de operación logística (OT-01 a OT-06 y RG-01 a RG-06, API-MDM-005 0.2.0): escritura con `logistics.maintain`.
  listOperationTypes(filter: OperationTypeFilter, options?: ReadOptions) {
    return this.run(() => logistics.listOperationTypes(this.context, filter), options);
  }

  getOperationType(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getOperationType(this.context, code), options);
  }

  createOperationType(request: OperationTypeInput) {
    return this.logisticsWrite('OT-02', request, bodies.OPERATION_TYPE, (context) => logistics.createOperationType(context, request));
  }

  changeOperationType(code: string, request: OperationTypeInput, ifMatch: number) {
    return this.logisticsWrite('OT-04', request, bodies.OPERATION_TYPE, (context) => logistics.changeOperationType(context, code, request, ifMatch));
  }

  activateOperationType(code: string, ifMatch: number) {
    return this.logisticsWrite('OT-05', null, null, (context) => logistics.activateOperationType(context, code, ifMatch));
  }

  deactivateOperationType(code: string, request: LogisticsDeactivateRequest, ifMatch: number) {
    return this.logisticsWrite('OT-06', request, bodies.REASON, (context) => logistics.deactivateOperationType(context, code, request, ifMatch));
  }

  listOperationRegimes(filter: OperationRegimeFilter, options?: ReadOptions) {
    return this.run(() => logistics.listOperationRegimes(this.context, filter), options);
  }

  getOperationRegime(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getOperationRegime(this.context, code), options);
  }

  createOperationRegime(request: OperationRegimeInput) {
    return this.logisticsWrite('RG-02', request, bodies.CREATE_OPERATION_REGIME, (context) => logistics.createOperationRegime(context, request));
  }

  changeOperationRegime(code: string, request: OperationRegimeChange, ifMatch: number) {
    return this.logisticsWrite('RG-04', request, bodies.CHANGE_OPERATION_REGIME, (context) => logistics.changeOperationRegime(context, code, request, ifMatch));
  }

  activateOperationRegime(code: string, ifMatch: number) {
    return this.logisticsWrite('RG-05', null, null, (context) => logistics.activateOperationRegime(context, code, ifMatch));
  }

  deactivateOperationRegime(code: string, ifMatch: number) {
    return this.logisticsWrite('RG-06', null, null, (context) => logistics.deactivateOperationRegime(context, code, ifMatch));
  }

  // Catálogos de contenedor (CT, CZ y CX, API-MDM-005 0.3.0 §3.3 a §3.5): escritura con `logistics.maintain`.
  listContainerTypes(filter: ContainerCatalogFilter, options?: ReadOptions) {
    return this.run(() => logistics.listContainerTypes(this.context, filter), options);
  }

  getContainerType(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getContainerType(this.context, code), options);
  }

  createContainerType(request: ContainerTypeInput) {
    return this.logisticsWrite('CT-02', request, bodies.CONTAINER_TYPE, (context) => logistics.createContainerType(context, request));
  }

  changeContainerType(code: string, request: ContainerTypeInput, ifMatch: number) {
    return this.logisticsWrite('CT-04', request, bodies.CONTAINER_TYPE, (context) => logistics.changeContainerType(context, code, request, ifMatch));
  }

  activateContainerType(code: string, ifMatch: number) {
    return this.logisticsWrite('CT-05', null, null, (context) => logistics.activateContainerType(context, code, ifMatch));
  }

  deactivateContainerType(code: string, ifMatch: number) {
    return this.logisticsWrite('CT-06', null, null, (context) => logistics.deactivateContainerType(context, code, ifMatch));
  }

  listContainerSizes(filter: ContainerCatalogFilter, options?: ReadOptions) {
    return this.run(() => logistics.listContainerSizes(this.context, filter), options);
  }

  getContainerSize(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getContainerSize(this.context, code), options);
  }

  createContainerSize(request: ContainerSizeInput) {
    return this.logisticsWrite('CZ-02', request, bodies.CONTAINER_SIZE, (context) => logistics.createContainerSize(context, request));
  }

  changeContainerSize(code: string, request: ContainerSizeInput, ifMatch: number) {
    return this.logisticsWrite('CZ-04', request, bodies.CONTAINER_SIZE, (context) => logistics.changeContainerSize(context, code, request, ifMatch));
  }

  activateContainerSize(code: string, ifMatch: number) {
    return this.logisticsWrite('CZ-05', null, null, (context) => logistics.activateContainerSize(context, code, ifMatch));
  }

  deactivateContainerSize(code: string, ifMatch: number) {
    return this.logisticsWrite('CZ-06', null, null, (context) => logistics.deactivateContainerSize(context, code, ifMatch));
  }

  listContainerTechnologies(filter: ContainerCatalogFilter, options?: ReadOptions) {
    return this.run(() => logistics.listContainerTechnologies(this.context, filter), options);
  }

  getContainerTechnology(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getContainerTechnology(this.context, code), options);
  }

  createContainerTechnology(request: ContainerTechnologyInput) {
    return this.logisticsWrite('CX-02', request, bodies.CONTAINER_TECHNOLOGY, (context) => logistics.createContainerTechnology(context, request));
  }

  changeContainerTechnology(code: string, request: ContainerTechnologyInput, ifMatch: number) {
    return this.logisticsWrite('CX-04', request, bodies.CONTAINER_TECHNOLOGY, (context) => logistics.changeContainerTechnology(context, code, request, ifMatch));
  }

  activateContainerTechnology(code: string, ifMatch: number) {
    return this.logisticsWrite('CX-05', null, null, (context) => logistics.activateContainerTechnology(context, code, ifMatch));
  }

  deactivateContainerTechnology(code: string, ifMatch: number) {
    return this.logisticsWrite('CX-06', null, null, (context) => logistics.deactivateContainerTechnology(context, code, ifMatch));
  }

  listProductTypes(filter: ContainerCatalogFilter, options?: ReadOptions) {
    return this.run(() => logistics.listProductTypes(this.context, filter), options);
  }

  getProductType(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getProductType(this.context, code), options);
  }

  createProductType(request: ProductTypeInput) {
    return this.logisticsWrite('PT-02', request, bodies.PRODUCT_TYPE, (context) => logistics.createProductType(context, request));
  }

  changeProductType(code: string, request: ProductTypeInput, ifMatch: number) {
    return this.logisticsWrite('PT-04', request, bodies.PRODUCT_TYPE, (context) => logistics.changeProductType(context, code, request, ifMatch));
  }

  activateProductType(code: string, ifMatch: number) {
    return this.logisticsWrite('PT-05', null, null, (context) => logistics.activateProductType(context, code, ifMatch));
  }

  deactivateProductType(code: string, ifMatch: number) {
    return this.logisticsWrite('PT-06', null, null, (context) => logistics.deactivateProductType(context, code, ifMatch));
  }

  listShipmentTypes(filter: ContainerCatalogFilter, options?: ReadOptions) {
    return this.run(() => logistics.listShipmentTypes(this.context, filter), options);
  }

  getShipmentType(code: string, options?: ReadOptions) {
    return this.run(() => logistics.getShipmentType(this.context, code), options);
  }

  createShipmentType(request: ShipmentTypeInput) {
    return this.logisticsWrite('ST-02', request, bodies.SHIPMENT_TYPE, (context) => logistics.createShipmentType(context, request));
  }

  changeShipmentType(code: string, request: ShipmentTypeInput, ifMatch: number) {
    return this.logisticsWrite('ST-04', request, bodies.SHIPMENT_TYPE, (context) => logistics.changeShipmentType(context, code, request, ifMatch));
  }

  activateShipmentType(code: string, ifMatch: number) {
    return this.logisticsWrite('ST-05', null, null, (context) => logistics.activateShipmentType(context, code, ifMatch));
  }

  deactivateShipmentType(code: string, ifMatch: number) {
    return this.logisticsWrite('ST-06', null, null, (context) => logistics.deactivateShipmentType(context, code, ifMatch));
  }

  // Clases IMO (DG-01 a DG-05 y DD-01 a DD-06, API-MDM-005 0.6.0 §3.7 y §3.8): escritura con `logistics.maintain`.
  listDangerousGoodsClasses(filter: DangerousGoodsClassFilter, options?: ReadOptions) {
    return this.run(() => dangerousGoods.listDangerousGoodsClasses(this.context, filter), options);
  }

  getDangerousGoodsClass(code: string, options?: ReadOptions) {
    return this.run(() => dangerousGoods.getDangerousGoodsClass(this.context, code), options);
  }

  changeDangerousGoodsClass(code: string, request: DangerousGoodsClassChange, ifMatch: number) {
    return this.logisticsWrite('DG-03', request, bodies.DANGEROUS_GOODS_CLASS, (context) => dangerousGoods.changeDangerousGoodsClass(context, code, request, ifMatch));
  }

  activateDangerousGoodsClass(code: string, ifMatch: number) {
    return this.logisticsWrite('DG-04', null, null, (context) => dangerousGoods.activateDangerousGoodsClass(context, code, ifMatch));
  }

  deactivateDangerousGoodsClass(code: string, request: LogisticsDeactivateRequest, ifMatch: number) {
    return this.logisticsWrite('DG-05', request, bodies.REASON, (context) => dangerousGoods.deactivateDangerousGoodsClass(context, code, request, ifMatch));
  }

  listDangerousGoodsDivisions(filter: DangerousGoodsDivisionFilter, options?: ReadOptions) {
    return this.run(() => dangerousGoods.listDangerousGoodsDivisions(this.context, filter), options);
  }

  getDangerousGoodsDivision(code: string, options?: ReadOptions) {
    return this.run(() => dangerousGoods.getDangerousGoodsDivision(this.context, code), options);
  }

  createDangerousGoodsDivision(request: DangerousGoodsDivisionInput) {
    return this.logisticsWrite('DD-02', request, bodies.DANGEROUS_GOODS_DIVISION, (context) => dangerousGoods.createDangerousGoodsDivision(context, request));
  }

  changeDangerousGoodsDivision(code: string, request: DangerousGoodsDivisionInput, ifMatch: number) {
    return this.logisticsWrite('DD-04', request, bodies.DANGEROUS_GOODS_DIVISION, (context) => dangerousGoods.changeDangerousGoodsDivision(context, code, request, ifMatch));
  }

  activateDangerousGoodsDivision(code: string, ifMatch: number) {
    return this.logisticsWrite('DD-05', null, null, (context) => dangerousGoods.activateDangerousGoodsDivision(context, code, ifMatch));
  }

  deactivateDangerousGoodsDivision(code: string, request: LogisticsDeactivateRequest, ifMatch: number) {
    return this.logisticsWrite('DD-06', request, bodies.REASON, (context) => dangerousGoods.deactivateDangerousGoodsDivision(context, code, request, ifMatch));
  }

  // Importación de las clases IMO en Excel (DI-01 a DI-03, §3.9): las tres con `logistics.maintain`.
  downloadDangerousGoodsTemplate(): Promise<Blob> {
    return this.write('DI-01', () => dangerousGoodsImport.dangerousGoodsTemplate(this.context));
  }

  async previewDangerousGoodsImport(file: File): Promise<DangerousGoodsImportResult> {
    return await this.write('DI-02', () => dangerousGoodsImport.previewDangerousGoodsImport(this.context, file));
  }

  async executeDangerousGoodsImport(request: DangerousGoodsImportExecution): Promise<DangerousGoodsImportResult> {
    return await this.write('DI-03', () => dangerousGoodsImport.executeDangerousGoodsImport(this.context, request));
  }

  // Asociaciones puerto ↔ institución portuaria (PI-01 a PI-07, PROP-MDM-008 §4): escritura con `logistics.maintain`.
  listPortInstitutions(query: PortInstitutionQuery, options?: ReadOptions): Promise<PortInstitutionPage> {
    return this.run(() => {
      if (this.mode !== 'empty') return portInstitutions.listPortInstitutions(this.context, query);
      // `empty`: sin organizaciones no hay asociaciones, pero las reglas de consulta (400 y 422) siguen (G-229).
      portInstitutions.checkPortInstitutionListing(query);
      return { items: [], nextCursor: null, hasMore: false };
    }, options);
  }

  getPortInstitution(code: string, options?: ReadOptions) {
    return this.run(() => portInstitutions.getPortInstitution(this.context, code), options);
  }

  createPortInstitution(request: CreatePortInstitutionRequest) {
    return this.logisticsWrite('PI-02', request, bodies.CREATE_PORT_INSTITUTION, (context) => portInstitutions.createPortInstitution(context, request));
  }

  /** PI-04 a PI-06: el orden de API-MDM-005 §2 pone el `428` antes que el `400` del cuerpo (si lo hay). */
  private portInstitutionWrite<T>(id: MockWriteOperation, ifMatch: number, operation: (context: MockContext) => T, body?: { readonly value: unknown; readonly shape: bodies.BodyShape }): Promise<T> {
    return this.write(id, () => {
      portInstitutions.requireIfMatch(ifMatch);
      if (body !== undefined) bodies.assertDeclared(body.value, body.shape);
      return operation(this.context);
    });
  }

  changePortInstitution(code: string, request: ChangePortInstitutionRequest, ifMatch: number) {
    return this.portInstitutionWrite('PI-04', ifMatch, (context) => portInstitutions.changePortInstitution(context, code, request, ifMatch), { value: request, shape: bodies.CHANGE_PORT_INSTITUTION });
  }

  activatePortInstitution(code: string, ifMatch: number) {
    return this.portInstitutionWrite('PI-05', ifMatch, (context) => portInstitutions.activatePortInstitution(context, code, ifMatch));
  }

  deactivatePortInstitution(code: string, ifMatch: number) {
    return this.portInstitutionWrite('PI-06', ifMatch, (context) => portInstitutions.deactivatePortInstitution(context, code, ifMatch));
  }

  /** PI-07: el archivo se lee como texto antes de la operación (que es síncrona sobre el almacén). */
  async importPortInstitutions(request: PortInstitutionImportRequest) {
    const text = await portInstitutionImports.readFileText(request.file);
    return this.write('PI-07', () => portInstitutionImports.importPortInstitutions(this.context, { size: request.file.size, text, dryRun: request.dryRun }));
  }

  // Naves y productos (VS-01 a VS-07 y PD-01 a PD-06, API-MDM-005 0.8.0, PROP-MDM-009 §5).
  listVessels(query: VesselQuery, options?: ReadOptions): Promise<VesselPage> {
    return this.run(() => {
      if (this.mode !== 'empty') return vesselProducts.listVessels(this.context, query);
      vesselProducts.checkVesselListing(query);
      return { items: [], nextCursor: null, hasMore: false };
    }, options);
  }

  getVessel(vesselId: string, options?: ReadOptions) {
    return this.run(() => vesselProducts.getVessel(this.context, vesselId), options);
  }

  createVessel(request: CreateVesselRequest) {
    return this.logisticsWrite('VS-02', request, bodies.CREATE_VESSEL, (context) => vesselProducts.createVessel(context, request));
  }

  changeVessel(vesselId: string, request: ChangeVesselRequest, ifMatch: number) {
    return this.portInstitutionWrite('VS-04', ifMatch, (context) => vesselProducts.changeVessel(context, vesselId, request, ifMatch), { value: request, shape: bodies.CHANGE_VESSEL });
  }

  activateVessel(vesselId: string, ifMatch: number) {
    return this.portInstitutionWrite('VS-05', ifMatch, (context) => vesselProducts.activateVessel(context, vesselId, ifMatch));
  }

  deactivateVessel(vesselId: string, ifMatch: number) {
    return this.portInstitutionWrite('VS-06', ifMatch, (context) => vesselProducts.deactivateVessel(context, vesselId, ifMatch));
  }

  correctVesselImo(vesselId: string, request: CorrectVesselImoRequest, ifMatch: number) {
    return this.portInstitutionWrite('VS-07', ifMatch, (context) => vesselProducts.correctVesselImo(context, vesselId, request, ifMatch), { value: request, shape: bodies.CORRECT_VESSEL_IMO });
  }

  listProducts(query: ProductQuery, options?: ReadOptions): Promise<ProductPage> {
    return this.run(() => {
      if (this.mode !== 'empty') return vesselProducts.listProducts(this.context, query);
      vesselProducts.checkProductListing(query);
      return { items: [], nextCursor: null, hasMore: false };
    }, options);
  }

  getProduct(productId: string, options?: ReadOptions) {
    return this.run(() => vesselProducts.getProduct(this.context, productId), options);
  }

  createProduct(request: ProductRequest) {
    return this.logisticsWrite('PD-02', request, bodies.PRODUCT, (context) => vesselProducts.createProduct(context, request));
  }

  changeProduct(productId: string, request: ProductRequest, ifMatch: number) {
    return this.portInstitutionWrite('PD-04', ifMatch, (context) => vesselProducts.changeProduct(context, productId, request, ifMatch), { value: request, shape: bodies.PRODUCT });
  }

  activateProduct(productId: string, ifMatch: number) {
    return this.portInstitutionWrite('PD-05', ifMatch, (context) => vesselProducts.activateProduct(context, productId, ifMatch));
  }

  deactivateProduct(productId: string, ifMatch: number) {
    return this.portInstitutionWrite('PD-06', ifMatch, (context) => vesselProducts.deactivateProduct(context, productId, ifMatch));
  }

  listCountries(filter: CountryFilter, options?: ReadOptions) {
    return this.run(() => geoQueries.listCountries(this.context, filter), options);
  }

  getCountry(countryCode: string, options?: ReadOptions) {
    return this.run(() => geoQueries.getCountry(this.context, countryCode), options);
  }

  registerCountry(request: RegisterCountryRequest) {
    return this.write('CO-02', () => geoWrites.registerCountry(this.context, request));
  }

  updateCountry(countryCode: string, request: UpdateCountryRequest, ifMatch: number) {
    return this.write('CO-04', () => geoCatalogs.updateCountry(this.context, countryCode, request, ifMatch));
  }

  getTerritorialSchema(countryCode: string, options?: ReadOptions): Promise<TerritorialSchema> {
    return this.run(() => geoQueries.getTerritorialSchema(this.context, countryCode), options);
  }

  getAddressFormat(countryCode: string, options?: ReadOptions): Promise<AddressFormat> {
    return this.run(() => getAddressFormat(this.context, countryCode), options);
  }

  declareTerritorialSchema(countryCode: string, input: TerritorialSchemaInput) {
    return this.write('CO-06', () => geoWrites.declareTerritorialSchema(this.context, countryCode, input));
  }

  changeTerritorialSchema(countryCode: string, input: TerritorialSchemaInput, ifMatch: number) {
    return this.write('CO-06', () => geoWrites.changeTerritorialSchema(this.context, countryCode, input, ifMatch));
  }

  listCurrencies(filter: CurrencyFilter, options?: ReadOptions) {
    return this.run(() => regional.listCurrencies(this.context, filter), options);
  }

  listCountrySettings(options?: ReadOptions) {
    return this.run(() => regional.listCountrySettings(this.context), options);
  }

  getCountrySettings(countryCode: string, options?: ReadOptions) {
    return this.run(() => regional.getCountrySettings(this.context, countryCode), options);
  }

  saveCountrySettings(countryCode: string, input: CountrySettingsInput, ifMatch: number | null) {
    return this.write('RS-03', () => regional.saveCountrySettings(this.context, countryCode, input, ifMatch));
  }

  searchPlaces(query: PlaceQuery, options?: ReadOptions): Promise<PlacePage> {
    return this.run(() => geoQueries.searchPlaces(this.context, query), options);
  }

  searchPlacesByCursor(query: PlaceCursorQuery, options?: ReadOptions): Promise<PlaceCursorPage> {
    return this.run(() => geoQueries.searchPlacesByCursor(this.context, query), options);
  }

  resolvePlace(query: ResolveQuery, options?: ReadOptions): Promise<PlaceResolution> {
    return this.run(() => geoQueries.resolvePlace(this.context, query), options);
  }

  getPlace(placeId: string, options?: ReadOptions): Promise<Place> {
    return this.run(() => geoQueries.getPlace(this.context, placeId), options);
  }

  registerPlace(request: RegisterPlaceRequest) {
    return this.write('PL-03', () => geoWrites.registerPlace(this.context, request));
  }

  correctOfficialName(placeId: string, request: CorrectOfficialNameRequest, ifMatch: number) {
    return this.write('PL-05', () => geoWrites.correctOfficialName(this.context, placeId, request, ifMatch));
  }

  deactivatePlace(placeId: string, request: ReasonRequest, ifMatch: number) {
    return this.write('PL-09', () => geoWrites.deactivatePlace(this.context, placeId, request, ifMatch));
  }

  reactivatePlace(placeId: string, request: ReasonRequest, ifMatch: number) {
    return this.write('PL-10', () => geoWrites.reactivatePlace(this.context, placeId, request, ifMatch));
  }

  movePlace(placeId: string, request: MovePlaceRequest, ifMatch: number) {
    return this.write('PL-12', () => geoWrites.movePlace(this.context, placeId, request, ifMatch));
  }

  putGeoReference(placeId: string, input: GeoReferenceInput, ifMatch: number) {
    return this.write('PL-13', () => geoWrites.putGeoReference(this.context, placeId, input, ifMatch));
  }

  addPlaceCode(placeId: string, request: AddCodeRequest, ifMatch: number) {
    return this.write('CD-02', () => geoWrites.addPlaceCode(this.context, placeId, request, ifMatch));
  }

  expirePlaceCode(placeId: string, codeId: string, request: EndValidityRequest, ifMatch: number) {
    return this.write('CD-03', () => geoWrites.expirePlaceCode(this.context, { placeId, codeId, request, ifMatch }));
  }

  listCorrespondences(query: CorrespondenceQuery, options?: ReadOptions) {
    return this.run(() => geoQueries.listCorrespondences(this.context, query), options);
  }

  registerCorrespondence(request: RegisterCorrespondenceRequest) {
    return this.write('CR-02', () => geoWrites.registerCorrespondence(this.context, request));
  }

  expireCorrespondence(correspondenceId: string, request: EndValidityRequest, ifMatch: number) {
    return this.write('CR-04', () => geoWrites.expireCorrespondence(this.context, correspondenceId, request, ifMatch));
  }

  searchTradeLocations(query: TradeLocationQuery, options?: ReadOptions): Promise<TradeLocationPage> {
    return this.run(() => geoQueries.searchTradeLocations(this.context, query), options);
  }

  listSites(placeId: string, options?: ReadOptions): Promise<TradeLocationList> {
    return this.run(() => geoQueries.listSites(this.context, placeId), options);
  }

  registerSite(placeId: string, request: RegisterSiteRequest) {
    return this.write('TL-05', () => geoWrites.registerSite(this.context, placeId, request));
  }

  registerTradeLocation(request: RegisterTradeLocationRequest) {
    return this.write('TL-02', () => tradeWrites.registerTradeLocation(this.context, request));
  }

  updateTradeAttributes(placeId: string, request: UpdateTradeAttributesRequest, ifMatch: number) {
    return this.write('TL-04', () => tradeWrites.updateTradeAttributes(this.context, placeId, request, ifMatch));
  }

  addPlaceName(placeId: string, request: AddPlaceNameRequest, ifMatch: number) {
    return this.write('PL-07', () => geoChanges.addPlaceName(this.context, placeId, request, ifMatch));
  }

  expirePlaceName(placeId: string, nameId: string, request: EndValidityRequest, ifMatch: number) {
    return this.write('PL-08', () => geoChanges.expirePlaceName(this.context, { placeId, nameId }, request, ifMatch));
  }

  listSuccessions(query: SuccessionQuery, options?: ReadOptions) {
    return this.run(() => geoChanges.listSuccessions(this.context, query), options);
  }

  getSuccession(successionId: string, options?: ReadOptions) {
    return this.run(() => geoChanges.getSuccession(this.context, successionId), options);
  }

  proposeSuccession(request: ProposeSuccessionRequest) {
    return this.write('SU-02', () => geoChanges.proposeSuccession(this.context, request));
  }

  approveSuccession(successionId: string, request: ReasonRequest, ifMatch: number) {
    return this.write('SU-04', () => geoChanges.approveSuccession(this.context, successionId, request, ifMatch));
  }

  rejectSuccession(successionId: string, request: RequiredReasonRequest, ifMatch: number) {
    return this.write('SU-05', () => geoChanges.rejectSuccession(this.context, successionId, request, ifMatch));
  }

  retrySuccessionParticipant(successionId: string, participantId: string, request: ReasonRequest, ifMatch: number) {
    return this.write('SU-08', () => geoChanges.retrySuccessionParticipant(this.context, { successionId, participantId }, request, ifMatch));
  }

  listAffectedAddresses(successionId: string, query: AffectedAddressQuery, options?: ReadOptions) {
    return this.run(() => geoChanges.listAffectedAddresses(this.context, successionId, query), options);
  }

  resolveAffectedAddress(successionId: string, reviewId: string, request: ResolveAffectedAddressRequest, ifMatch: number) {
    return this.write('SU-07', () => geoChanges.resolveAffectedAddress(this.context, { successionId, reviewId }, request, ifMatch));
  }

  listPostalZones(query: PostalZoneQuery, options?: ReadOptions) {
    return this.run(() => geoChanges.listPostalZones(this.context, query), options);
  }

  getPostalZone(postalZoneId: string, options?: ReadOptions) {
    return this.run(() => geoChanges.getPostalZone(this.context, postalZoneId), options);
  }

  registerPostalZone(request: RegisterPostalZoneRequest) {
    return this.write('PZ-02', () => geoChanges.registerPostalZone(this.context, request));
  }

  replacePostalZonePlaces(postalZoneId: string, placeIds: readonly string[], ifMatch: number) {
    return this.write('PZ-04', () => geoChanges.replacePostalZonePlaces(this.context, postalZoneId, placeIds, ifMatch));
  }

  expirePostalZone(postalZoneId: string, request: EndValidityRequest, ifMatch: number) {
    return this.write('PZ-05', () => geoChanges.expirePostalZone(this.context, postalZoneId, request, ifMatch));
  }

  listImports(query: ImportQuery, options?: ReadOptions) {
    return this.run(() => geoImports.listImports(this.context, query), options);
  }

  uploadImport(request: UploadImportRequest) {
    return this.write('IM-02', () => geoImports.uploadImport(this.context, request));
  }

  getImport(importId: string, options?: ReadOptions) {
    return this.run(() => geoImports.getImport(this.context, importId), options);
  }

  listImportDiffs(importId: string, query: ImportDiffQuery, options?: ReadOptions) {
    return this.run(() => geoImports.listImportDiffs(this.context, importId, query), options);
  }

  decideImportDiffs(importId: string, request: DiffDecisionsRequest, ifMatch: number) {
    return this.write('IM-05', () => geoImports.decideImportDiffs(this.context, importId, request, ifMatch));
  }

  approveImport(importId: string, request: ReasonRequest, ifMatch: number) {
    return this.write('IM-06', () => geoImports.approveImport(this.context, importId, request, ifMatch));
  }

  rejectImport(importId: string, request: RequiredReasonRequest, ifMatch: number) {
    return this.write('IM-07', () => geoImports.rejectImport(this.context, importId, request, ifMatch));
  }

  listCodeSchemes(filter: CodeSchemeFilter, options?: ReadOptions) {
    return this.run(() => geoQueries.listCodeSchemes(this.context, filter), options);
  }

  getCodeScheme(schemeCode: string, options?: ReadOptions) {
    return this.run(() => geoCatalogs.getCodeScheme(this.context, schemeCode), options);
  }

  registerCodeScheme(request: RegisterCodeSchemeRequest) {
    return this.write('SC-02', () => geoCatalogs.registerCodeScheme(this.context, request));
  }

  updateCodeScheme(schemeCode: string, input: CodeSchemeInput, ifMatch: number) {
    return this.write('SC-04', () => geoCatalogs.updateCodeScheme(this.context, schemeCode, input, ifMatch));
  }

  deactivateCodeScheme(schemeCode: string, request: ReasonRequest, ifMatch: number) {
    return this.write('SC-05', () => geoCatalogs.changeCodeSchemeStatus(this.context, schemeCode, { request, ifMatch, activate: false }));
  }

  activateCodeScheme(schemeCode: string, request: ReasonRequest, ifMatch: number) {
    return this.write('SC-06', () => geoCatalogs.changeCodeSchemeStatus(this.context, schemeCode, { request, ifMatch, activate: true }));
  }

  listSources(options?: ReadOptions) {
    return this.run(() => geoQueries.listSources(this.context), options);
  }

  getSource(sourceCode: string, options?: ReadOptions) {
    return this.run(() => geoCatalogs.getSource(this.context, sourceCode), options);
  }

  registerSource(request: RegisterSourceRequest) {
    return this.write('SL-02', () => geoCatalogs.registerSource(this.context, request));
  }

  updateSourceLicense(sourceCode: string, request: UpdateLicenseRequest, ifMatch: number) {
    return this.write('SL-04', () => geoCatalogs.updateSourceLicense(this.context, sourceCode, request, ifMatch));
  }

  listParties(query: PartyQuery, options?: ReadOptions): Promise<PartyPage> {
    return this.run(() => (this.mode === 'empty' ? this.emptyParties(query) : queries.listParties(this.context, query)), options);
  }

  listPartiesByCursor(query: PartyCursorQuery, options?: ReadOptions): Promise<PartyCursorPage> {
    return this.run(() => (this.mode === 'empty' ? this.emptyPartiesByCursor(query) : queries.listPartiesByCursor(this.context, query)), options);
  }

  getParty(partyId: string, options?: ReadOptions): Promise<Party> {
    return this.run(() => {
      const party = findParty(this.context, partyId);
      const today = this.context.clock.today();
      const { geoPlaces, geoCountries, siteLocations } = this.context.store;
      return toParty(party, today, { places: geoPlaces, countries: geoCountries, parties: this.context.store.parties, locations: siteLocations }, businessUnits.partyBusinessUnits(this.context.store, party, today));
    }, options);
  }

  registerParty(request: RegisterPartyRequest): Promise<PartyCreatedResponse> {
    return this.write('P-02', () => {
      bodies.assertDeclared(request, bodies.REGISTER_PARTY);
      const created = parties.registerParty(this.context, request);
      // 0.32.0 (D-1057): el `201` de P-02 devuelve la ubicación resuelta, como el API.
      const { geoCountries, geoPlaces } = this.context.store;
      return { ...created, location: toLocation(this.context.store.parties.get(created.id)?.location, geoCountries, geoPlaces) };
    });
  }

  renameParty(partyId: string, request: RenamePartyRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-04', () => {
      bodies.assertDeclared(request, bodies.RENAME_PARTY);
      return parties.renameParty(this.context, partyId, request, ifMatch);
    });
  }

  suspendParty(partyId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-05', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return parties.suspendParty(this.context, partyId, request, ifMatch);
    });
  }

  activateParty(partyId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-06', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return parties.activateParty(this.context, partyId, request, ifMatch);
    });
  }

  archiveParty(partyId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('P-07', () => parties.archiveParty(this.context, partyId, ifMatch));
  }

  addIdentifier(partyId: string, request: AddIdentifierRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.write('P-09', () => {
      bodies.assertDeclared(request, bodies.ADD_IDENTIFIER);
      return parties.addIdentifier(this.context, partyId, request, ifMatch);
    });
  }

  expireIdentifier(partyId: string, identifierId: string, request: EndValidityRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-10', () => {
      bodies.assertDeclared(request, bodies.END_VALIDITY);
      return parties.expireIdentifier(this.context, { partyId, id: identifierId }, request, ifMatch);
    });
  }

  assignRole(partyId: string, request: RoleInput, ifMatch: number): Promise<CreatedResponse> {
    return this.write('P-12', () => {
      bodies.assertDeclared(request, bodies.ROLE);
      return roles.assignRole(this.context, partyId, request, ifMatch);
    });
  }

  suspendRole(partyId: string, roleId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-13', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return roles.suspendRole(this.context, { partyId, id: roleId }, request, ifMatch);
    });
  }

  activateRole(partyId: string, roleId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-14', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return roles.activateRole(this.context, { partyId, id: roleId }, request, ifMatch);
    });
  }

  terminateRole(partyId: string, roleId: string, request: EndValidityRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-15', () => {
      bodies.assertDeclared(request, bodies.END_VALIDITY);
      return roles.terminateRole(this.context, { partyId, id: roleId }, request, ifMatch);
    });
  }

  // --- Tenant y sus sedes (API-MDM-001 1.0.0, T-01 a T-19) ---

  listTenants(query: TenantQuery, options?: ReadOptions): Promise<TenantPage> {
    return this.run(() => {
      if (this.mode !== 'empty') return tenants.listTenants(this.context, query);
      tenants.checkTenantListing(query);
      return { items: [], nextCursor: null, hasMore: false };
    }, options);
  }

  registerTenant(request: RegisterTenantRequest): Promise<CreatedResponse> {
    return this.logisticsWrite('T-02', request, bodies.REGISTER_TENANT, (context) => tenants.registerTenant(context, request));
  }

  getTenant(tenantId: string, options?: ReadOptions): Promise<Tenant> {
    return this.run(() => tenants.getTenant(this.context, tenantId), options);
  }

  changeTenant(tenantId: string, request: ChangeTenantRequest, ifMatch: number): Promise<WriteResult> {
    return this.logisticsWrite('T-04', request, bodies.CHANGE_TENANT, (context) => tenants.changeTenant(context, tenantId, request, ifMatch));
  }

  suspendTenant(tenantId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-05', () => tenants.setTenantActive(this.context, tenantId, ifMatch, false));
  }

  activateTenant(tenantId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-06', () => tenants.setTenantActive(this.context, tenantId, ifMatch, true));
  }

  archiveTenant(tenantId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-07', () => tenants.archiveTenant(this.context, tenantId, ifMatch));
  }

  linkTenantOrganization(tenantId: string, request: LinkTenantOrganizationRequest, ifMatch: number): Promise<WriteResult> {
    return this.logisticsWrite('T-08', request, bodies.LINK_TENANT_ORGANIZATION, (context) => tenants.linkTenantOrganization(context, tenantId, request, ifMatch));
  }

  unlinkTenantOrganization(tenantId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-09', () => tenants.unlinkTenantOrganization(this.context, tenantId, ifMatch));
  }

  confirmTenantBranchProposal(tenantId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-10', () => tenants.confirmTenantBranchProposal(this.context, tenantId, ifMatch));
  }

  rejectTenantBranchProposal(tenantId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-11', () => tenants.rejectTenantBranchProposal(this.context, tenantId, ifMatch));
  }

  openTenantBranch(tenantId: string, request: OpenEstablishmentRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.logisticsWrite('T-14', request, bodies.OPEN_TENANT_BRANCH, (context) => tenants.openTenantBranch(context, tenantId, request, ifMatch));
  }

  changeTenantBranch(tenantId: string, branchId: string, request: EstablishmentInput, ifMatch: number): Promise<WriteResult> {
    return this.logisticsWrite('T-16', request, bodies.CHANGE_TENANT_BRANCH, (context) => tenants.changeTenantBranch(context, { tenantId, branchId }, request, ifMatch));
  }

  deactivateTenantBranch(tenantId: string, branchId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-17', () => tenants.setTenantBranchActive(this.context, { tenantId, branchId }, ifMatch, false));
  }

  reactivateTenantBranch(tenantId: string, branchId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-18', () => tenants.setTenantBranchActive(this.context, { tenantId, branchId }, ifMatch, true));
  }

  closeTenantBranch(tenantId: string, branchId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('T-19', () => tenants.closeTenantBranch(this.context, { tenantId, branchId }, ifMatch));
  }

  listEstablishments(partyId: string, status: EstablishmentStatusFilter | null, options?: ReadOptions): Promise<readonly Establishment[]> {
    return this.run(() => queries.listEstablishments(this.context, partyId, status), options);
  }

  openEstablishment(partyId: string, request: OpenPartyEstablishmentRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.write('P-18', () => {
      bodies.assertDeclared(request, bodies.OPEN_ESTABLISHMENT);
      return establishments.openEstablishment(this.context, partyId, request, ifMatch);
    });
  }

  changeEstablishment(partyId: string, establishmentId: string, request: PartyEstablishmentInput, ifMatch: number): Promise<WriteResult> {
    return this.write('P-19', () => {
      bodies.assertDeclared(request, bodies.CHANGE_ESTABLISHMENT);
      return establishments.changeEstablishment(this.context, { partyId, id: establishmentId }, request, ifMatch);
    });
  }

  deactivateEstablishment(partyId: string, establishmentId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-20', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return establishments.deactivateEstablishment(this.context, { partyId, id: establishmentId }, request, ifMatch);
    });
  }

  reactivateEstablishment(partyId: string, establishmentId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-21', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return establishments.reactivateEstablishment(this.context, { partyId, id: establishmentId }, request, ifMatch);
    });
  }

  closeEstablishment(partyId: string, establishmentId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('P-22', () => establishments.closeEstablishment(this.context, { partyId, id: establishmentId }, ifMatch));
  }

  reportEstablishmentsWithoutPlace(limit: number, options?: ReadOptions): Promise<PlaceLinkReport> {
    return this.run(() => placeLink.reportEstablishmentsWithoutPlace(this.context, limit), options);
  }

  linkEstablishmentPlaces(request: PlaceLinkRequest, limit: number): Promise<PlaceLinkReport> {
    return this.write('P-24', () => {
      bodies.assertDeclared(request, bodies.PLACE_LINK);
      return placeLink.linkEstablishmentPlaces(this.context, request, limit);
    });
  }

  listEstablishmentsByPlace(placeId: string, query: PlaceEstablishmentQuery, options?: ReadOptions): Promise<PlaceEstablishmentPage> {
    return this.run(() => placeLink.listEstablishmentsByPlace(this.context, placeId, query), options);
  }

  listRelationships(query: RelationshipQuery, options?: ReadOptions): Promise<PartyRelationshipPage> {
    return this.run(() => queries.listRelationships(this.context, query), options);
  }

  startRelationship(request: StartRelationshipRequest): Promise<CreatedResponse> {
    return this.write('R-02', () => {
      bodies.assertDeclared(request, bodies.START_RELATIONSHIP);
      return links.startRelationship(this.context, request);
    });
  }

  endRelationship(relationshipId: string, request: EndValidityRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('R-04', () => {
      bodies.assertDeclared(request, bodies.END_VALIDITY);
      return links.endRelationship(this.context, relationshipId, request, ifMatch);
    });
  }

  listExternalReferences(query: ExternalReferenceQuery, options?: ReadOptions): Promise<ExternalReferencePage> {
    return this.run(() => queries.listExternalReferences(this.context, query), options);
  }

  linkExternalReference(request: LinkExternalReferenceRequest): Promise<CreatedResponse> {
    return this.write('X-02', () => {
      bodies.assertDeclared(request, bodies.LINK_EXTERNAL_REFERENCE);
      return links.linkExternalReference(this.context, request);
    });
  }

  unlinkExternalReference(externalReferenceId: string, ifMatch: number): Promise<WriteResult> {
    return this.write('X-04', () => links.unlinkExternalReference(this.context, externalReferenceId, ifMatch));
  }

  listIdentifierSchemes(filter: IdentifierSchemeFilter, options?: ReadOptions): Promise<CatalogPage<IdentifierScheme>> {
    return this.run(() => ({ items: identifierSchemes.listIdentifierSchemes(this.context, filter) }), options);
  }

  getIdentifierScheme(code: string, options?: ReadOptions): Promise<IdentifierScheme> {
    return this.run(() => identifierSchemes.getIdentifierScheme(this.context, code), options);
  }

  createIdentifierScheme(request: CreateIdentifierSchemeRequest): Promise<IdentifierSchemeCreatedResponse> {
    return this.write('C-14', () => identifierSchemes.createIdentifierScheme(this.context, request));
  }

  changeIdentifierScheme(code: string, request: IdentifierSchemeInput, ifMatch: number): Promise<WriteResult> {
    return this.write('C-15', () => identifierSchemes.changeIdentifierScheme(this.context, code, request, ifMatch));
  }

  deactivateIdentifierScheme(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-16', () => identifierSchemes.deactivateIdentifierScheme(this.context, code, ifMatch));
  }

  activateIdentifierScheme(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-17', () => identifierSchemes.activateIdentifierScheme(this.context, code, ifMatch));
  }

  listRoleTypes(filter: RoleTypeFilter, options?: ReadOptions): Promise<CatalogPage<PartyRoleType>> {
    return this.run(() => ({ items: roleTypes.listRoleTypes(this.context, filter) }), options);
  }

  getRoleType(code: string, options?: ReadOptions): Promise<PartyRoleType> {
    return this.run(() => roleTypes.getRoleType(this.context, code), options);
  }

  getRoleTypeImpact(code: string, query: RoleTypeImpactQuery, options?: ReadOptions): Promise<RoleTypeImpact> {
    return this.run(() => roleTypeImpact.getRoleTypeImpact(this.context, code, query), options);
  }

  createRoleType(request: CreateRoleTypeRequest): Promise<RoleTypeCreatedResponse> {
    return this.write('C-05', () => {
      bodies.assertDeclared(request, bodies.CREATE_ROLE_TYPE);
      return roleTypes.createRoleType(this.context, request);
    });
  }

  changeRoleType(code: string, request: RoleTypeInput, ifMatch: number): Promise<WriteResult> {
    return this.write('C-06', () => {
      bodies.assertDeclared(request, bodies.ROLE_TYPE);
      return roleTypes.changeRoleType(this.context, code, request, ifMatch);
    });
  }

  deactivateRoleType(code: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('C-07', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return roleTypes.deactivateRoleType(this.context, code, request, ifMatch);
    });
  }

  activateRoleType(code: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('C-08', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return roleTypes.activateRoleType(this.context, code, request, ifMatch);
    });
  }

  listExternalSystems(filter: ExternalSystemFilter, options?: ReadOptions): Promise<CatalogPage<ExternalSystem>> {
    return this.run(() => ({ items: externalSystems.listExternalSystems(this.context, filter) }), options);
  }

  getExternalSystem(code: string, options?: ReadOptions): Promise<ExternalSystem> {
    return this.run(() => externalSystems.getExternalSystem(this.context, code), options);
  }

  createExternalSystem(request: CreateExternalSystemRequest): Promise<ExternalSystemCreatedResponse> {
    return this.write('C-10', () => {
      bodies.assertDeclared(request, bodies.CREATE_EXTERNAL_SYSTEM);
      return externalSystems.createExternalSystem(this.context, request);
    });
  }

  changeExternalSystem(code: string, request: ExternalSystemInput, ifMatch: number): Promise<WriteResult> {
    return this.write('C-11', () => {
      bodies.assertDeclared(request, bodies.EXTERNAL_SYSTEM);
      return externalSystems.changeExternalSystem(this.context, code, request, ifMatch);
    });
  }

  deactivateExternalSystem(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-12', () => externalSystems.deactivateExternalSystem(this.context, code, ifMatch));
  }

  activateExternalSystem(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-13', () => externalSystems.activateExternalSystem(this.context, code, ifMatch));
  }

  classifyParty(partyId: string, request: ClassifyPartyRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.write('P-30', () => {
      bodies.assertDeclared(request, bodies.CLASSIFY_PARTY);
      return classifications.classifyParty(this.context, partyId, request, ifMatch);
    });
  }

  endClassification(partyId: string, classificationId: string, request: EndValidityRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-31', () => {
      bodies.assertDeclared(request, bodies.END_VALIDITY);
      return classifications.endClassification(this.context, { partyId, id: classificationId }, request, ifMatch);
    });
  }

  listClassificationSchemes(options?: ReadOptions): Promise<CatalogPage<ClassificationScheme>> {
    return this.run(() => ({ items: CLASSIFICATION_SCHEMES.filter((scheme) => scheme.isActive).map((scheme) => ({ ...scheme, values: scheme.values.map((value) => ({ ...value })) })) }), options);
  }

  // --- Ubicaciones (API-MDM-007) ---

  listSiteLocations(query: SiteLocationQuery, options?: ReadOptions) {
    return this.run(() => {
      const page = siteLocations.listSiteLocations(this.context, query);
      return this.mode === 'empty' ? { items: [], nextCursor: null, hasMore: false } : page;
    }, options);
  }

  getSiteLocation(locationId: string, options?: ReadOptions) {
    return this.run(() => siteLocations.getSiteLocation(this.context, locationId), options);
  }

  registerSiteLocation(request: RegisterSiteLocationRequest) {
    return this.logisticsWrite('LO-02', request, bodies.REGISTER_SITE_LOCATION, (context) => siteLocations.registerSiteLocation(context, request));
  }

  changeSiteLocation(locationId: string, request: SiteLocationInput, ifMatch: number) {
    return this.logisticsWrite('LO-04', request, bodies.CHANGE_SITE_LOCATION, (context) => siteLocations.changeSiteLocation(context, locationId, request, ifMatch));
  }

  deactivateSiteLocation(locationId: string, request: ReasonRequest, ifMatch: number) {
    return this.logisticsWrite('LO-05', request, bodies.REASON, (context) => siteLocations.switchSiteLocation(context, { locationId, status: 'Inactive' }, request, ifMatch));
  }

  activateSiteLocation(locationId: string, request: ReasonRequest, ifMatch: number) {
    return this.logisticsWrite('LO-06', request, bodies.REASON, (context) => siteLocations.switchSiteLocation(context, { locationId, status: 'Active' }, request, ifMatch));
  }

  addSiteLocationIdentifier(locationId: string, request: AddLocationIdentifierRequest, ifMatch: number) {
    return this.logisticsWrite('LO-07', request, bodies.LOCATION_IDENTIFIER, (context) => siteLocations.addIdentifier(context, locationId, request, ifMatch));
  }

  endSiteLocationIdentifier(ref: LocationIdentifierRef, request: EndValidityRequest, ifMatch: number) {
    return this.logisticsWrite('LO-08', request, bodies.END_VALIDITY, (context) => siteLocations.endIdentifier(context, ref, request, ifMatch));
  }

  listSiteLocationUses(locationId: string, options?: ReadOptions) {
    return this.run(() => siteLocations.listUses(this.context, locationId), options);
  }

  findSimilarSiteLocations(query: SimilarLocationQuery, options?: ReadOptions) {
    return this.run(() => siteLocations.findSimilar(this.context, query), options);
  }

  listSiteLocationTypes(options?: ReadOptions) {
    return this.run(() => ({ items: SITE_LOCATION_TYPES.filter((type) => type.isActive) }), options);
  }

  proposeSiteLocationPoints(request: PointProposalRequest) {
    return this.run(() => {
      bodies.assertDeclared(request, bodies.POINT_PROPOSAL);
      return proposePoints(this.context, request);
    });
  }

  listEstablishmentKinds(options?: ReadOptions): Promise<CatalogPage<EstablishmentKind>> {
    return this.run(() => ({ items: ESTABLISHMENT_KINDS.filter((kind) => kind.isActive) }), options);
  }

  listRelationshipKinds(options?: ReadOptions): Promise<CatalogPage<RelationshipKind>> {
    return this.run(() => ({ items: relationshipKinds.listRelationshipKinds(this.context) }), options);
  }

  changeRelationshipKindRoleRules(code: string, request: RelationshipKindRoleRulesInput, ifMatch: number): Promise<WriteResult> {
    return this.write('C-24', () => {
      bodies.assertDeclared(request, bodies.RELATIONSHIP_KIND_ROLE_RULES);
      return relationshipKinds.changeRelationshipKindRoleRules(this.context, code, request, ifMatch);
    });
  }

  getRelationshipKindImpact(code: string, query: RelationshipKindImpactQuery, options?: ReadOptions): Promise<RelationshipKindImpact> {
    return this.run(() => relationshipKinds.getRelationshipKindImpact(this.context, code, query), options);
  }

  // Contactos de la organización (P-26 a P-29) y su catálogo (C-19 a C-23), API-MDM-002 0.20.0 (ADR-0294).
  listContacts(partyId: string, filter: ContactFilter, options?: ReadOptions): Promise<readonly PartyContact[]> {
    // Basta `party.read`; el detalle personal exige `party.read_contact`: sin él se omite (ADR-0294 D4.1).
    return this.run(() => contacts.listContacts(this.context, partyId, filter, canReadContacts(this.role)), options);
  }

  addContact(partyId: string, request: ContactInput, ifMatch: number): Promise<CreatedResponse> {
    return this.write('P-27', () => {
      bodies.assertDeclared(request, bodies.CONTACT);
      return contacts.addContact(this.context, partyId, request, ifMatch);
    });
  }

  changeContact(partyId: string, contactId: string, request: ContactInput, ifMatch: number): Promise<WriteResult> {
    return this.write('P-28', () => {
      bodies.assertDeclared(request, bodies.CONTACT);
      return contacts.changeContact(this.context, { partyId, id: contactId }, request, ifMatch);
    });
  }

  deactivateContact(partyId: string, contactId: string, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('P-29', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return contacts.deactivateContact(this.context, { partyId, id: contactId }, request, ifMatch);
    });
  }

  listContactTypes(filter: ContactTypeFilter, options?: ReadOptions): Promise<CatalogPage<ContactType>> {
    return this.run(() => ({ items: contacts.listContactTypes(this.context, filter) }), options);
  }

  getContactType(code: string, options?: ReadOptions): Promise<ContactType> {
    return this.run(() => contacts.getContactType(this.context, code), options);
  }

  createContactType(request: CreateContactTypeRequest): Promise<ContactTypeCreatedResponse> {
    return this.write('C-20', () => {
      bodies.assertDeclared(request, bodies.CREATE_CONTACT_TYPE);
      return contacts.createContactType(this.context, request);
    });
  }

  changeContactType(code: string, request: ContactTypeInput, ifMatch: number): Promise<WriteResult> {
    return this.write('C-21', () => {
      bodies.assertDeclared(request, bodies.CONTACT_TYPE);
      return contacts.changeContactType(this.context, code, request, ifMatch);
    });
  }

  deactivateContactType(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-22', () => contacts.deactivateContactType(this.context, code, ifMatch));
  }

  activateContactType(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-23', () => contacts.activateContactType(this.context, code, ifMatch));
  }

  // Lugares y zonas de llenado del establecimiento (F-01 a F-14 y su catálogo), PROP-MDM-005 (D-961).
  listFillingSites(partyId: string, establishmentId: string, status: FillingSiteStatusFilter | null, options?: ReadOptions): Promise<readonly FillingSite[]> {
    return this.run(() => fillingSites.listFillingSites(this.context, partyId, establishmentId, status), options);
  }

  getFillingSite(ref: FillingSiteRef, options?: ReadOptions): Promise<FillingSite> {
    return this.run(() => fillingSites.getFillingSite(this.context, ref), options);
  }

  openFillingSite(partyId: string, establishmentId: string, request: OpenFillingSiteRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.write('F-03', () => {
      bodies.assertDeclared(request, bodies.OPEN_FILLING_SITE);
      return fillingSites.openFillingSite(this.context, { partyId, establishmentId }, request, ifMatch);
    });
  }

  changeFillingSite(ref: FillingSiteRef, request: FillingSiteInput, ifMatch: number): Promise<WriteResult> {
    return this.write('F-04', () => {
      bodies.assertDeclared(request, bodies.CHANGE_FILLING_SITE);
      return fillingSites.changeFillingSite(this.context, ref, request, ifMatch);
    });
  }

  deactivateFillingSite(ref: FillingSiteRef, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('F-05', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return fillingSites.deactivateFillingSite(this.context, ref, request, ifMatch);
    });
  }

  reactivateFillingSite(ref: FillingSiteRef, request: ReasonRequest, ifMatch: number): Promise<WriteResult> {
    return this.write('F-06', () => {
      bodies.assertDeclared(request, bodies.REASON);
      return fillingSites.reactivateFillingSite(this.context, ref, request, ifMatch);
    });
  }

  closeFillingSite(ref: FillingSiteRef, ifMatch: number): Promise<WriteResult> {
    return this.write('F-07', () => fillingSites.closeFillingSite(this.context, ref, ifMatch));
  }

  addFillingZone(ref: FillingSiteRef, request: AddFillingZoneRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.write('F-08', () => {
      bodies.assertDeclared(request, bodies.ADD_FILLING_ZONE);
      return fillingSites.addFillingZone(this.context, ref, request, ifMatch);
    });
  }

  changeFillingZone(ref: FillingZoneRef, request: FillingZoneInput, ifMatch: number): Promise<WriteResult> {
    return this.write('F-09', () => {
      bodies.assertDeclared(request, bodies.FILLING_ZONE);
      return fillingSites.changeFillingZone(this.context, ref, request, ifMatch);
    });
  }

  deactivateFillingZone(ref: FillingZoneRef, ifMatch: number): Promise<WriteResult> {
    return this.write('F-10', () => fillingSites.setFillingZoneActive(this.context, ref, false, ifMatch));
  }

  reactivateFillingZone(ref: FillingZoneRef, ifMatch: number): Promise<WriteResult> {
    return this.write('F-11', () => fillingSites.setFillingZoneActive(this.context, ref, true, ifMatch));
  }

  getFillingZone(ref: FillingZoneRef, options?: ReadOptions): Promise<FillingZone> {
    return this.run(() => fillingSites.getFillingZone(this.context, ref), options);
  }

  searchFillingSites(query: FillingSiteQuery, options?: ReadOptions): Promise<FillingSitePage> {
    return this.run(() => fillingSites.searchFillingSites(this.context, query), options);
  }

  getFillingSitesBatch(ids: readonly string[], options?: ReadOptions): Promise<FillingSiteBatch> {
    return this.run(() => fillingSites.getFillingSitesBatch(this.context, ids), options);
  }

  listFillingSitesByPlace(placeId: string, query: FillingSiteByPlaceQuery, options?: ReadOptions): Promise<FillingSitePage> {
    return this.run(() => fillingSites.listFillingSitesByPlace(this.context, placeId, query), options);
  }

  listFillingSiteKinds(options?: ReadOptions): Promise<CatalogPage<FillingSiteKind>> {
    return this.run(() => ({ items: fillingSites.listFillingSiteKinds(this.context) }), options);
  }

  // Unidades de negocio de las empresas del grupo (PROP-MDM-006 §5, `organizacion_arch#ADR-0295`): catálogo C-27 a C-31,
  // asignaciones BU-01 a BU-05 y consulta transversal BU-06.
  listBusinessUnits(filter: BusinessUnitFilter, options?: ReadOptions): Promise<CatalogPage<BusinessUnit>> {
    return this.run(() => ({ items: businessUnits.listBusinessUnits(this.context, filter) }), options);
  }

  getBusinessUnit(code: string, options?: ReadOptions): Promise<BusinessUnit> {
    return this.run(() => businessUnits.getBusinessUnit(this.context, code), options);
  }

  createBusinessUnit(request: CreateBusinessUnitRequest): Promise<BusinessUnitCreatedResponse> {
    return this.logisticsWrite('C-28', request, bodies.CREATE_BUSINESS_UNIT, (context) => businessUnits.createBusinessUnit(context, request));
  }

  changeBusinessUnit(code: string, request: BusinessUnitInput, ifMatch: number): Promise<WriteResult> {
    return this.logisticsWrite('C-29', request, bodies.BUSINESS_UNIT, (context) => businessUnits.changeBusinessUnit(context, code, request, ifMatch));
  }

  deactivateBusinessUnit(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-30', () => businessUnits.deactivateBusinessUnit(this.context, code, ifMatch));
  }

  activateBusinessUnit(code: string, ifMatch: number): Promise<WriteResult> {
    return this.write('C-31', () => businessUnits.activateBusinessUnit(this.context, code, ifMatch));
  }

  listPartyBusinessUnits(partyId: string, query: PartyBusinessUnitQuery, options?: ReadOptions): Promise<readonly PartyBusinessUnit[]> {
    return this.run(() => businessUnits.listPartyBusinessUnits(this.context, partyId, query), options);
  }

  getPartyBusinessUnit(partyId: string, assignmentId: string, options?: ReadOptions): Promise<PartyBusinessUnit> {
    return this.run(() => businessUnits.getPartyBusinessUnit(this.context, { partyId, id: assignmentId }), options);
  }

  assignBusinessUnit(partyId: string, request: AssignBusinessUnitRequest, ifMatch: number): Promise<CreatedResponse> {
    return this.logisticsWrite('BU-03', request, bodies.ASSIGN_BUSINESS_UNIT, (context) => businessUnits.assignBusinessUnit(context, partyId, request, ifMatch));
  }

  changeBusinessUnitAssignment(partyId: string, assignmentId: string, request: ChangeBusinessUnitAssignmentRequest, ifMatch: number): Promise<WriteResult> {
    return this.logisticsWrite('BU-04', request, bodies.CHANGE_BUSINESS_UNIT_ASSIGNMENT, (context) =>
      businessUnits.changeBusinessUnitAssignment(context, { partyId, id: assignmentId }, request, ifMatch),
    );
  }

  endBusinessUnitAssignment(partyId: string, assignmentId: string, request: EndBusinessUnitAssignmentRequest, ifMatch: number): Promise<WriteResult> {
    return this.logisticsWrite('BU-05', request, bodies.END_BUSINESS_UNIT_ASSIGNMENT, (context) =>
      businessUnits.endBusinessUnitAssignment(context, { partyId, id: assignmentId }, request, ifMatch),
    );
  }

  searchBusinessUnitAssignments(query: BusinessUnitAssignmentQuery, options?: ReadOptions): Promise<BusinessUnitAssignmentPage> {
    return this.run(() => {
      if (this.mode !== 'empty') return businessUnits.searchBusinessUnitAssignments(this.context, query);
      // `empty`: sin filas, pero las reglas de consulta (400 y 422) siguen (G-229).
      businessUnits.checkBusinessUnitAssignmentQuery(this.context, query);
      return { items: [], nextCursor: null, hasMore: false };
    }, options);
  }
}
