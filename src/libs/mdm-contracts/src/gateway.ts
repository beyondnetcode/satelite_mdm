import type { IdentifierSchemeInput, CreateIdentifierSchemeRequest, IdentifierSchemeCreatedResponse } from './identifier-schemes.ts';
import type { ExternalSystem, ExternalSystemFilter, ExternalSystemInput, CreateExternalSystemRequest, ExternalSystemCreatedResponse } from './external-systems.ts';
import type { CatalogPage, ClassificationScheme, EstablishmentKind, IdentifierScheme, PartyRoleType, RelationshipKind } from './catalogs.ts';
import { absentAsNull, integer, object, uuid, type Parser } from './parse.ts';
import { catalogCode, parsePartyLocation, type Establishment, type Party, type PartyCursorPage, type PartyLocation, type PartyPage } from './party.ts';
import type { GeoGateway } from './geo-gateway.ts';
import type { ServiceGateway } from './service-gateway.ts';
import type { LogisticsGateway } from './logistics-gateway.ts';
import type { ExternalReferencePage, PartyRelationshipPage } from './relationships.ts';
import type { RoleTypeImpact, RoleTypeImpactQuery } from './role-types.ts';
import type { RelationshipKindImpact, RelationshipKindImpactQuery, RelationshipKindRoleRulesInput } from './relationship-kinds.ts';
import type {
  AddIdentifierRequest,
  ClassifyPartyRequest,
  CreateRoleTypeRequest,
  EndValidityRequest,
  OpenPartyEstablishmentRequest,
  PartyEstablishmentInput,
  ExternalReferenceQuery,
  IdentifierSchemeFilter,
  LinkExternalReferenceRequest,
  PartyCursorQuery,
  PartyQuery,
  ReasonRequest,
  RegisterPartyRequest,
  RelationshipQuery,
  RenamePartyRequest,
  RoleInput,
  RoleTypeFilter,
  RoleTypeInput,
  StartRelationshipRequest,
} from './requests.ts';
import type { PlaceEstablishmentPage, PlaceEstablishmentQuery, PlaceLinkReport, PlaceLinkRequest } from './place-link.ts';
import type { EstablishmentStatusFilter } from './vocabulary.ts';
import type { TaxCatalogGateway } from './tax-catalogs.ts';
import type { ContactGateway } from './contacts.ts';
import type { FillingSiteGateway } from './filling-sites.ts';
import type { SiteLocationGateway } from './site-locations.ts';
import type { BusinessUnitGateway } from './business-units.ts';
import type { TenantGateway } from './tenants.ts';

export interface ReadOptions {
  readonly signal?: AbortSignal;
}
import type { RegionalGateway } from './regional-gateway.ts';

/**
 * Versión que se envía en `If-Match` (API-MDM-002 §2.1): la del agregado que se escribe. Para la Party y sus
 * identificadores, roles y establecimientos es `Party.version`; para una relación, una referencia externa o un tipo
 * de rol, la suya.
 */
export type ExpectedVersion = number;

/** `201`: id del recurso creado y versión vigente del agregado que lo contiene (su nuevo `ETag`). */
export interface CreatedResponse {
  readonly id: string;
  readonly version: number;
}

/** `204` con el `ETag` nuevo del agregado. */
export interface WriteResult {
  readonly version: number;
}

/** `201` de C-05: el tipo de rol se identifica por su código (normalizado) y nace con versión 1. */
export interface RoleTypeCreatedResponse {
  readonly code: string;
  readonly version: number;
}

export const parseRoleTypeCreatedResponse: Parser<RoleTypeCreatedResponse> = object<RoleTypeCreatedResponse>({ code: catalogCode, version: integer(1) });
export const parseCreatedResponse: Parser<CreatedResponse> = object<CreatedResponse>({ id: uuid, version: integer(1) });

/** `201` de P-02 (0.32.0, D-1057): el de toda alta más la ubicación propia resuelta, `null` si no se envió. */
export interface PartyCreatedResponse extends CreatedResponse {
  readonly location: PartyLocation | null;
}

export const parsePartyCreatedResponse: Parser<PartyCreatedResponse> = object<PartyCreatedResponse>({
  id: uuid,
  version: integer(1),
  location: absentAsNull(parsePartyLocation),
});
export const parseWriteResult: Parser<WriteResult> = object<WriteResult>({ version: integer(1) });

/**
 * Puerto de datos de MDM: un método por operación del contrato de Party que usa la interfaz. Hoy lo implementa
 * `@mdm/mock`; mañana, un cliente HTTP de la API. Todo error del contrato se lanza como `MdmProblemError` con su
 * `status` y `code`; la falta de respuesta, como `MdmNetworkError`. Una ruta con un id inexistente es `404`
 * `common.not_found`. Incluye la geografía de la suite (`GeoGateway`, API-MDM-003) y el maestro de servicios
 * (`ServiceGateway`, API-MDM-004; su mantenimiento tributario, `TaxCatalogGateway`, desde la 0.10.0) y los catálogos de
 * operación logística (`LogisticsGateway`, API-MDM-005), los contactos de la organización con su catálogo
 * (`ContactGateway`, API-MDM-002 0.20.0), el Tenant con sus sedes (`TenantGateway`, ADR-0270) y los lugares y zonas
 * de llenado del establecimiento (`FillingSiteGateway`, PROP-MDM-005), las ubicaciones (`SiteLocationGateway`, API-MDM-007) y las unidades de negocio de las empresas del grupo
 * (`BusinessUnitGateway`, PROP-MDM-006): un solo puerto para MDM.
 */
export interface MdmGateway extends GeoGateway, ServiceGateway, TaxCatalogGateway, LogisticsGateway, ContactGateway, TenantGateway, FillingSiteGateway, SiteLocationGateway, BusinessUnitGateway, RegionalGateway {
  // Party (P-01 a P-07)
  /** P-01 por desplazamiento: en migración (ADR-0261 D6), con `Deprecation` y tope `page × pageSize ≤ 10 000`. */
  listParties(query: PartyQuery, options?: ReadOptions): Promise<PartyPage>;
  /** P-01 por cursor (ADR-0261, G-571): el maestro de Parties no tiene cota natural; sin total, «cargar más» con `nextCursor`. */
  listPartiesByCursor(query: PartyCursorQuery, options?: ReadOptions): Promise<PartyCursorPage>;
  getParty(partyId: string, options?: ReadOptions): Promise<Party>;
  registerParty(request: RegisterPartyRequest): Promise<PartyCreatedResponse>;
  renameParty(partyId: string, request: RenamePartyRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  suspendParty(partyId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateParty(partyId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** Archiva (terminal). */
  archiveParty(partyId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Identificadores (P-09, P-10). La lectura va en la ficha (P-03).
  addIdentifier(partyId: string, request: AddIdentifierRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  expireIdentifier(partyId: string, identifierId: string, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Roles (P-12 a P-15). La lectura va en la ficha (P-03).
  assignRole(partyId: string, request: RoleInput, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  suspendRole(partyId: string, roleId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateRole(partyId: string, roleId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  terminateRole(partyId: string, roleId: string, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Clasificación (P-30, P-31; 0.33.0, D-074). La lectura va en la ficha (P-03).
  classifyParty(partyId: string, request: ClassifyPartyRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  endClassification(partyId: string, classificationId: string, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** C-37: esquemas de clasificación con sus valores. `404` en un servidor anterior a 0.33.0. */
  listClassificationSchemes(options?: ReadOptions): Promise<CatalogPage<ClassificationScheme>>;

  // Establecimientos (P-16 a P-22)
  listEstablishments(partyId: string, status: EstablishmentStatusFilter | null, options?: ReadOptions): Promise<readonly Establishment[]>;
  openEstablishment(partyId: string, request: OpenPartyEstablishmentRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  changeEstablishment(partyId: string, establishmentId: string, request: PartyEstablishmentInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  deactivateEstablishment(partyId: string, establishmentId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  reactivateEstablishment(partyId: string, establishmentId: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** Cierra (terminal). */
  closeEstablishment(partyId: string, establishmentId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Sedes sin lugar (P-23, P-24; 0.9.0, O9): informe y enlace masivo y seguro; `limit` recorta las listas, no los conteos.
  reportEstablishmentsWithoutPlace(limit: number, options?: ReadOptions): Promise<PlaceLinkReport>;
  /** Sin `apply` es la simulación (no escribe); aplicar exige `expectedLinkable`, lo que la persona revisó. */
  linkEstablishmentPlaces(request: PlaceLinkRequest, limit: number): Promise<PlaceLinkReport>;
  /**
   * P-25 (0.12.0, `party.read`): sedes que usan el lugar o sus descendientes, por cursor y sin total. `404` si el lugar no
   * existe en Geografía.
   */
  listEstablishmentsByPlace(placeId: string, query: PlaceEstablishmentQuery, options?: ReadOptions): Promise<PlaceEstablishmentPage>;

  // Relaciones (R-01, R-02, R-04): agregado propio, con su versión.
  listRelationships(query: RelationshipQuery, options?: ReadOptions): Promise<PartyRelationshipPage>;
  startRelationship(request: StartRelationshipRequest): Promise<CreatedResponse>;
  endRelationship(relationshipId: string, request: EndValidityRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Referencias externas (X-01, X-02, X-04): agregado propio, con su versión.
  listExternalReferences(query: ExternalReferenceQuery, options?: ReadOptions): Promise<ExternalReferencePage>;
  linkExternalReference(request: LinkExternalReferenceRequest): Promise<CreatedResponse>;
  /** Desvincula (terminal). */
  unlinkExternalReference(externalReferenceId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Catálogos (C-01 a C-04): lectura.
  listIdentifierSchemes(filter: IdentifierSchemeFilter, options?: ReadOptions): Promise<CatalogPage<IdentifierScheme>>;
  listRoleTypes(filter: RoleTypeFilter, options?: ReadOptions): Promise<CatalogPage<PartyRoleType>>;
  listEstablishmentKinds(options?: ReadOptions): Promise<CatalogPage<EstablishmentKind>>;
  listRelationshipKinds(options?: ReadOptions): Promise<CatalogPage<RelationshipKind>>;

  // Fichas de catálogo (C-32, C-33, C-35; 0.28.0, `party.read`): un elemento por su código exacto, activo o no, con la forma de su
  // fila del listado y su versión como `ETag`; `404` si no existe.
  getRoleType(code: string, options?: ReadOptions): Promise<PartyRoleType>;
  getIdentifierScheme(code: string, options?: ReadOptions): Promise<IdentifierScheme>;
  getExternalSystem(code: string, options?: ReadOptions): Promise<ExternalSystem>;

  // Tipos de rol (C-05 a C-08, D-046): versión propia por tipo; la ruta lleva su código.
  createRoleType(request: CreateRoleTypeRequest): Promise<RoleTypeCreatedResponse>;
  changeRoleType(code: string, request: RoleTypeInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /**
   * C-18 (0.13.0, `party.catalog_admin`): organizaciones que dejarían de cumplir las reglas propuestas del tipo, antes de
   * guardar C-06. Solo lectura; `404` si el tipo no existe.
   */
  getRoleTypeImpact(code: string, query: RoleTypeImpactQuery, options?: ReadOptions): Promise<RoleTypeImpact>;
  /** Desactiva: no se asigna a roles nuevos; los existentes se conservan. */
  deactivateRoleType(code: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateRoleType(code: string, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Regla de roles de los tipos de relación (C-24, C-25; 0.21.0, D-971): versión propia por tipo; la lectura es C-04.
  /** Sustituye los roles admitidos de cada extremo (conjuntos completos); `If-Match` con la versión del tipo de relación. */
  changeRelationshipKindRoleRules(code: string, request: RelationshipKindRoleRulesInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** Extremos de relaciones vigentes que dependen de un rol que la regla propuesta quita. Solo lectura; `404` si el tipo no existe. */
  getRelationshipKindImpact(code: string, query: RelationshipKindImpactQuery, options?: ReadOptions): Promise<RelationshipKindImpact>;

  // Sistemas externos (C-09 a C-13, 0.6.0, G-564): sistema → instancias → tipos de objeto; versión propia por sistema.
  listExternalSystems(filter: ExternalSystemFilter, options?: ReadOptions): Promise<CatalogPage<ExternalSystem>>;
  createExternalSystem(request: CreateExternalSystemRequest): Promise<ExternalSystemCreatedResponse>;
  /** Reemplaza nombre, descripción, instancias y tipos; nada se quita (`external_system.entry_removed`). */
  changeExternalSystem(code: string, request: ExternalSystemInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** Desactiva (reversible): no admite referencias nuevas; las existentes se conservan. Sin cuerpo. */
  deactivateExternalSystem(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateExternalSystem(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;

  // Esquemas de identificador (C-14 a C-17, 0.7.0): versión propia por esquema; la lectura es C-01.
  createIdentifierScheme(request: CreateIdentifierSchemeRequest): Promise<IdentifierSchemeCreatedResponse>;
  /** Cambia los datos; el código y el país son inmutables. En uso solo se editan los textos y se amplían los tipos de Party. */
  changeIdentifierScheme(code: string, request: IdentifierSchemeInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** Desactiva (reversible): no admite identificadores nuevos; los existentes se conservan. Sin cuerpo. */
  deactivateIdentifierScheme(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  activateIdentifierScheme(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
}
