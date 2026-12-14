import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import type { EndValidityRequest, ReasonRequest } from './requests.ts';
import type {
  CommentRequest,
  CountryCatalogFilter,
  CreateServiceRequest,
  LinkServiceExternalReferenceRequest,
  RequiredReasonRequest,
  ServiceCatalogFilter,
  ServiceHistoryQuery,
  ServiceQuery,
  TaxTreatmentInput,
  TaxTreatmentTarget,
  UpdateServiceRequest,
  UpdateUsageRequest,
  UsageInput,
} from './service-requests.ts';
import type {
  DetractionCode,
  Service,
  ServiceCatalogEntry,
  ServiceCatalogList,
  ServiceExternalReferenceList,
  ServiceHistoryPage,
  ServicePage,
  TaxAffectationType,
  UnitOfMeasure,
  UsageCreatedResponse,
  UsageKind,
} from './services.ts';
import type { ServiceCatalogCreatedResponse, ServiceCategoryInput, UnitOfMeasureInput } from './service-catalog-maintenance.ts';
import type { ServiceUsageAssignmentGateway } from './service-usage-assignments.ts';

/**
 * Puerto de datos del maestro de servicios (API-MDM-004): un método por cada `operationId` del OpenAPI. El catálogo
 * de paquetes (SP-01 a SP-06) se retiró el 2026-11-04: el servicio integral es el booleano `isIntegratedLogisticsService`.
 * Lo implementa `@mdm/mock`; mañana, el cliente HTTP. Errores: `MdmProblemError` con el `status` y el `code`
 * `service.*` del contrato. Toda escritura sobre el servicio, sus usos y sus tratamientos lleva la versión del
 * servicio (§2.1); la desvinculación, la de la referencia. Las asociaciones del uso con empresa y unidad (S-25 a S-28,
 * 0.12.0) van en `ServiceUsageAssignmentGateway`.
 */
export interface ServiceGateway extends ServiceUsageAssignmentGateway {
  // Servicio (S-01 a S-05).
  listServices(query: ServiceQuery, options?: ReadOptions): Promise<ServicePage>;
  createService(request: CreateServiceRequest): Promise<CreatedResponse>;
  getService(serviceId: string, options?: ReadOptions): Promise<Service>;
  updateService(serviceId: string, request: UpdateServiceRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** Descarta un borrador (`Discarded`, terminal). */
  discardService(serviceId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Activación con un segundo usuario (S-06 a S-09).
  requestServiceActivation(serviceId: string, request: CommentRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  withdrawServiceActivationRequest(serviceId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** `403` `service.activation.self_approval` si aprueba quien dio de alta o solicitó. */
  approveServiceActivation(serviceId: string, request: CommentRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  rejectServiceActivation(serviceId: string, request: RequiredReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Ciclo de vida (S-10 a S-12).
  blockService(serviceId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  unblockService(serviceId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  discontinueService(serviceId: string, request: RequiredReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Usos (S-13 a S-17).
  addServiceUsage(serviceId: string, request: UsageInput, ifMatch: ExpectedVersion): Promise<UsageCreatedResponse>;
  updateServiceUsage(serviceId: string, usageKind: UsageKind, request: UpdateUsageRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  removeServiceUsage(serviceId: string, usageKind: UsageKind, ifMatch: ExpectedVersion): Promise<WriteResult>;
  blockServiceUsage(serviceId: string, usageKind: UsageKind, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  unblockServiceUsage(serviceId: string, usageKind: UsageKind, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Tratamiento tributario (S-18 a S-20).
  addServiceTaxTreatment(serviceId: string, usageKind: UsageKind, request: TaxTreatmentInput, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  endServiceTaxTreatment(target: TaxTreatmentTarget, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  removeServiceTaxTreatment(target: TaxTreatmentTarget, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Historial (S-21).
  listServiceHistory(serviceId: string, query: ServiceHistoryQuery, options?: ReadOptions): Promise<ServiceHistoryPage>;

  // Referencias externas al ERP (S-22 a S-24): agregado propio.
  listServiceExternalReferences(serviceId: string, options?: ReadOptions): Promise<ServiceExternalReferenceList>;
  linkServiceExternalReference(serviceId: string, request: LinkServiceExternalReferenceRequest): Promise<CreatedResponse>;
  unlinkServiceExternalReference(serviceId: string, externalReferenceId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Catálogos (SC-01 a SC-05): solo lectura.
  listServiceCategories(filter: ServiceCatalogFilter, options?: ReadOptions): Promise<ServiceCatalogList<ServiceCatalogEntry>>;
  listUnitsOfMeasure(filter: ServiceCatalogFilter, options?: ReadOptions): Promise<ServiceCatalogList<UnitOfMeasure>>;
  listTaxAffectationTypes(filter: CountryCatalogFilter, options?: ReadOptions): Promise<ServiceCatalogList<TaxAffectationType>>;
  listDetractionCodes(filter: CountryCatalogFilter, options?: ReadOptions): Promise<ServiceCatalogList<DetractionCode>>;
  listAdditionalDataProfiles(filter: ServiceCatalogFilter, options?: ReadOptions): Promise<ServiceCatalogList<ServiceCatalogEntry>>;

  // Mantenimiento de categorías (SC-06 a SC-10) y unidades de medida (SC-11 a SC-15), PROPUESTA (2026-11-04): versión
  // propia por registro, ruta por código, alta en `Inactive`, el `PUT` repite el código y activar o desactivar va sin cuerpo.
  getServiceCategory(code: string, options?: ReadOptions): Promise<ServiceCatalogEntry>;
  createServiceCategory(request: ServiceCategoryInput): Promise<ServiceCatalogCreatedResponse>;
  changeServiceCategory(code: string, request: ServiceCategoryInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateServiceCategory(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  deactivateServiceCategory(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  getUnitOfMeasure(code: string, options?: ReadOptions): Promise<UnitOfMeasure>;
  createUnitOfMeasure(request: UnitOfMeasureInput): Promise<ServiceCatalogCreatedResponse>;
  changeUnitOfMeasure(code: string, request: UnitOfMeasureInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateUnitOfMeasure(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  deactivateUnitOfMeasure(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;

}
