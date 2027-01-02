import type {
  BusinessUnit,
  BusinessUnitAssignment,
  CodeScheme,
  ContactType,
  ContainerSize,
  ContainerTechnology,
  ContainerType,
  Correspondence,
  Country,
  CountrySettings,
  Currency,
  DangerousGoodsClass,
  DangerousGoodsDivision,
  DetractionCode,
  Establishment,
  EstablishmentKind,
  ExternalReference,
  ExternalSystem,
  FillingSite,
  FillingSiteKind,
  IdentifierScheme,
  OperationRegime,
  OperationType,
  Party,
  PartyRelationship,
  PartyRole,
  PartyRoleType,
  PartySummary,
  Place,
  PortInstitutionDetail,
  ProductDetail,
  ProductType,
  RelationshipKind,
  Service,
  ServiceCatalogEntry,
  ServiceUsageAssignmentSearchItem,
  ShipmentType,
  Source,
  TaxAffectationType,
  TradeLocationSummary,
  UnitOfMeasure,
  VesselDetail,
} from '@mdm/contracts';

/**
 * Catálogo de lo que una conexión puede entregar (prototipo): toda entidad de MDM con consulta en el contrato y todos sus campos.
 * Los campos salen de los tipos del contrato: si a una entidad le falta uno, le sobra o cambia de tipo, esto no compila.
 *
 * No se ofrecen los contactos (datos personales), los inquilinos (los administra la suite) ni las importaciones (son procesos).
 */
type Base<V> = [V] extends [string]
  ? 'text'
  : [V] extends [number]
    ? 'number'
    : [V] extends [boolean]
      ? 'flag'
      : [V] extends [readonly string[]]
        ? 'texts'
        : [V] extends [readonly object[]]
          ? 'objects'
          : 'object';
type KindOf<V> = null extends V ? `${Base<NonNullable<V>>}?` : Base<V>;

/** Qué clase de valor lleva un campo; con `?`, puede venir vacío. */
export type FieldKind = `${'text' | 'number' | 'flag' | 'texts' | 'objects' | 'object'}${'' | '?'}`;

/** `id` y `version` van siempre; quién creó o cambió un registro es dato interno y no se entrega. */
type Hidden = 'id' | 'version' | 'redactedFields' | 'redactedSchemes' | `${string}By`;
type FieldsOf<T> = { readonly [K in Exclude<keyof T & string, Hidden>]: KindOf<T[K]> };

export const AREAS = ['parties', 'roles', 'locations', 'trade', 'services', 'settings'] as const;
export type Area = (typeof AREAS)[number];

interface EntityDefinition<T> {
  readonly area: Area;
  /** Recurso de la API: el del contrato de MDM. */
  readonly resource: string;
  /** Nombre de su modelo en los ejemplos de código; de él salen el nombre de su evento y el de su tabla. */
  readonly model: string;
  /** Sus registros pertenecen a un socio de negocio: el filtro de socios la acota. */
  readonly ofOrganization: boolean;
  /** Código del rol cuyos titulares vigentes entrega; `null` si no es la vista de un rol. */
  readonly role: string | null;
  readonly fields: FieldsOf<T>;
}

type Names = readonly [area: Area, resource: string, model: string];

const entity = <T>([area, resource, model]: Names, fields: FieldsOf<T>, ofOrganization = false): EntityDefinition<T> => ({ area, resource, model, ofOrganization, role: null, fields });

const CREATED = { createdAt: 'text', updatedAt: 'text?' } as const;
const CREATED_OPTIONAL = { createdAt: 'text?', updatedAt: 'text?' } as const;
const CATALOG_ITEM = { code: 'text', name: 'text', description: 'text?', isActive: 'flag' } as const;
const LOGISTICS_ITEM = { code: 'text', name: 'text', validFrom: 'text?', validTo: 'text?', status: 'text', seeded: 'flag', firstActivatedAt: 'text?' } as const;
const TAX_ITEM = { ...CATALOG_ITEM, countryCode: 'text', officialCode: 'text', seeded: 'flag', firstActivatedAt: 'text?', verifiedAt: 'text?' } as const;

/** Las sedes son una entidad propia: no se repiten dentro del socio de negocio. */
type BusinessPartner = Omit<Party, 'establishments'> & Pick<PartySummary, 'primaryIdentifier' | 'currentRoleTypeCodes'>;

/** Un socio de negocio visto desde uno de sus roles: sus datos y la vigencia de ese rol, sin los demás. */
type PartnerInRole = Omit<BusinessPartner, 'roles' | 'currentRoleTypeCodes' | 'businessUnits'> & {
  readonly roleValidFrom: PartyRole['validFrom'];
  readonly roleValidTo: PartyRole['validTo'];
};

const PARTNER = { code: 'text', type: 'text', legalName: 'text', tradeName: 'text?', status: 'text', primaryIdentifier: 'object?', identifiers: 'objects', location: 'object?', classifications: 'objects' } as const;

/**
 * Cada rol del socio de negocio se entrega como una entidad propia (D-067), con su evento y su tabla. Es una vista, no otro maestro
 * (ADR-0264): su identificador es el del socio, así que quien es cliente y proveedor lleva el mismo en las dos.
 */
const partnerRole = (role: string, model: string): EntityDefinition<PartnerInRole> => ({
  area: 'roles',
  resource: `parties?roleTypeCode=${role}`,
  model,
  ofOrganization: true,
  role,
  fields: { ...PARTNER, roleValidFrom: 'text', roleValidTo: 'text?', ...CREATED },
});

export const CATALOG = {
  businessPartner: entity<BusinessPartner>(['parties', 'parties', 'BusinessPartner'], {
    ...PARTNER,
    currentRoleTypeCodes: 'texts',
    roles: 'objects',
    businessUnits: 'objects',
    ...CREATED,
  }, true),
  site: entity<Establishment>(['parties', 'establishments', 'Site'], {
    partyId: 'text',
    code: 'text',
    name: 'text',
    kindCode: 'text',
    taxEstablishmentCode: 'text?',
    isPrincipal: 'flag',
    isActive: 'flag',
    isClosed: 'flag',
    closedAt: 'text?',
    purposes: 'objects',
    address: 'object',
    locationId: 'text?',
    location: 'object?',
  }, true),
  fillingSite: entity<FillingSite>(['parties', 'filling-sites', 'FillingSite'], {
    partyId: 'text',
    establishmentId: 'text',
    code: 'text',
    name: 'text',
    kindCode: 'text',
    status: 'text',
    validFrom: 'text',
    validTo: 'text?',
    isCurrent: 'flag',
    locationId: 'text?',
    location: 'object?',
    accessReference: 'text?',
    maxSimultaneousContainers: 'number?',
    acceptsReefer: 'flag',
    acceptsDangerousGoods: 'flag',
    acceptedDangerousGoodsCodes: 'texts',
    scheduleNotes: 'text?',
    observations: 'text?',
    closedAt: 'text?',
    zones: 'objects',
    ...CREATED,
  }, true),
  relationship: entity<PartyRelationship>(['parties', 'party-relationships', 'Relationship'], {
    fromPartyId: 'text',
    toPartyId: 'text',
    fromParty: 'object',
    toParty: 'object',
    kindCode: 'text',
    validFrom: 'text',
    validTo: 'text?',
    isCurrent: 'flag',
    status: 'text',
    ...CREATED,
  }, true),
  businessUnitAssignment: entity<BusinessUnitAssignment>(['parties', 'business-unit-assignments', 'BusinessUnitAssignment'], {
    partyId: 'text',
    partyCode: 'text',
    partyLegalName: 'text',
    partyStatus: 'text',
    partyVersion: 'number',
    partyRoleId: 'text',
    businessUnitCode: 'text',
    businessUnitName: 'text',
    businessUnitIsActive: 'flag',
    status: 'text',
    displayStatus: 'text',
    validFrom: 'text',
    validTo: 'text?',
    asOf: 'text',
    isCurrent: 'flag',
    isEffective: 'flag',
    effectiveness: 'text',
    observations: 'text?',
    systems: 'objects',
    endedAt: 'text?',
    ...CREATED,
  }, true),
  externalReference: entity<ExternalReference>(['parties', 'external-references', 'ExternalReference'], {
    systemCode: 'text',
    systemInstance: 'text?',
    externalObjectType: 'text',
    externalKey: 'text',
    mdmObjectType: 'text',
    mdmObjectId: 'text',
    partyId: 'text',
    syncStatus: 'text',
    lastSyncedVersion: 'number?',
    reconciled: 'flag',
    ...CREATED,
  }, true),

  // Los roles de la carga inicial de MDM. La institución portuaria ya es una entidad, con su puerto; los roles que cree un tenant viajan en
  // `currentRoleTypeCodes` del socio de negocio (G-728).
  customer: partnerRole('CUSTOMER', 'Customer'),
  supplier: partnerRole('SUPPLIER', 'Supplier'),
  carrier: partnerRole('CARRIER', 'Carrier'),
  customsBroker: partnerRole('CUSTOMS_BROKER', 'CustomsBroker'),
  shippingAgent: partnerRole('SHIPPING_AGENT', 'ShippingAgent'),
  internalCompany: partnerRole('INTERNAL_COMPANY', 'InternalCompany'),
  freightForwarder: partnerRole('FREIGHT_FORWARDER', 'FreightForwarder'),
  consignee: partnerRole('CONSIGNEE', 'Consignee'),
  consignor: partnerRole('CONSIGNOR', 'Consignor'),
  notifyParty: partnerRole('NOTIFY_PARTY', 'NotifyParty'),
  exporter: partnerRole('EXPORTER', 'Exporter'),
  importer: partnerRole('IMPORTER', 'Importer'),
  warehouseKeeper: partnerRole('WAREHOUSE_KEEPER', 'WarehouseKeeper'),
  shippingLine: partnerRole('SHIPPING_LINE', 'ShippingLine'),

  country: entity<Omit<Country, 'placeId'>>(['locations', 'geo/countries', 'Country'], {
    alpha2: 'text',
    alpha3: 'text',
    numeric: 'text',
    officialName: 'text',
    englishName: 'text?',
    status: 'text',
    levelCount: 'number',
    validFrom: 'text?',
    validTo: 'text?',
    codes: 'objects',
    territorialSchema: 'object',
    ...CREATED,
  }),
  place: entity<Place>(['locations', 'geo/places', 'Place'], {
    type: 'text',
    status: 'text',
    countryCode: 'text',
    level: 'number?',
    levelLabel: 'text?',
    officialName: 'text',
    canonicalCode: 'object?',
    parentId: 'text?',
    path: 'text',
    displayPath: 'text',
    ancestors: 'objects',
    validFrom: 'text?',
    validTo: 'text?',
    isCurrent: 'flag',
    names: 'objects',
    codes: 'objects',
    geoReference: 'object?',
    tradeLocation: 'object?',
    successions: 'objects',
    childCount: 'number',
    license: 'object',
    ...CREATED,
  }),
  port: entity<Omit<TradeLocationSummary, 'matchedName'>>(['locations', 'geo/trade-locations', 'Port'], {
    type: 'text',
    status: 'text',
    countryCode: 'text',
    level: 'number?',
    officialName: 'text',
    canonicalCode: 'object?',
    parentId: 'text?',
    path: 'text',
    displayPath: 'text',
    tradeLocation: 'object',
  }),
  portInstitution: entity<PortInstitutionDetail>(['locations', 'logistics/port-institutions', 'PortInstitution'], {
    code: 'text',
    description: 'text',
    port: 'object',
    institution: 'object',
    gisisNumber: 'text?',
    status: 'text',
    ...CREATED_OPTIONAL,
  }),
  correspondence: entity<Correspondence>(['locations', 'geo/code-correspondences', 'CodeCorrespondence'], {
    from: 'object',
    to: 'object',
    kind: 'text',
    validFrom: 'text',
    validTo: 'text?',
    isCurrent: 'flag',
    note: 'text?',
    source: 'object',
    ...CREATED,
  }),
  codeScheme: entity<CodeScheme>(['locations', 'geo/code-schemes', 'CodeScheme'], {
    code: 'text',
    name: 'text',
    authority: 'text',
    description: 'text?',
    countryCode: 'text?',
    appliesTo: 'texts',
    valuePattern: 'text',
    maxLength: 'number',
    prefixRule: 'text',
    isCanonical: 'flag',
    defaultSourceCode: 'text',
    isActive: 'flag',
    codeCount: 'number',
  }),
  source: entity<Source>(['locations', 'geo/sources', 'DataSource'], {
    code: 'text',
    authority: 'text',
    licenseName: 'text',
    licenseUrl: 'text?',
    attributionText: 'text?',
    redistribution: 'text',
    confirmedOn: 'text?',
    evidenceRef: 'text?',
  }),

  operationType: entity<OperationType>(['trade', 'logistics/operation-types', 'OperationType'], { ...LOGISTICS_ITEM, regimeCode: 'text?', customsCode: 'text?' }),
  operationRegime: entity<OperationRegime>(['trade', 'logistics/operation-regimes', 'OperationRegime'], { ...LOGISTICS_ITEM, countryCode: 'text', axis: 'text' }),
  containerType: entity<ContainerType>(['trade', 'logistics/container-types', 'ContainerType'], { ...LOGISTICS_ITEM, isReefer: 'flag' }),
  containerSize: entity<ContainerSize>(['trade', 'logistics/container-sizes', 'ContainerSize'], { ...LOGISTICS_ITEM, feet: 'number', teu: 'number' }),
  containerTechnology: entity<ContainerTechnology>(['trade', 'logistics/container-technologies', 'ContainerTechnology'], LOGISTICS_ITEM),
  dangerousGoodsClass: entity<DangerousGoodsClass>(['trade', 'logistics/dangerous-goods-classes', 'DangerousGoodsClass'], {
    ...LOGISTICS_ITEM,
    ...CREATED_OPTIONAL,
    description: 'text?',
    hasDivisions: 'flag',
    divisionCount: 'number',
    activeDivisionCount: 'number',
    deactivationReason: 'text?',
  }),
  dangerousGoodsDivision: entity<DangerousGoodsDivision>(['trade', 'logistics/dangerous-goods-divisions', 'DangerousGoodsDivision'], {
    ...LOGISTICS_ITEM,
    ...CREATED_OPTIONAL,
    classCode: 'text',
    description: 'text?',
    deactivationReason: 'text?',
  }),
  productType: entity<ProductType>(['trade', 'logistics/product-types', 'ProductType'], LOGISTICS_ITEM),
  shipmentType: entity<ShipmentType>(['trade', 'logistics/shipment-types', 'ShipmentType'], { ...LOGISTICS_ITEM, modality: 'text' }),
  vessel: entity<Omit<VesselDetail, 'vesselId'>>(['trade', 'logistics/vessels', 'Vessel'], {
    imoNumber: 'text',
    name: 'text',
    flag: 'object',
    shippingLine: 'object',
    callSign: 'text?',
    mmsi: 'text?',
    status: 'text',
    previousImoNumber: 'text?',
    imoCorrectionReason: 'text?',
    imoCorrections: 'objects',
    ...CREATED_OPTIONAL,
  }),
  product: entity<Omit<ProductDetail, 'productId'>>(['trade', 'logistics/products', 'Product'], {
    code: 'text',
    name: 'text',
    technicalDescription: 'text?',
    hsCode: 'text?',
    productTypes: 'objects',
    unitOfMeasure: 'object?',
    storageTemperatureMinC: 'number?',
    storageTemperatureMaxC: 'number?',
    dangerousGoodsDivision: 'object?',
    unNumber: 'text?',
    averageWeightKg: 'number?',
    averageVolumeM3: 'number?',
    status: 'text',
    ...CREATED_OPTIONAL,
  }),

  service: entity<Service>(['services', 'services', 'Service'], {
    code: 'text',
    name: 'text',
    invoiceDescription: 'text?',
    categoryCode: 'text',
    unitOfMeasureCode: 'text',
    additionalDataProfileCode: 'text?',
    isIntegratedLogisticsService: 'flag',
    validFrom: 'text?',
    validTo: 'text?',
    isCurrent: 'flag',
    status: 'text',
    usages: 'objects',
    activationRequest: 'object?',
    firstActivatedAt: 'text?',
    ...CREATED,
  }),
  serviceAssignment: entity<ServiceUsageAssignmentSearchItem>(['services', 'service-usage-assignments', 'ServiceAssignment'], {
    serviceId: 'text',
    serviceCode: 'text',
    serviceStatus: 'text',
    serviceVersion: 'number',
    usageKind: 'text',
    partyId: 'text',
    partyCode: 'text',
    businessUnitCode: 'text',
    establishments: 'objects?',
    status: 'text',
    displayStatus: 'text',
    validFrom: 'text',
    validTo: 'text?',
    asOf: 'text',
    isCurrent: 'flag',
    isEffective: 'flag',
    endedAt: 'text?',
    endReason: 'text?',
    createdAt: 'text',
  }, true),
  serviceCategory: entity<ServiceCatalogEntry>(['services', 'catalogs/service-categories', 'ServiceCategory'], CATALOG_ITEM),
  unitOfMeasure: entity<UnitOfMeasure>(['services', 'catalogs/units-of-measure', 'UnitOfMeasure'], { ...CATALOG_ITEM, unEce20Code: 'text?', taxCodes: 'objects', dimension: 'text?', measurementSystem: 'text?', conversion: 'object?' }),
  taxAffectationType: entity<TaxAffectationType>(['services', 'catalogs/tax-affectation-types', 'TaxAffectationType'], TAX_ITEM),
  detractionCode: entity<DetractionCode>(['services', 'catalogs/detraction-codes', 'DetractionCode'], { ...TAX_ITEM, ratePercent: 'number?', rates: 'objects' }),
  additionalDataProfile: entity<ServiceCatalogEntry>(['services', 'catalogs/additional-data-profiles', 'AdditionalDataProfile'], CATALOG_ITEM),

  countrySettings: entity<CountrySettings>(['settings', 'catalogs/regional-settings', 'CountrySettings'], {
    countryCode: 'text',
    currencyCodes: 'texts',
    timeZones: 'texts',
    formatLocale: 'text',
    measurementSystem: 'text',
    weekStart: 'number',
    clockCycle: 'text',
    ...CREATED,
  }),
  currency: entity<Currency>(['settings', 'catalogs/currencies', 'Currency'], { code: 'text', numericCode: 'text', name: 'text', minorUnits: 'number', isActive: 'flag' }),
  roleType: entity<PartyRoleType>(['settings', 'catalogs/party-role-types', 'RoleType'], {
    ...CATALOG_ITEM,
    unEdifact3035Code: 'text?',
    allowedPartyTypes: 'texts',
    requiresFiscalIdentifier: 'flag',
    allowsBusinessUnits: 'flag',
    nature: 'text',
    ...CREATED,
  }),
  relationshipKind: entity<RelationshipKind>(['settings', 'catalogs/relationship-kinds', 'RelationshipKind'], {
    code: 'text',
    name: 'text',
    fromLabel: 'text',
    toLabel: 'text',
    isActive: 'flag',
    fromRoleTypeCodes: 'texts',
    toRoleTypeCodes: 'texts',
    fromRoleRequired: 'flag',
    toRoleRequired: 'flag',
    updatedAt: 'text?',
  }),
  identifierScheme: entity<IdentifierScheme>(['settings', 'catalogs/identifier-schemes', 'IdentifierScheme'], {
    code: 'text',
    countryCode: 'text',
    name: 'text',
    issuingAuthority: 'text?',
    pattern: 'text?',
    minLength: 'number',
    maxLength: 'number',
    isFiscal: 'flag',
    iso6523Icd: 'text?',
    allowedPartyTypes: 'texts',
    formatHint: 'text?',
    example: 'text?',
    isActive: 'flag',
    ...CREATED,
  }),
  contactType: entity<ContactType>(['settings', 'catalogs/contact-types', 'ContactType'], { ...CATALOG_ITEM, ...CREATED }),
  businessUnit: entity<BusinessUnit>(['settings', 'catalogs/business-units', 'BusinessUnit'], { ...CATALOG_ITEM, ...CREATED }),
  externalSystem: entity<ExternalSystem>(['settings', 'catalogs/external-systems', 'ExternalSystem'], {
    ...CATALOG_ITEM,
    origin: 'text',
    acceptsReferences: 'flag',
    instances: 'objects',
    objectTypes: 'objects',
    ...CREATED,
  }),
  establishmentKind: entity<EstablishmentKind>(['settings', 'catalogs/establishment-kinds', 'SiteKind'], { code: 'text', name: 'text', isSupported: 'flag', isActive: 'flag' }),
  fillingSiteKind: entity<FillingSiteKind>(['settings', 'catalogs/filling-site-kinds', 'FillingSiteKind'], { code: 'text', name: 'text', isActive: 'flag' }),
} as const satisfies Readonly<Record<string, Omit<EntityDefinition<object>, 'fields'> & { readonly fields: Readonly<Record<string, FieldKind>> }>>;

export type Entity = keyof typeof CATALOG;
export type DatasetField = { [E in Entity]: keyof (typeof CATALOG)[E]['fields'] }[Entity];

export const ENTITIES = Object.keys(CATALOG) as readonly Entity[];

export function isEntity(value: unknown): value is Entity {
  return typeof value === 'string' && Object.hasOwn(CATALOG, value);
}

/** Todos los campos de una entidad, en el orden del catálogo. */
export function entityFields(id: Entity): readonly DatasetField[] {
  return Object.keys(CATALOG[id].fields) as DatasetField[];
}

export function fieldKind(id: Entity, field: DatasetField): FieldKind {
  const kinds: Readonly<Partial<Record<DatasetField, FieldKind>>> = CATALOG[id].fields;
  return kinds[field] ?? 'text?';
}

/** Qué es un texto con forma propia: un instante (`2026-12-22T10:00:00Z`) o una fecha civil (`2026-12-22`). */
export type TextFormat = 'instant' | 'date';

/** Sale del nombre del campo, como lo fija el contrato: `…At` es un instante; `validFrom`, `validTo` (también los del rol) y `…On`, fechas. */
export function textFormat(field: DatasetField): TextFormat | null {
  if (field.endsWith('At')) return 'instant';
  return /^(valid|roleValid)(From|To)$|On$|^asOf$/.test(field) ? 'date' : null;
}

/** Su nombre en topics y colas, siempre en inglés: el de su modelo en minúsculas y con guiones (`filling-site`). */
export function entityTopic(id: Entity): string {
  return CATALOG[id].model.replaceAll(/(?<=[a-z\d])(?=[A-Z])/g, '-').toLowerCase();
}

/** El modelo de MDM del que sale cada registro y cuyo identificador lleva: el de un rol es el socio de negocio. */
export function parentModel(id: Entity): string {
  return CATALOG[id].role === null ? CATALOG[id].model : CATALOG.businessPartner.model;
}

/** El tipo de su evento: el estado completo del registro tras cada cambio (PADR-SSM-008). */
export function entityEvent(id: Entity): string {
  return `mdm.${entityTopic(id)}.state`;
}

/** El tipo del aviso de que un registro ya no está en el dataset: solo lleva su identificador y su versión. */
export function entityRemoval(id: Entity): string {
  return `mdm.${entityTopic(id)}.removed`;
}
