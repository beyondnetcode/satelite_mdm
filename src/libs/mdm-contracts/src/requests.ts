import type { AddressInput, EstablishmentPurpose } from './party.ts';
import type { MdmObjectType, PartySortField, PartyStatus, PartyType, RoleNature, SortOrder, SyncStatus } from './vocabulary.ts';

/**
 * Consultas y cuerpos de escritura (API-MDM-002 §4 y §5.3). Lo opcional del contrato se expresa con `null`
 * explícito: el cliente HTTP omite el campo o el parámetro cuando es `null`, y las claves de caché son estables.
 */

/** Búsqueda exacta por identificador: los tres datos juntos o ninguno (P-01). */
export interface IdentifierFilter {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
}

/** P-01. */
export interface PartyQuery {
  readonly search: string | null;
  readonly roleTypeCode: string | null;
  /**
   * Varios roles: devuelve las Parties que tienen ALGUNO vigente (P-01, `roleTypeCode` repetible, máx. 10). Se suma a
   * `roleTypeCode`. Vacío = sin filtro por estos roles. Lo usa el selector de la relación (G-790).
   */
  readonly roleTypeCodes: readonly string[];
  /** Fecha civil en la que se evalúa la vigencia de los roles (P-01 `asOf`); `null` = hoy. */
  readonly asOf: string | null;
  /** Con `roles`, cada resumen trae todos sus roles con su vigencia (P-01 `include=roles`, 0.3.0). Ausente = sin ellos. */
  readonly include?: ReadonlyArray<'roles'>;
  /** Ausente: todos menos `Archived` y `Merged`. El contrato admite un solo valor. */
  readonly status: PartyStatus | null;
  readonly type: PartyType | null;
  readonly identifier: IdentifierFilter | null;
  /**
   * País de la organización (P-01 `countryCode` solo, 0.13.0, G-764): el de su identificador primario vigente. Distinto de
   * `identifier`, que es la búsqueda exacta con los tres datos. Ausente o `null` = sin filtro.
   */
  readonly countryCode?: string | null;
  /**
   * Unidades de negocio (P-01 `businessUnitCode`, repetible hasta 10; PROP-MDM-006 §5.1): organizaciones con una asignación
   * EFECTIVA en `asOf` de alguna de ellas. Cuenta como filtro mínimo (ADR-0283). Ausente o vacía = sin filtro.
   */
  readonly businessUnitCodes?: readonly string[];
  readonly sortBy: PartySortField;
  readonly sortOrder: SortOrder;
  readonly page: number;
  readonly pageSize: number;
}

/**
 * P-01 por cursor (API-MDM-002 §4, ADR-0261, G-571): los mismos filtros y el mismo orden que `PartyQuery`, sin `page` ni
 * `pageSize`. `limit` de 1 a 200 y el `cursor` opaco que devolvió la página anterior (`null` en la primera). Un cursor no se
 * reutiliza con otros filtros ni con otro orden.
 */
export interface PartyCursorQuery extends Omit<PartyQuery, 'page' | 'pageSize'> {
  readonly limit: number;
  readonly cursor: string | null;
}

export interface IdentifierInput {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
  /** Por defecto, hoy. */
  readonly validFrom: string | null;
}

export interface RoleInput {
  readonly roleTypeCode: string;
  /** Por defecto, hoy. */
  readonly validFrom: string | null;
  /** Inclusivo; `null` es indefinido. */
  readonly validTo: string | null;
  /**
   * 0.33.0 (D-074): empresa del grupo para la que vale; omitida o `null`, para todo el tenant. `422` `party.role.company_invalid` si
   * no es otra Party con `INTERNAL_COMPANY` vigente, y `party.role.company_not_allowed` en el propio rol `INTERNAL_COMPANY`.
   */
  readonly companyPartyId?: string | null;
}

/** P-30 (0.33.0, D-074): clasifica la Party en un esquema de C-37. */
export interface ClassifyPartyRequest {
  readonly schemeCode: string;
  readonly value: string;
  /** Por defecto, hoy. */
  readonly validFrom: string | null;
  /**
   * Con una vigente en el esquema: `true` la termina el día anterior (o corrige su valor si empieza el mismo día); `false` es `409`
   * `party.classification.overlap`.
   */
  readonly replacesCurrent: boolean;
}

/** P-02. */
/**
 * Ubicación propia de la organización en entrada (D-1057): país y, si su escalera territorial lo pide, el lugar del
 * nivel de dirección. `422`: `address.country_unknown`, `address.geo_place.country_mismatch` y
 * `address.geo_place.required` (más `not_found`, `not_active` y `not_address_level` del lugar).
 */
export interface PartyLocationInput {
  readonly countryCode: string;
  readonly placeId?: string | null;
}

export interface RegisterPartyRequest {
  readonly type: PartyType;
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly primaryIdentifier: IdentifierInput;
  readonly roles: readonly RoleInput[];
  /** Opcional (D-1057): sin ella, la organización nace sin ubicación. */
  readonly location?: PartyLocationInput;
}

/**
 * P-04, el comando de datos generales. `location` (D-1057): ausente, no cambia; `null`, se quita; con valor, se
 * reemplaza.
 */
export interface RenamePartyRequest {
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly location?: PartyLocationInput | null;
}

/** Cuerpo opcional de las acciones (`suspend`, `activate`…). */
export interface ReasonRequest {
  readonly reason: string | null;
}

/** P-10, P-15 y R-04. */
export interface EndValidityRequest {
  /** Por defecto, hoy. */
  readonly validTo: string | null;
  readonly reason: string | null;
}

/** P-09. */
export interface AddIdentifierRequest extends IdentifierInput {
  readonly isPrimary: boolean;
  /** Solo con `isPrimary`: vence el primario vigente con `validTo = validFrom − 1 día` (G-570). */
  readonly replacesPrimary: boolean;
}

/** P-19 (y base de P-18). */
export interface EstablishmentInput {
  readonly kindCode: string;
  readonly name: string;
  readonly taxEstablishmentCode: string | null;
  readonly isPrincipal: boolean;
  readonly address: AddressInput;
  /** 0.33.0 (D-074): para qué sirve la dirección. Omitido, no cambia; con valor, reemplaza la lista entera. */
  readonly purposes?: readonly EstablishmentPurpose[];
}

/** P-18. */
export interface OpenEstablishmentRequest extends EstablishmentInput {
  readonly code: string;
}

/** P-19 con una ubicación registrada (0.35.0, ADR-MDM-003): su dirección es la de la ubicación, nunca las dos. */
export interface LocatedEstablishmentInput extends Omit<EstablishmentInput, 'address'> {
  readonly locationId: string;
}

export type PartyEstablishmentInput = EstablishmentInput | LocatedEstablishmentInput;

/** P-18, con su dirección o con una ubicación. */
export type OpenPartyEstablishmentRequest = PartyEstablishmentInput & { readonly code: string };

/** R-02. */
export interface StartRelationshipRequest {
  readonly fromPartyId: string;
  readonly toPartyId: string;
  readonly kindCode: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** R-01. */
export interface RelationshipQuery {
  /** En cualquiera de los dos extremos. */
  readonly partyId: string | null;
  readonly kindCode: string | null;
  readonly currentOnly: boolean;
  readonly page: number;
  readonly pageSize: number;
}

/** X-02. */
export interface LinkExternalReferenceRequest {
  readonly systemCode: string;
  /** Obligatoria solo si el sistema declara instancias (catálogo C-09); si no, `null` (se omite en el cuerpo). */
  readonly systemInstance: string | null;
  readonly externalObjectType: string;
  readonly externalKey: string;
  readonly mdmObjectType: MdmObjectType;
  readonly mdmObjectId: string;
}

/**
 * Clave externa completa de X-01 (`systemCode`, `systemInstance`, `externalObjectType`, `externalKey`): los cuatro
 * datos juntos o ninguno, porque la unicidad (`INV-PTY-13`) es sobre los cuatro. Sirve para «Ver a qué está
 * vinculada» tras un `409` `external_reference.key_duplicate` (UX-MDM-001 §5.6).
 */
export interface ExternalKeyFilter {
  readonly systemCode: string;
  /** `null`: la referencia no tiene instancia. */
  readonly systemInstance: string | null;
  readonly externalObjectType: string;
  readonly externalKey: string;
}

/** X-01. */
export interface ExternalReferenceQuery {
  readonly partyId: string | null;
  readonly mdmObject: { readonly type: MdmObjectType; readonly id: string } | null;
  readonly externalKey: ExternalKeyFilter | null;
  readonly syncStatus: SyncStatus | null;
  /**
   * 0.14.0 (G-763). `false`: solo las referencias sin conciliar con el catálogo de sistemas externos; `true`: solo las
   * conciliadas; omitido: todas. Coincide con el campo `reconciled` de la lectura.
   */
  readonly reconciled?: boolean | undefined;
  readonly page: number;
  readonly pageSize: number;
}

/** Filtros de C-01. */
export interface IdentifierSchemeFilter {
  readonly countryCode: string | null;
  readonly partyType: PartyType | null;
  readonly includeInactive: boolean;
}

/** Filtros de C-02. */
export interface RoleTypeFilter {
  readonly partyType: PartyType | null;
  readonly includeInactive: boolean;
}

/** C-06 (y base de C-05): lo editable de un tipo de rol. */
export interface RoleTypeInput {
  readonly name: string;
  readonly description: string | null;
  /** Dos letras mayúsculas o `null`. */
  readonly unEdifact3035Code: string | null;
  /** Al menos uno, sin repetir. */
  readonly allowedPartyTypes: readonly PartyType[];
  readonly requiresFiscalIdentifier: boolean;
  /** 0.33.0 (D-074): omitida, `STANDING` en el alta y sin cambio en la edición. */
  readonly nature?: RoleNature;
}

/** C-05: el código se normaliza en el servidor y es inmutable y no reutilizable. */
export interface CreateRoleTypeRequest extends RoleTypeInput {
  readonly code: string;
}
