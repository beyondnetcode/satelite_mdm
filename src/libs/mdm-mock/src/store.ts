import { COUNTRY_SETTINGS, CURRENCIES } from './regional-seed.ts';
import type { GeoPoint, LocationScheme, SiteLocationStatus, RoleNature, EstablishmentPurpose, BusinessUnitSystemStatus, CountrySettings, Currency, ContactStatus, PartyBusinessUnitStatus, FillingSiteKind, FillingSiteStatus, FillingZoneStatus, ExternalSystemEntry, ExternalSystemObjectType, SystemOrigin, CodeScheme, TenantIdentifier, TenantStatus, DetractionCode, ServiceCatalogEntry, TaxAffectationType, UnitOfMeasure, MdmObjectType, PartyStatus, PartyType, RelationshipStatus, RoleStatus, Source, SyncStatus } from '@mdm/contracts';
import type { AddressRecord } from './address-places.ts';
import { isoInstant } from './clock.ts';
import { BUSINESS_UNITS, CONTACT_TYPES, EXTERNAL_SYSTEMS, FILLING_SITE_KINDS, IDENTIFIER_SCHEMES, RELATIONSHIP_KINDS, ROLE_TYPES } from './catalogs.ts';
import { seedBusinessUnitAssignments } from './business-unit-seed.ts';
import { seedPortInstitutions, type PortInstitutionRecord } from './port-institution-seed.ts';
import { seedVesselsAndProducts, type ProductRecord, type VesselRecord } from './vessel-product-seed.ts';
import { seedServiceAssignments } from './service-assignment-seed.ts';
import { seedContacts } from './contact-seed.ts';
import { seedSiteLocations } from './site-location-seed.ts';
import { seedFillingSites } from './filling-site-seed.ts';
import { createGeoSeed } from './geo-seed.ts';
import type { GeoCountryRecord, GeoCorrespondenceRecord, GeoPlaceRecord, GeoSeedData } from './geo-store.ts';
import { seedImports, type ImportBatchRecord } from './geo-imports.ts';
import { seedGeoChanges, type PostalZoneRecord, type SuccessionRecord } from './geo-changes.ts';
import { createSeed } from './seed.ts';
import { ADDITIONAL_DATA_PROFILES, DETRACTION_CODES, SERVICE_CATEGORIES, TAX_AFFECTATION_TYPES, UNITS_OF_MEASURE } from './service-catalogs.ts';
import { createServiceSeed } from './service-seed.ts';
import {
  CONTAINER_SIZES,
  CONTAINER_TECHNOLOGIES,
  PRODUCT_TYPES,
  SHIPMENT_TYPES,
  CONTAINER_TYPES,
  OPERATION_REGIMES,
  OPERATION_TYPES,
  type ContainerSizeRecord,
  type ContainerTechnologyRecord,
  type ProductTypeRecord,
  type ShipmentTypeRecord,
  type ContainerTypeRecord,
  type OperationRegimeRecord,
  type OperationTypeRecord,
} from './logistics-catalogs.ts';
import type { ServiceRecord, ServiceReferenceRecord, ServiceSeedData } from './service-store.ts';
import { seedDangerousGoodsClasses, seedDangerousGoodsDivisions, type DangerousGoodsClassRecord, type DangerousGoodsDivisionRecord } from './dangerous-goods-catalogs.ts';
import { captureState } from './undo-log.ts';

/*
 * Registros internos del mock: lo que guardaría el servidor, sin los campos calculados (`isCurrent`) que la
 * lectura deriva con la fecha de hoy. Son mutables a propósito: el mock es un servidor en miniatura. Nunca salen
 * del mock: las lecturas devuelven copias nuevas (`views.ts`).
 */

export interface AuditRecord {
  createdAt: string;
  createdBy: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface IdentifierRecord {
  readonly identifierId: string;
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
  readonly isPrimary: boolean;
  readonly validFrom: string;
  validTo: string | null;
}

export interface RoleRecord {
  readonly roleId: string;
  readonly roleTypeCode: string;
  status: RoleStatus;
  readonly validFrom: string;
  validTo: string | null;
  /** Empresa del grupo para la que vale (D-074); ausente o `null`, todo el tenant. */
  readonly companyPartyId?: string | null;
}

/** Clasificación de la Party (D-074). `value` cambia solo al corregirla el mismo día en que empieza. */
export interface ClassificationRecord {
  readonly classificationId: string;
  readonly schemeCode: string;
  value: string;
  readonly validFrom: string;
  validTo: string | null;
}

export interface EstablishmentRecord {
  readonly id: string;
  readonly code: string;
  kindCode: string;
  name: string;
  taxEstablishmentCode: string | null;
  isPrincipal: boolean;
  isActive: boolean;
  isClosed: boolean;
  closedAt: string | null;
  closedBy: string | null;
  /** Con `locationId`, copia de la de la ubicación: corregirla allí la actualiza aquí en la misma escritura. */
  address: AddressRecord;
  /** Ubicación registrada que usa (ADR-MDM-003); ausente, dirección propia. */
  locationId?: string;
  /** Para qué sirve la dirección (D-074); ausente, sin propósito. */
  purposes?: readonly EstablishmentPurpose[];
}

export interface PartyRecord extends AuditRecord {
  readonly id: string;
  readonly type: PartyType;
  readonly code: string;
  legalName: string;
  tradeName: string | null;
  status: PartyStatus;
  version: number;
  readonly identifiers: IdentifierRecord[];
  readonly roles: RoleRecord[];
  readonly establishments: EstablishmentRecord[];
  /** Clasificaciones (D-074); ausente, ninguna. */
  classifications?: ClassificationRecord[];
  /** Ubicación propia (D-1057): país y lugar, sin líneas. Ausente o `null`, la organización no la tiene. */
  location?: LocationRecord | null;
}

/** Ubicación tal como se guarda: la ruta y el nombre del país se derivan al leer, de la geografía vigente. */
export interface LocationRecord {
  readonly countryCode: string;
  readonly placeId: string | null;
}

export interface RelationshipRecord extends AuditRecord {
  readonly id: string;
  readonly fromPartyId: string;
  readonly toPartyId: string;
  readonly kindCode: string;
  readonly validFrom: string;
  validTo: string | null;
  status: RelationshipStatus;
  version: number;
}

export interface ExternalReferenceRecord extends AuditRecord {
  readonly id: string;
  readonly systemCode: string;
  readonly systemInstance: string | null;
  readonly externalObjectType: string;
  readonly externalKey: string;
  readonly mdmObjectType: MdmObjectType;
  readonly mdmObjectId: string;
  readonly partyId: string;
  syncStatus: SyncStatus;
  lastSyncedVersion: number | null;
  version: number;
}

/** Tipo de rol del catálogo (D-046): agregado propio, con su versión. El `code` es la clave y no cambia. */
/** Tipo de relación (C-04) con su regla de roles, que C-24 cambia (0.21.0). */
export interface RelationshipKindRecord {
  readonly code: string;
  readonly name: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly isActive: boolean;
  fromRoleTypeCodes: readonly string[];
  toRoleTypeCodes: readonly string[];
  readonly fromRoleRequired: boolean;
  readonly toRoleRequired: boolean;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface RoleTypeRecord extends AuditRecord {
  readonly code: string;
  name: string;
  description: string | null;
  unEdifact3035Code: string | null;
  allowedPartyTypes: readonly PartyType[];
  requiresFiscalIdentifier: boolean;
  /** PROP-MDM-006 DA-06: fijado por migración; ninguna escritura del catálogo lo cambia. */
  readonly allowsBusinessUnits: boolean;
  /** Papel estable o función en una operación (D-074). */
  nature: RoleNature;
  isActive: boolean;
  version: number;
}

/** Sistema externo del catálogo (C-09 a C-13, G-564): agregado propio, con una versión que cubre instancias y tipos. */
export interface ExternalSystemRecord extends AuditRecord {
  /** 0.25.0 (`organizacion_arch#ADR-0296` D4): acuñado por MDM al dar de alta; único e inmutable. */
  readonly id: string;
  readonly code: string;
  name: string;
  description: string | null;
  /** Procedencia (DA-18): `INTERNAL` no cambia; entre `GROUP` y `CUSTOMER` se corrige por C-11. */
  origin: SystemOrigin;
  /** PROP-MDM-001 O-3: ¿destino de una referencia externa? */
  acceptsReferences: boolean;
  instances: readonly ExternalSystemEntry[];
  objectTypes: readonly ExternalSystemObjectType[];
  isActive: boolean;
  version: number;
}

/** Esquema de identificador del catálogo (C-14 a C-17): agregado propio, con su versión. El `code` y el país no cambian. */
export interface IdentifierSchemeRecord extends AuditRecord {
  readonly code: string;
  readonly countryCode: string;
  name: string;
  issuingAuthority: string | null;
  pattern: string | null;
  minLength: number;
  maxLength: number;
  isFiscal: boolean;
  iso6523Icd: string | null;
  allowedPartyTypes: readonly PartyType[];
  formatHint: string | null;
  example: string | null;
  isActive: boolean;
  version: number;
}

/** Tipo de contacto del catálogo (C-19 a C-23, 0.20.0): agregado propio, con su versión. El `code` no cambia. */
export interface ContactTypeRecord extends AuditRecord {
  readonly code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  version: number;
}

/**
 * Contacto de una organización (P-26 a P-29, 0.20.0, ADR-0294): entidad hija de la Party. Se guarda aparte del registro
 * de la Party para no cargar la semilla, pero cada escritura sube la versión de la Party (`writeParty`). Dato personal.
 */
export interface PartyContactRecord extends AuditRecord {
  readonly id: string;
  readonly partyId: string;
  contactTypeCode: string;
  fullName: string;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  establishmentId: string | null;
  isPrimary: boolean;
  status: ContactStatus;
  validFrom: string;
  validTo: string | null;
  deactivatedAt: string | null;
  deactivatedBy: string | null;
  deactivationReason: string | null;
}

/** Zona de llenado (F-08 a F-11): sector físico dentro del lugar. Sin cierre terminal: `Active` ⇄ `Inactive`. */
export interface FillingZoneRecord extends AuditRecord {
  readonly id: string;
  readonly code: string;
  name: string;
  status: FillingZoneStatus;
  maxSimultaneousContainers: number | null;
  observations: string | null;
}

/**
 * Lugar de llenado de un establecimiento (F-01 a F-11, PROP-MDM-005, D-961): entidad hija de la Party, con sus zonas.
 * Se guarda aparte del registro de la Party, como los contactos, pero cada escritura sube la versión de la Party
 * (`writeParty`). Sin dirección propia: hereda la del establecimiento (DA-03).
 */
export interface FillingSiteRecord extends AuditRecord {
  readonly id: string;
  readonly partyId: string;
  readonly establishmentId: string;
  readonly code: string;
  name: string;
  kindCode: string;
  status: FillingSiteStatus;
  validFrom: string;
  validTo: string | null;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number | null;
  accessReference: string | null;
  maxSimultaneousContainers: number | null;
  acceptsReefer: boolean;
  acceptsDangerousGoods: boolean;
  /** IMO admitidos (API-MDM-002 0.26.0 §5.10), por código, ordenados y sin repetir; vacía = sin precisar. */
  acceptedDangerousGoodsCodes: readonly string[];
  /** Ubicación registrada (ADR-MDM-003); ausente, ninguna. */
  locationId?: string | null;
  scheduleNotes: string | null;
  observations: string | null;
  closedAt: string | null;
  closedBy: string | null;
  readonly zones: FillingZoneRecord[];
}

export interface LocationIdentifierRecord {
  readonly identifierId: string;
  readonly scheme: LocationScheme;
  readonly value: string;
  readonly externalSystemId: string | null;
  readonly validFrom: string;
  validTo: string | null;
}

/** Ubicación del tenant (API-MDM-007). `address` lleva su país y su lugar, que son los de la ubicación. */
export interface SiteLocationRecord extends AuditRecord {
  readonly id: string;
  readonly code: string;
  name: string;
  locationTypeCode: string;
  readonly countryCode: string;
  status: SiteLocationStatus;
  version: number;
  geoPlaceId: string | null;
  address: AddressRecord | null;
  point: GeoPoint | null;
  parentLocationId: string | null;
  validFrom: string;
  validTo: string | null;
  readonly identifiers: LocationIdentifierRecord[];
}

/** Unidad de negocio del catálogo (C-27 a C-31, PROP-MDM-006): agregado propio con su versión; el código no cambia. */
export interface BusinessUnitRecord extends AuditRecord {
  readonly code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  version: number;
}

/** Sistema que usa una unidad en una empresa (`PartyBusinessUnitSystem`): quitar no borra; `[addedOn, removedOn)`. */
export interface PartyBusinessUnitSystemRecord {
  readonly id: string;
  readonly systemCode: string;
  readonly systemInstanceCode: string | null;
  status: BusinessUnitSystemStatus;
  readonly addedOn: string;
  removedOn: string | null;
}

/**
 * Asignación de una unidad de negocio a una empresa del grupo (BU-01 a BU-05, PROP-MDM-006, `organizacion_arch#ADR-0295` D3):
 * entidad hija de la Party, guardada aparte como los contactos; cada escritura sube la versión de la Party (`writeParty`).
 * Guarda lo que guardaría `mdm_party.PartyBusinessUnits`: los estados derivados se calculan al leer.
 */
export interface PartyBusinessUnitRecord extends AuditRecord {
  readonly id: string;
  readonly partyId: string;
  readonly partyRoleId: string;
  readonly businessUnitCode: string;
  status: PartyBusinessUnitStatus;
  readonly validFrom: string;
  validTo: string | null;
  observations: string | null;
  endedAt: string | null;
  endedBy: string | null;
  readonly systems: PartyBusinessUnitSystemRecord[];
}

/**
 * Tenant (ADR-0270 1.1.0): agregado propio con su versión, que también es el `ETag` de sus sedes. `name` e `identifier`
 * son los PROPIOS (los del Tenant manual); con organización vinculada, la lectura publica los de la Party. `branches`
 * son las sedes PROPIAS, incluidas las cerradas (su código sigue ocupado).
 */
export interface TenantRecord extends AuditRecord {
  readonly id: string;
  readonly code: string;
  name: string | null;
  identifier: TenantIdentifier | null;
  partyId: string | null;
  parentTenantId: string | null;
  status: TenantStatus;
  /** DP-TEN-02 (b): propuesta de sedes de la organización pendiente; `null` sin propuesta. */
  branchProposalAt: string | null;
  branchProposalBy: string | null;
  version: number;
  readonly branches: EstablishmentRecord[];
}

export interface SeedData {
  readonly parties: readonly PartyRecord[];
  /** Tenants de ejemplo (ADR-0270); por omisión, ninguno. */
  readonly tenants?: readonly TenantRecord[];
  readonly relationships: readonly RelationshipRecord[];
  readonly externalReferences: readonly ExternalReferenceRecord[];
  readonly geography?: GeoSeedData;
  /** Maestro de servicios (API-MDM-004); por omisión, el de `service-seed.ts`. */
  readonly services?: ServiceSeedData;
}

/** Lo que cambia la escritura simulada de otra persona; sin cambios, solo sube la versión. */
export interface ConcurrentChange {
  readonly legalName?: string;
  readonly tradeName?: string | null;
}

/** UUID determinista (versión 4, variante 8) a partir de un número: los datos de ejemplo no cambian entre cargas. */
export function mockUuid(prefix: string, sequence: number): string {
  return `${prefix.padStart(8, '0').slice(0, 8)}-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}

/** Cuándo se cargó la configuración regional inicial. */
const REGIONAL_LOADED_AT = '2024-03-01T14:00:00.000+00:00';

/**
 * Almacén en memoria del mock. Cada prueba crea el suyo; la aplicación comparte uno durante la sesión del
 * navegador. `seed: 'empty'` parte sin organizaciones (estado vacío inicial de P-MDM-01).
 */
export class MdmMockStore {
  readonly parties = new Map<string, PartyRecord>();
  readonly relationships = new Map<string, RelationshipRecord>();
  readonly externalReferences = new Map<string, ExternalReferenceRecord>();
  /** Catálogo de tipos de rol, por código. Existe también con `seed: 'empty'`: el vacío es de organizaciones. */
  readonly roleTypes = new Map<string, RoleTypeRecord>();
  /** Tipos de relación con su regla de roles (C-04, C-24), por código. Existe también con `seed: 'empty'`. */
  readonly relationshipKinds = new Map<string, RelationshipKindRecord>();
  /** Catálogo de sistemas externos, por código. Existe también con `seed: 'empty'`. */
  readonly externalSystems = new Map<string, ExternalSystemRecord>();
  /** Catálogo de esquemas de identificador, por código. Existe también con `seed: 'empty'`. */
  readonly identifierSchemes = new Map<string, IdentifierSchemeRecord>();
  /** Catálogo de tipos de contacto (C-19 a C-23), por código. Existe también con `seed: 'empty'`. */
  readonly contactTypes = new Map<string, ContactTypeRecord>();
  /** Contactos de las organizaciones (P-26 a P-29), por id. Datos ficticios. */
  readonly contacts = new Map<string, PartyContactRecord>();
  /** Catálogo de tipos de lugar de llenado (solo lectura, DA-08), por código. Existe también con `seed: 'empty'`. */
  readonly fillingSiteKinds = new Map<string, FillingSiteKind>();
  /** Lugares de llenado de los establecimientos (F-01 a F-11), por id, con sus zonas. Datos ficticios. */
  readonly fillingSites = new Map<string, FillingSiteRecord>();
  /** Catálogo de unidades de negocio (C-27 a C-31), por código. Existe también con `seed: 'empty'`. */
  readonly businessUnits = new Map<string, BusinessUnitRecord>();
  /** Asignaciones de unidades a empresas del grupo (BU-01 a BU-05), por id, con sus sistemas. Datos ficticios. */
  readonly businessUnitAssignments = new Map<string, PartyBusinessUnitRecord>();
  readonly geoPlaces = new Map<string, GeoPlaceRecord>();
  readonly geoCountries = new Map<string, GeoCountryRecord>();
  /** Configuración regional por país (API-MDM-006), por código ISO. No es de la geografía (D-070). */
  readonly countrySettings = new Map<string, CountrySettings>();
  readonly currencies = new Map<string, Currency>();
  readonly geoCorrespondences = new Map<string, GeoCorrespondenceRecord>();
  /** Lotes de importación (API-MDM-003 §3.8), por id. Existen también con `seed: 'empty'`: son de la geografía. */
  readonly geoImports = new Map<string, ImportBatchRecord>();
  /** Sucesiones y zonas postales (0.20.0), por id. Son de la plataforma; las decisiones sobre direcciones, del tenant del almacén. */
  readonly geoSuccessions = new Map<string, SuccessionRecord>();
  readonly geoPostalZones = new Map<string, PostalZoneRecord>();
  readonly codeSchemes = new Map<string, CodeScheme>();
  readonly sources = new Map<string, Source>();
  readonly services = new Map<string, ServiceRecord>();
  readonly serviceReferences = new Map<string, ServiceReferenceRecord>();
  /** Catálogos del maestro de servicios (SC-01 a SC-05), por código: las pruebas pueden desactivar una fila. */
  readonly serviceCategories = new Map<string, ServiceCatalogEntry>();
  readonly unitsOfMeasure = new Map<string, UnitOfMeasure>();
  readonly taxAffectationTypes = new Map<string, TaxAffectationType>();
  readonly detractionCodes = new Map<string, DetractionCode>();
  readonly additionalDataProfiles = new Map<string, ServiceCatalogEntry>();
  /** Catálogos de operación logística (API-MDM-005 §3.1 y §3.2), por código. Existen también con `seed: 'empty'`. */
  readonly operationTypes = new Map<string, OperationTypeRecord>();
  readonly operationRegimes = new Map<string, OperationRegimeRecord>();
  /** Catálogos de contenedor (§3.3 a §3.5), por código. */
  readonly containerTypes = new Map<string, ContainerTypeRecord>();
  readonly containerSizes = new Map<string, ContainerSizeRecord>();
  readonly containerTechnologies = new Map<string, ContainerTechnologyRecord>();
  /** Tipo de producto y tipo de embarque (§3.10 y §3.11, propuesta), por código. */
  readonly productTypes = new Map<string, ProductTypeRecord>();
  readonly shipmentTypes = new Map<string, ShipmentTypeRecord>();
  /** Clases IMO (§3.7 y §3.8), por código: las 9 categorías y los 20 IMO oficiales con su historia de demostración. */
  readonly dangerousGoodsClasses = new Map<string, DangerousGoodsClassRecord>();
  readonly dangerousGoodsDivisions = new Map<string, DangerousGoodsDivisionRecord>();
  /** `catalogVersion` de IC-07 y de la importación (§3.9): sube con cualquier escritura de una categoría o de un IMO. */
  dangerousGoodsCatalogVersion = 1;
  /** Asociaciones puerto ↔ institución portuaria (PI-01 a PI-07, PROP-MDM-008), por código. Solo con datos de ejemplo. */
  readonly portInstitutions = new Map<string, PortInstitutionRecord>();
  /** Naves y productos (VS-01 a VS-07 y PD-01 a PD-06, PROP-MDM-009), por id. Solo con datos de ejemplo. */
  readonly vessels = new Map<string, VesselRecord>();
  /** Ubicaciones del tenant (LO-01 a LO-11), por id. Solo con datos de ejemplo. */
  readonly siteLocations = new Map<string, SiteLocationRecord>();
  readonly products = new Map<string, ProductRecord>();
  /** Tenants (ADR-0270), por id. Solo con datos de ejemplo: con `seed: 'empty'` no hay organizaciones a las que vincularlos. */
  readonly tenants = new Map<string, TenantRecord>();
  /**
   * Tenant dueño del almacén (`MdmMockTenantStores`), o `null` en un almacén suelto de pruebas. Un gateway con alcance de otro
   * tenant no puede leerlo ni escribirlo (`MockMdmGateway`): nunca se ve nada de otro tenant.
   */
  readonly tenantCode: string | null;
  private sequence = 0;
  /** Cola de escrituras: una transacción no empieza hasta que la anterior confirma o deshace (`transaction`). */
  #queue: Promise<unknown> = Promise.resolve();

  constructor(seed: SeedData | 'empty' = createSeed(), owner: { readonly tenantCode: string | null } = { tenantCode: null }) {
    this.tenantCode = owner.tenantCode;
    this.loadPartyCatalogs();
    const geography = seed === 'empty' ? createGeoSeed() : seed.geography ?? createGeoSeed();
    this.loadGeography(geography);
    this.loadRegional();
    seedImports(this);
    seedGeoChanges(this);
    this.loadServiceCatalogs();
    this.loadLogisticsCatalogs();
    if (seed === 'empty') return;
    this.loadParties(seed);
    seedContacts(this);
    seedFillingSites(this);
    seedSiteLocations(this);
    seedBusinessUnitAssignments(this);
    seedPortInstitutions(this);
    seedVesselsAndProducts(this);
    this.loadServices(seed.services ?? createServiceSeed());
    seedServiceAssignments(this);
  }

  /** Catálogos de la Party (C-01 a C-04, C-09, C-19): su carga inicial, también con `seed: 'empty'`. */
  private loadPartyCatalogs(): void {
    for (const scheme of IDENTIFIER_SCHEMES) this.identifierSchemes.set(scheme.code, { ...scheme, allowedPartyTypes: [...scheme.allowedPartyTypes] });
    for (const type of ROLE_TYPES) this.roleTypes.set(type.code, { ...type });
    for (const type of CONTACT_TYPES) this.contactTypes.set(type.code, { ...type });
    for (const kind of FILLING_SITE_KINDS) this.fillingSiteKinds.set(kind.code, { ...kind });
    for (const unit of BUSINESS_UNITS) this.businessUnits.set(unit.code, { ...unit });
    for (const kind of RELATIONSHIP_KINDS) this.relationshipKinds.set(kind.code, { ...kind, fromRoleTypeCodes: [...kind.fromRoleTypeCodes], toRoleTypeCodes: [...kind.toRoleTypeCodes] });
    for (const system of EXTERNAL_SYSTEMS) this.externalSystems.set(system.code, { ...system, instances: system.instances.map((item) => ({ ...item })), objectTypes: system.objectTypes.map((item) => ({ ...item, appliesTo: [...item.appliesTo] })) });
  }

  private loadServiceCatalogs(): void {
    for (const item of SERVICE_CATEGORIES) this.serviceCategories.set(item.code, { ...item });
    for (const item of UNITS_OF_MEASURE) this.unitsOfMeasure.set(item.code, { ...item });
    for (const item of TAX_AFFECTATION_TYPES) this.taxAffectationTypes.set(item.code, { ...item });
    for (const item of DETRACTION_CODES) this.detractionCodes.set(item.code, { ...item });
    for (const item of ADDITIONAL_DATA_PROFILES) this.additionalDataProfiles.set(item.code, { ...item });
  }

  /** Catálogos de operación logística (API-MDM-005): su carga inicial, también con `seed: 'empty'`. */
  private loadLogisticsCatalogs(): void {
    for (const item of OPERATION_REGIMES) this.operationRegimes.set(item.code, { ...item });
    for (const item of OPERATION_TYPES) this.operationTypes.set(item.code, { ...item });
    for (const item of CONTAINER_TYPES) this.containerTypes.set(item.code, { ...item });
    for (const item of CONTAINER_SIZES) this.containerSizes.set(item.code, { ...item });
    for (const item of CONTAINER_TECHNOLOGIES) this.containerTechnologies.set(item.code, { ...item });
    for (const item of PRODUCT_TYPES) this.productTypes.set(item.code, { ...item });
    for (const item of SHIPMENT_TYPES) this.shipmentTypes.set(item.code, { ...item });
    for (const item of seedDangerousGoodsClasses()) this.dangerousGoodsClasses.set(item.code, item);
    for (const item of seedDangerousGoodsDivisions()) this.dangerousGoodsDivisions.set(item.code, item);
  }

  private loadServices(seed: ServiceSeedData): void {
    for (const service of seed.services) this.services.set(service.id, service);
    for (const reference of seed.references) this.serviceReferences.set(reference.id, reference);
  }

  private loadRegional(): void {
    for (const item of CURRENCIES) this.currencies.set(item.code, { ...item });
    for (const [countryCode, input] of Object.entries(COUNTRY_SETTINGS)) {
      this.countrySettings.set(countryCode, { ...input, countryCode, version: 1, createdAt: REGIONAL_LOADED_AT, createdBy: 'carga-inicial', updatedAt: null, updatedBy: null });
    }
  }

  private loadGeography(geography: GeoSeedData): void {
    for (const place of geography.places) this.geoPlaces.set(place.id, place);
    for (const country of geography.countries) this.geoCountries.set(country.alpha2, country);
    for (const correspondence of geography.correspondences) this.geoCorrespondences.set(correspondence.id, correspondence);
    for (const scheme of geography.schemes) this.codeSchemes.set(scheme.code, { ...scheme });
    for (const source of geography.sources) this.sources.set(source.code, { ...source });
  }

  private loadParties(seed: SeedData): void {
    for (const party of seed.parties) this.parties.set(party.id, party);
    for (const relationship of seed.relationships) this.relationships.set(relationship.id, relationship);
    for (const reference of seed.externalReferences) this.externalReferences.set(reference.id, reference);
    // Un Tenant vinculado a una organización que este juego de datos no trae no se carga (la FK del servidor lo impediría).
    for (const tenant of seed.tenants ?? []) {
      if (tenant.partyId === null || this.parties.has(tenant.partyId)) this.tenants.set(tenant.id, tenant);
    }
  }

  /**
   * Simula que OTRA persona escribe en la organización (US-MDM-013): cambia los nombres indicados y sube la
   * versión del agregado, como cualquier escritura. Quien tenga cargada la versión anterior recibirá `412`.
   * Devuelve la versión nueva, o `null` si la Party no existe.
   */
  simulateConcurrentEdit(partyId: string, change: ConcurrentChange = {}, actor = 'otra.persona'): number | null {
    const party = this.parties.get(partyId);
    if (party === undefined) return null;
    if (change.legalName !== undefined) party.legalName = change.legalName;
    if (change.tradeName !== undefined) party.tradeName = change.tradeName;
    party.version += 1;
    party.updatedAt = isoInstant(Date.now());
    party.updatedBy = actor;
    return party.version;
  }

  /**
   * Simula que OTRA persona escribe en el servicio: sube su versión, como cualquier escritura. Quien tenga cargada
   * la versión anterior recibirá `412`. Devuelve la versión nueva, o `null` si el servicio no existe.
   */
  simulateConcurrentServiceEdit(serviceId: string, actor = 'otra.persona'): number | null {
    const service = this.services.get(serviceId);
    if (service === undefined) return null;
    service.version += 1;
    service.updatedAt = isoInstant(Date.now());
    service.updatedBy = actor;
    return service.version;
  }

  /**
   * Ejecuta una escritura todo o nada, como la transacción del API: si la operación lanza (o su promesa se
   * rechaza), el almacén vuelve exactamente al estado previo, incluidos la secuencia de ids y los contadores.
   * Las transacciones se encolan: una escritura asíncrona (importación de un libro) no se intercala con otra,
   * así que deshacer nunca pisa lo que otra confirmó.
   */
  transaction<T>(operation: () => T): Promise<Awaited<T>> {
    const turn = this.#queue.then(async (): Promise<Awaited<T>> => {
      const rollback = this.#snapshot();
      try {
        const result: Awaited<T> = await operation();
        return result;
      } catch (error: unknown) {
        rollback();
        throw error;
      }
    });
    this.#queue = turn.catch(() => undefined);
    return turn;
  }

  /**
   * Estado previo a una escritura: las colecciones (y todo lo que cuelga de ellas) por registro de deshacer, que
   * restaura en el sitio sin cambiar la identidad de ningún registro, y los contadores (`sequence`, versiones de
   * catálogo) por valor. Se toma por reflexión para que una colección o un contador nuevos queden cubiertos.
   */
  #snapshot(): () => void {
    const entries = Object.entries(this);
    const counters = entries.filter(([, value]) => typeof value === 'number');
    const restoreCollections = captureState(entries.flatMap(([, value]) => (value instanceof Map ? [value] : [])));
    return () => {
      restoreCollections();
      for (const [key, value] of counters) Reflect.set(this, key, value);
    };
  }

  /** Id nuevo asignado por el «servidor». */
  newId(): string {
    this.sequence += 1;
    return mockUuid('a0000000', this.sequence);
  }
}
