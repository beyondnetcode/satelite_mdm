import { isReconciled, type Establishment, type ExternalReference, type ExternalSystem, type Party, type PartyBusinessUnit, type PartyClassification, type PartyIdentifier, type PartyRelationship, type PartyRole, type PartySummary } from '@mdm/contracts';
import { toAddress } from './address-places.ts';
import { isWithin } from './clock.ts';
import type { GeoCountryRecord, GeoPlaceRecord } from './geo-store.ts';
import { toLocation } from './party-location.ts';
import type { ClassificationRecord, EstablishmentRecord, ExternalReferenceRecord, IdentifierRecord, PartyRecord, RelationshipRecord, RoleRecord, SiteLocationRecord } from './store.ts';

/*
 * Lecturas: copias nuevas de los registros con los campos que el servidor calcula al leer (`isCurrent`).
 * Nada de lo que sale comparte referencias con el almacén.
 */

export function isIdentifierCurrent(identifier: IdentifierRecord, today: string): boolean {
  return isWithin(identifier.validFrom, identifier.validTo, today);
}

/** La vigencia manda sobre el estado: un rol `Active` fuera de sus fechas no es vigente. */
export function isRoleCurrent(role: RoleRecord, today: string): boolean {
  return role.status === 'Active' && isWithin(role.validFrom, role.validTo, today);
}

export function isRelationshipCurrent(relationship: RelationshipRecord, today: string): boolean {
  return relationship.status === 'Active' && isWithin(relationship.validFrom, relationship.validTo, today);
}

/** Activa y sin vencer: vigente hoy o por empezar. */
export function isRelationshipLive(relationship: RelationshipRecord, today: string): boolean {
  return relationship.status === 'Active' && (relationship.validTo === null || relationship.validTo >= today);
}

export function toIdentifier(identifier: IdentifierRecord, today: string): PartyIdentifier {
  return { ...identifier, isCurrent: isIdentifierCurrent(identifier, today) };
}

/** El código y la razón social de la empresa del rol (D-074) se derivan al leer, como en las relaciones. */
export function toRole(role: RoleRecord, today: string, parties: ReadonlyMap<string, PartyRecord>): PartyRole {
  const companyPartyId = role.companyPartyId ?? null;
  const company = companyPartyId === null ? undefined : parties.get(companyPartyId);
  return {
    ...role,
    isCurrent: isRoleCurrent(role, today),
    companyPartyId,
    companyParty: company === undefined ? null : { code: company.code, legalName: company.legalName },
  };
}

export function toClassification(classification: ClassificationRecord, today: string): PartyClassification {
  return { ...classification, isCurrent: isWithin(classification.validFrom, classification.validTo, today) };
}

/** `geoPlace` se deriva al leer del lugar vigente; los textos son la instantánea guardada (§5.5, regla 4). */
export function toEstablishment(establishment: EstablishmentRecord, partyId: string, geography: Pick<PartyGeography, 'places' | 'locations'>): Establishment {
  const { address } = establishment;
  const purposes = (establishment.purposes ?? []).map((purpose) => ({ ...purpose }));
  const location = geography.locations.get(establishment.locationId ?? '');
  return {
    ...establishment,
    partyId,
    purposes,
    address: toAddress(geography.places, address),
    locationId: location?.id ?? null,
    location: location === undefined ? null : { id: location.id, code: location.code, name: location.name },
  };
}

export function currentPrimary(party: PartyRecord, today: string): IdentifierRecord | undefined {
  return party.identifiers.find((identifier) => identifier.isPrimary && isIdentifierCurrent(identifier, today));
}

/** Lo que la ficha deriva al leer: el lugar de cada dirección y la ubicación (D-1057) y la empresa de cada rol (D-074). */
export interface PartyGeography {
  readonly parties: ReadonlyMap<string, PartyRecord>;
  readonly places: ReadonlyMap<string, GeoPlaceRecord>;
  readonly countries: ReadonlyMap<string, GeoCountryRecord>;
  readonly locations: ReadonlyMap<string, SiteLocationRecord>;
}

/** La ficha (P-03). `businessUnits` (PROP-MDM-006 §5.1) lo calcula quien tiene el almacén entero (`partyBusinessUnits`). */
export function toParty(party: PartyRecord, today: string, geography: PartyGeography, businessUnits: readonly PartyBusinessUnit[] = []): Party {
  const { places, countries, parties } = geography;
  return {
    id: party.id,
    type: party.type,
    code: party.code,
    legalName: party.legalName,
    tradeName: party.tradeName,
    status: party.status,
    version: party.version,
    identifiers: party.identifiers.map((identifier) => toIdentifier(identifier, today)),
    roles: party.roles.map((role) => toRole(role, today, parties)),
    establishments: party.establishments.map((establishment) => toEstablishment(establishment, party.id, geography)),
    businessUnits,
    // D-1057: el nombre del país y la ruta se derivan al leer, de la geografía vigente.
    location: toLocation(party.location, countries, places),
    classifications: (party.classifications ?? []).map((item) => toClassification(item, today)),
    createdAt: party.createdAt,
    createdBy: party.createdBy,
    updatedAt: party.updatedAt,
    updatedBy: party.updatedBy,
  };
}

/** `today` es el día en que se evalúa la vigencia (`asOf` de P-01 o hoy); con `includeRoles`, trae todos los roles (0.3.0). */
export function toSummary(party: PartyRecord, today: string, parties: ReadonlyMap<string, PartyRecord>, includeRoles = false): PartySummary {
  const primary = currentPrimary(party, today);
  const currentRoles = new Set(party.roles.filter((role) => isRoleCurrent(role, today)).map((role) => role.roleTypeCode));
  return {
    id: party.id,
    type: party.type,
    code: party.code,
    legalName: party.legalName,
    tradeName: party.tradeName,
    status: party.status,
    primaryIdentifier: primary === undefined ? null : toIdentifier(primary, today),
    currentRoleTypeCodes: [...currentRoles].toSorted(),
    version: party.version,
    updatedAt: party.updatedAt,
    ...(includeRoles ? { roles: party.roles.map((role) => toRole(role, today, parties)) } : {}),
  };
}

/** Código y razón social de cada extremo (0.13.0, G-566); una Party que ya no existe en el mock se muestra con su id. */
export function toRelationship(relationship: RelationshipRecord, today: string, parties: ReadonlyMap<string, PartyRecord>): PartyRelationship {
  const label = (id: string) => ({ code: parties.get(id)?.code ?? id, legalName: parties.get(id)?.legalName ?? id });
  return {
    ...relationship,
    fromParty: label(relationship.fromPartyId),
    toParty: label(relationship.toPartyId),
    isCurrent: isRelationshipCurrent(relationship, today),
  };
}

/** `reconciled` se calcula al leer contra el catálogo (§3.7): dar de alta el sistema que faltaba concilia sin migrar. */
export function toExternalReference(reference: ExternalReferenceRecord, systems: readonly ExternalSystem[]): ExternalReference {
  return { ...reference, reconciled: isReconciled(systems, reference.systemCode, reference.systemInstance, reference.externalObjectType) };
}
