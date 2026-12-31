import type { ReadOptions, WriteResult } from './gateway.ts';
import type {
  ContainerCatalogFilter,
  ContainerSize,
  ContainerSizeInput,
  ContainerSizeList,
  ContainerTechnology,
  ContainerTechnologyInput,
  ContainerTechnologyList,
  ProductType,
  ProductTypeInput,
  ProductTypeList,
  ShipmentType,
  ShipmentTypeInput,
  ShipmentTypeList,
  ContainerType,
  ContainerTypeInput,
  ContainerTypeList,
  LogisticsCreatedResponse,
  LogisticsDeactivateRequest,
  OperationRegime,
  OperationRegimeChange,
  OperationRegimeFilter,
  OperationRegimeInput,
  OperationRegimeList,
  OperationType,
  OperationTypeFilter,
  OperationTypeInput,
  OperationTypeList,
} from './logistics.ts';
import type {
  DangerousGoodsClass,
  DangerousGoodsClassChange,
  DangerousGoodsClassFilter,
  DangerousGoodsClassList,
  DangerousGoodsDivision,
  DangerousGoodsDivisionFilter,
  DangerousGoodsDivisionInput,
  DangerousGoodsDivisionList,
} from './dangerous-goods.ts';
import type { DangerousGoodsImportExecution, DangerousGoodsImportResult } from './dangerous-goods-imports.ts';
import type {
  ChangePortInstitutionRequest,
  CreatePortInstitutionRequest,
  PortInstitutionDetail,
  PortInstitutionImportReport,
  PortInstitutionImportRequest,
  PortInstitutionPage,
  PortInstitutionQuery,
} from './port-institutions.ts';
import type { ChangeVesselRequest, CorrectVesselImoRequest, CreateVesselRequest, VesselCreatedResponse, VesselDetail, VesselPage, VesselQuery } from './vessels.ts';
import type { ProductCreatedResponse, ProductDetail, ProductPage, ProductQuery, ProductRequest } from './products.ts';

/**
 * Puerto de datos de los catálogos de operación logística (API-MDM-005 0.6.0 §3.1 a §3.9; OpenAPI 0.2.0 sin los de
 * contenedor todavía: G-1021). Rutas de mantenimiento bajo `/logistics/…` con el código como clave; versión propia por registro (`If-Match`).
 * Errores: `MdmProblemError` con los `code` `logistics.*` de §5. Lectura con `logistics.read`; escritura con
 * `logistics.maintain` (§6, supuesto G-1019).
 */
export interface LogisticsGateway {
  /** OT-01: lista completa; `includeInactive`, `asOf`. */
  listOperationTypes(filter: OperationTypeFilter, options?: ReadOptions): Promise<OperationTypeList>;
  /** OT-03. */
  getOperationType(code: string, options?: ReadOptions): Promise<OperationType>;
  /** OT-02: alta en `Inactive`. */
  createOperationType(request: OperationTypeInput): Promise<LogisticsCreatedResponse>;
  /** OT-04: nombre, régimen, código aduanero y vigencia; el código no cambia. */
  changeOperationType(code: string, request: OperationTypeInput, ifMatch: number): Promise<WriteResult>;
  /** OT-05: activa; exige régimen activo (`409` `logistics.regime_inactive`). La primera activación de un sembrado es su validación. */
  activateOperationType(code: string, ifMatch: number): Promise<WriteResult>;
  /** OT-06: desactiva, con motivo opcional. */
  deactivateOperationType(code: string, request: LogisticsDeactivateRequest, ifMatch: number): Promise<WriteResult>;

  /** RG-01: lista por país (`countryCode` nulo, todos). */
  listOperationRegimes(filter: OperationRegimeFilter, options?: ReadOptions): Promise<OperationRegimeList>;
  /** RG-03. */
  getOperationRegime(code: string, options?: ReadOptions): Promise<OperationRegime>;
  /** RG-02: alta en `Inactive`; el país queda fijo. */
  createOperationRegime(request: OperationRegimeInput): Promise<LogisticsCreatedResponse>;
  /** RG-04: nombre, eje y vigencia. */
  changeOperationRegime(code: string, request: OperationRegimeChange, ifMatch: number): Promise<WriteResult>;
  /** RG-05. */
  activateOperationRegime(code: string, ifMatch: number): Promise<WriteResult>;
  /** RG-06: con tipos de operación activos que lo usan, `409` `logistics.regime_has_active_types` con `activeTypes`. */
  deactivateOperationRegime(code: string, ifMatch: number): Promise<WriteResult>;

  /** CT-01: lista completa. */
  listContainerTypes(filter: ContainerCatalogFilter, options?: ReadOptions): Promise<ContainerTypeList>;
  /** CT-03. */
  getContainerType(code: string, options?: ReadOptions): Promise<ContainerType>;
  /** CT-02: alta en `Inactive`. */
  createContainerType(request: ContainerTypeInput): Promise<LogisticsCreatedResponse>;
  /** CT-04: nombre, «Refrigerado» (fijo tras la primera activación: `409` `logistics.container_type.reefer_locked`) y vigencia. */
  changeContainerType(code: string, request: ContainerTypeInput, ifMatch: number): Promise<WriteResult>;
  /** CT-05: la primera activación fija «Refrigerado»; la de un sembrado es su validación. */
  activateContainerType(code: string, ifMatch: number): Promise<WriteResult>;
  /** CT-06. */
  deactivateContainerType(code: string, ifMatch: number): Promise<WriteResult>;

  /** CZ-01: lista completa, con el TEU calculado. */
  listContainerSizes(filter: ContainerCatalogFilter, options?: ReadOptions): Promise<ContainerSizeList>;
  /** CZ-03. */
  getContainerSize(code: string, options?: ReadOptions): Promise<ContainerSize>;
  /** CZ-02: alta en `Inactive`; pies de 10 a 60 (`422` `validation.out_of_range`). */
  createContainerSize(request: ContainerSizeInput): Promise<LogisticsCreatedResponse>;
  /** CZ-04: nombre, pies (fijos tras la primera activación: `409` `logistics.container_size.feet_locked`) y vigencia. */
  changeContainerSize(code: string, request: ContainerSizeInput, ifMatch: number): Promise<WriteResult>;
  /** CZ-05. */
  activateContainerSize(code: string, ifMatch: number): Promise<WriteResult>;
  /** CZ-06. */
  deactivateContainerSize(code: string, ifMatch: number): Promise<WriteResult>;

  /** CX-01: lista completa. */
  listContainerTechnologies(filter: ContainerCatalogFilter, options?: ReadOptions): Promise<ContainerTechnologyList>;
  /** CX-03. */
  getContainerTechnology(code: string, options?: ReadOptions): Promise<ContainerTechnology>;
  /** CX-02: alta en `Inactive`. */
  createContainerTechnology(request: ContainerTechnologyInput): Promise<LogisticsCreatedResponse>;
  /** CX-04: nombre y vigencia. */
  changeContainerTechnology(code: string, request: ContainerTechnologyInput, ifMatch: number): Promise<WriteResult>;
  /** CX-05. */
  activateContainerTechnology(code: string, ifMatch: number): Promise<WriteResult>;
  /** CX-06. */
  deactivateContainerTechnology(code: string, ifMatch: number): Promise<WriteResult>;

  /** PT-01: tipos de producto, lista completa (§3.10, propuesta). */
  listProductTypes(filter: ContainerCatalogFilter, options?: ReadOptions): Promise<ProductTypeList>;
  /** PT-03. */
  getProductType(code: string, options?: ReadOptions): Promise<ProductType>;
  /** PT-02: alta en `Inactive`. */
  createProductType(request: ProductTypeInput): Promise<LogisticsCreatedResponse>;
  /** PT-04: nombre y vigencia. */
  changeProductType(code: string, request: ProductTypeInput, ifMatch: number): Promise<WriteResult>;
  /** PT-05. */
  activateProductType(code: string, ifMatch: number): Promise<WriteResult>;
  /** PT-06. */
  deactivateProductType(code: string, ifMatch: number): Promise<WriteResult>;

  /** ST-01: tipos de embarque, lista completa (§3.11, propuesta). */
  listShipmentTypes(filter: ContainerCatalogFilter, options?: ReadOptions): Promise<ShipmentTypeList>;
  /** ST-03. */
  getShipmentType(code: string, options?: ReadOptions): Promise<ShipmentType>;
  /** ST-02: alta en `Inactive`. */
  createShipmentType(request: ShipmentTypeInput): Promise<LogisticsCreatedResponse>;
  /** ST-04: nombre, modalidad y vigencia. */
  changeShipmentType(code: string, request: ShipmentTypeInput, ifMatch: number): Promise<WriteResult>;
  /** ST-05. */
  activateShipmentType(code: string, ifMatch: number): Promise<WriteResult>;
  /** ST-06. */
  deactivateShipmentType(code: string, ifMatch: number): Promise<WriteResult>;

  /** DG-01: categorías IMO, lista completa (las nueve oficiales; no hay alta a mano, §3.7). */
  listDangerousGoodsClasses(filter: DangerousGoodsClassFilter, options?: ReadOptions): Promise<DangerousGoodsClassList>;
  /** DG-02. */
  getDangerousGoodsClass(code: string, options?: ReadOptions): Promise<DangerousGoodsClass>;
  /** DG-03: nombre, descripción y vigencia; `hasDivisions` es fijo. */
  changeDangerousGoodsClass(code: string, request: DangerousGoodsClassChange, ifMatch: number): Promise<WriteResult>;
  /** DG-04: la primera activación de un sembrado es su validación. */
  activateDangerousGoodsClass(code: string, ifMatch: number): Promise<WriteResult>;
  /** DG-05: con motivo opcional; con IMO activos, `409` `logistics.dangerous_goods_class_in_use`. */
  deactivateDangerousGoodsClass(code: string, request: LogisticsDeactivateRequest, ifMatch: number): Promise<WriteResult>;

  /** DD-01: IMO, lista completa; `classCode` opcional. */
  listDangerousGoodsDivisions(filter: DangerousGoodsDivisionFilter, options?: ReadOptions): Promise<DangerousGoodsDivisionList>;
  /** DD-03. */
  getDangerousGoodsDivision(code: string, options?: ReadOptions): Promise<DangerousGoodsDivision>;
  /** DD-02: alta en `Inactive`, también con la categoría inactiva (§3.8). */
  createDangerousGoodsDivision(request: DangerousGoodsDivisionInput): Promise<LogisticsCreatedResponse>;
  /** DD-04: nombre, descripción y vigencia; `code` y `classCode` inmutables. */
  changeDangerousGoodsDivision(code: string, request: DangerousGoodsDivisionInput, ifMatch: number): Promise<WriteResult>;
  /** DD-05: exige la categoría activa (`409` `logistics.dangerous_goods_class_inactive`). */
  activateDangerousGoodsDivision(code: string, ifMatch: number): Promise<WriteResult>;
  /** DD-06: con motivo opcional. */
  deactivateDangerousGoodsDivision(code: string, request: LogisticsDeactivateRequest, ifMatch: number): Promise<WriteResult>;

  /** DI-01: plantilla `.xlsx` con la cabecera y las filas actuales. */
  downloadDangerousGoodsTemplate(options?: ReadOptions): Promise<Blob>;
  /** DI-02: previsualiza el libro sin escribir nada; devuelve la huella y la versión del catálogo. */
  previewDangerousGoodsImport(file: File): Promise<DangerousGoodsImportResult>;
  /** DI-03: aplica lo previsualizado; si el libro o el catálogo cambiaron, `409` `logistics.dangerous_goods_import.preview_stale`. */
  executeDangerousGoodsImport(request: DangerousGoodsImportExecution): Promise<DangerousGoodsImportResult>;

  // Asociaciones puerto ↔ institución portuaria (PI-01 a PI-07, PROP-MDM-008 §4; se incorpora a API-MDM-005 §3.6).
  /** PI-01: exige `search`, `unLocode`, `institutionPartyId` o `status` (`422` `validation.filter_required`); por cursor, sin total. */
  listPortInstitutions(query: PortInstitutionQuery, options?: ReadOptions): Promise<PortInstitutionPage>;
  /** PI-03: con la auditoría; sin `304`. */
  getPortInstitution(code: string, options?: ReadOptions): Promise<PortInstitutionDetail>;
  /** PI-02: nace activa; sin `code`, el servidor lo arma desde `Party.Code` (§3.3). */
  createPortInstitution(request: CreatePortInstitutionRequest): Promise<LogisticsCreatedResponse>;
  /** PI-04: descripción y GISIS; el código, el puerto y la institución no cambian (INV-PI-09). */
  changePortInstitution(code: string, request: ChangePortInstitutionRequest, ifMatch: number): Promise<WriteResult>;
  /** PI-05: reactiva con INV-PI-02, INV-PI-04 e INV-PI-08. */
  activatePortInstitution(code: string, ifMatch: number): Promise<WriteResult>;
  /** PI-06: desactiva, sin cuerpo. */
  deactivatePortInstitution(code: string, ifMatch: number): Promise<WriteResult>;
  /**
   * PI-07: carga masiva desde CSV, todo o nada. Con `dryRun` (o con errores) no escribe nada; con errores y sin `dryRun`,
   * `422` `logistics.port_institution.import_invalid` con el mismo informe en `problem.importReport`.
   */
  importPortInstitutions(request: PortInstitutionImportRequest): Promise<PortInstitutionImportReport>;

  // Naves (VS-01 a VS-07, API-MDM-005 0.8.0 §3.12, organizacion_arch#ADR-0301): ruta por `vesselId`; `vessel.read` / `vessel.maintain`.
  /** VS-01: exige filtro (`422` `validation.filter_required`); por cursor, orden por nombre, sin total. */
  listVessels(query: VesselQuery, options?: ReadOptions): Promise<VesselPage>;
  /** VS-03: con la última corrección del IMO y la auditoría; sin `304`. */
  getVessel(vesselId: string, options?: ReadOptions): Promise<VesselDetail>;
  /** VS-02: nace activa; la naviera debe tener `SHIPPING_LINE` vigente (`409` `logistics.vessel.shipping_line_not_eligible`). */
  createVessel(request: CreateVesselRequest): Promise<VesselCreatedResponse>;
  /** VS-04: nombre, bandera, naviera, indicativo y MMSI; el IMO no cambia. */
  changeVessel(vesselId: string, request: ChangeVesselRequest, ifMatch: number): Promise<WriteResult>;
  /** VS-05: exige la naviera elegible. */
  activateVessel(vesselId: string, ifMatch: number): Promise<WriteResult>;
  /** VS-06. */
  deactivateVessel(vesselId: string, ifMatch: number): Promise<WriteResult>;
  /** VS-07: corrige el IMO con un motivo; `vessel.correct_identifier` (Responsable de MDM). */
  correctVesselImo(vesselId: string, request: CorrectVesselImoRequest, ifMatch: number): Promise<WriteResult>;

  // Productos (PD-01 a PD-06, §3.13): ruta por `productId`; `product.read` / `product.maintain`.
  /** PD-01: exige filtro; por cursor, orden por nombre, sin total. */
  listProducts(query: ProductQuery, options?: ReadOptions): Promise<ProductPage>;
  /** PD-03. */
  getProduct(productId: string, options?: ReadOptions): Promise<ProductDetail>;
  /** PD-02: nace activo. */
  createProduct(request: ProductRequest): Promise<ProductCreatedResponse>;
  /** PD-04: todo salvo el código. */
  changeProduct(productId: string, request: ProductRequest, ifMatch: number): Promise<WriteResult>;
  /** PD-05. */
  activateProduct(productId: string, ifMatch: number): Promise<WriteResult>;
  /** PD-06. */
  deactivateProduct(productId: string, ifMatch: number): Promise<WriteResult>;
}
