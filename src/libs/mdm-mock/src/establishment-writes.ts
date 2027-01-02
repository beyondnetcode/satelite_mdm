import { ESTABLISHMENT_PURPOSE_CODES, normalizeCode, type CreatedResponse, type EstablishmentInput, type EstablishmentPurpose, type OpenPartyEstablishmentRequest, type PartyEstablishmentInput, type ReasonRequest, type WriteResult } from '@mdm/contracts';
import { resolveAddress } from './address-places.ts';
import { ESTABLISHMENT_KINDS } from './catalogs.ts';
import { assertActive, checkReason, found, optionalText, requireCountry, requireText, writeParty, type MockContext, type PartyPart } from './context.ts';
import { conflict, invalid, unprocessable } from './errors.ts';
import { closeSitesOfEstablishment } from './filling-site-writes.ts';
import { isUsable } from './site-location-writes.ts';
import type { EstablishmentRecord, PartyRecord } from './store.ts';

function establishmentOf(party: PartyRecord, establishmentId: string): EstablishmentRecord {
  return found(party.establishments.find((establishment) => establishment.id === establishmentId));
}

/** Forma del cuerpo de P-18 y P-19 (`400`). */
export function checkInput(input: EstablishmentInput): EstablishmentInput {
  const base = checkBase(input);
  const line1 = requireText('address.line1', input.address.line1, 200, 'address_line1');
  const countryCode = requireCountry('address.countryCode', input.address.countryCode);
  if (input.address.ubigeo !== null && !/^[0-9]{6}$/.test(input.address.ubigeo)) invalid('address.ubigeo', 'validation.ubigeo_invalid');
  // D-054: el ubigeo es el código del INEI; solo cabe en direcciones del Perú.
  if (input.address.ubigeo !== null && countryCode !== 'PE') invalid('address.ubigeo', 'validation.ubigeo_requires_pe');
  const line2 = optionalText('address.line2', input.address.line2, 200, 'address_line2');
  const { geoPlaceId } = input.address;
  if (geoPlaceId !== undefined && geoPlaceId !== null && !UUID.test(geoPlaceId)) invalid('address.geoPlaceId', 'validation.geo_place_id_invalid');
  return { ...input, ...base, address: { ...input.address, line1, line2, countryCode } };
}

/** Lo que no depende de dónde está. */
function checkBase(input: Pick<EstablishmentInput, 'name' | 'taxEstablishmentCode' | 'purposes'>): Pick<EstablishmentInput, 'name' | 'purposes'> {
  const name = requireText('name', input.name, 200, 'name');
  if (input.taxEstablishmentCode !== null && !/^[0-9]{4}$/.test(input.taxEstablishmentCode)) {
    invalid('taxEstablishmentCode', 'validation.tax_establishment_code_invalid');
  }
  return { name, ...checkedPurposes(input.purposes) };
}

/** P-18 y P-19: su dirección o una ubicación, nunca las dos ni ninguna (0.35.0). */
function checkSiteInput(input: PartyEstablishmentInput): PartyEstablishmentInput {
  if (!('locationId' in input)) return checkInput(input);
  if ('address' in input) invalid('locationId', 'validation.address_or_location');
  return { ...input, ...checkBase(input) };
}

/** Dónde queda el establecimiento: su dirección o la de la ubicación. Una inactiva la conserva quien ya la usa. */
function resolveSite(context: MockContext, input: PartyEstablishmentInput, current: EstablishmentRecord | null): Pick<EstablishmentRecord, 'address' | 'locationId'> {
  if (!('locationId' in input)) {
    if (current?.locationId !== undefined) unprocessable('establishment.location_required');
    return { address: resolveAddress(context, input.address, { creating: current === null, current: current?.address ?? null }) };
  }
  return { address: { ...usableSite(context, input.locationId, current).address }, locationId: input.locationId };
}

function usableSite(context: MockContext, locationId: string, current: EstablishmentRecord | null): { readonly address: EstablishmentRecord['address'] } {
  const location = context.store.siteLocations.get(locationId);
  if (location === undefined) return unprocessable('establishment.location_not_found');
  if (current?.locationId !== locationId && !isUsable(location, context.clock.today())) unprocessable('establishment.location_not_usable');
  if (location.address === null) return unprocessable('establishment.location_without_address');
  return { address: location.address };
}

/** Propósitos (D-074): del vocabulario, sin repetir y en su orden canónico. Omitidos, no cambian. */
function checkedPurposes(purposes: readonly EstablishmentPurpose[] | undefined): Pick<EstablishmentInput, 'purposes'> {
  if (purposes === undefined) return {};
  if (purposes.some((item) => !ESTABLISHMENT_PURPOSE_CODES.includes(item.purposeCode))) invalid('purposes', 'validation.purpose_code_invalid');
  if (new Set(purposes.map((item) => item.purposeCode)).size !== purposes.length) invalid('purposes', 'validation.purposes_duplicate');
  return { purposes: ESTABLISHMENT_PURPOSE_CODES.flatMap((code) => purposes.filter((item) => item.purposeCode === code).map(({ purposeCode, isDefault }) => ({ purposeCode, isDefault }))) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** La dirección resuelta en `validate`, que siempre corre antes de `apply`. */
export function stored<T extends object>(resolved: T | null): T {
  if (resolved === null) throw new Error('La dirección se resuelve en validate, antes de apply');
  return resolved;
}

/** `422`: tipo del catálogo, activo y admitido en la primera entrega (sin `WAREHOUSE`, G-547). */
export function checkKind(kindCode: string, currentKindCode: string | null): void {
  const kind = ESTABLISHMENT_KINDS.find((item) => item.code === kindCode && item.isActive);
  if (kind === undefined) return unprocessable('establishment.kind_unknown');
  // Un tipo retirado se rechaza al elegirlo, no al conservarlo en una sede que ya lo tiene (O16).
  if (!kind.isSupported && kindCode !== currentKindCode) unprocessable('establishment.kind_not_supported');
}

/** `INV-PTY-09`: como mucho un principal activo por Party. */
function assertPrincipalFree(party: PartyRecord, exceptId: string | null): void {
  const taken = party.establishments.some((item) => item.id !== exceptId && item.isPrincipal && item.isActive && !item.isClosed);
  if (taken) conflict('establishment.principal_exists');
}

/** `INV-PTY-36` (D-074): como mucho un establecimiento activo por omisión para cada propósito de la Party. */
function assertDefaultPurposesFree(party: PartyRecord, purposes: readonly EstablishmentPurpose[] | undefined, exceptId: string | null): void {
  const wanted = new Set((purposes ?? []).filter((item) => item.isDefault).map((item) => item.purposeCode));
  const taken = party.establishments.some(
    (item) => item.id !== exceptId && item.isActive && !item.isClosed && (item.purposes ?? []).some((purpose) => purpose.isDefault && wanted.has(purpose.purposeCode)),
  );
  if (taken) conflict('establishment.purpose_default_exists');
}

/** Cuándo se le puso su lugar: ahora si cambia; si no, lo que ya se sabía (G-768). */
function placedAt(context: MockContext, site: Pick<EstablishmentRecord, 'address'>, current: EstablishmentRecord | null): Pick<EstablishmentRecord, 'placedAt'> {
  if (site.address.geoPlaceId === (current?.address.geoPlaceId ?? null)) return {};
  return { placedAt: site.address.geoPlaceId === null ? null : context.clock.now() };
}

/** P-18: exige la Party `Active`; `INV-PTY-08` (código único, aunque esté cerrado) e `INV-PTY-09`. */
export function openEstablishment(context: MockContext, partyId: string, request: OpenPartyEstablishmentRequest, ifMatch: number): CreatedResponse {
  const code = normalizeCode(requireText('code', request.code, 100, 'code'));
  const input = checkSiteInput(request);
  const id = context.store.newId();
  let site: ReturnType<typeof resolveSite> | null = null;
  const { version } = writeParty(context, partyId, ifMatch, {
    validate: () => {
      checkKind(input.kindCode, null);
      site = resolveSite(context, input, null);
    },
    apply: (party) => {
      assertActive(party);
      if (party.establishments.some((item) => item.code === code)) conflict('establishment.code_not_unique');
      if (input.isPrincipal) assertPrincipalFree(party, null);
      assertDefaultPurposesFree(party, input.purposes, null);
      party.establishments.push({ id, code, ...input, ...stored(site), ...placedAt(context, stored(site), null), isActive: true, isClosed: false, closedAt: null, closedBy: null });
    },
  });
  return { id, version };
}

/** P-19: el código es inmutable. */
export function changeEstablishment(context: MockContext, part: PartyPart, request: PartyEstablishmentInput, ifMatch: number): WriteResult {
  const input = checkSiteInput(request);
  let site: ReturnType<typeof resolveSite> | null = null;
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => establishmentOf(party, part.id),
    validate: (party) => {
      checkKind(input.kindCode, establishmentOf(party, part.id).kindCode);
      site = resolveSite(context, input, establishmentOf(party, part.id));
    },
    apply: (party) => {
      const establishment = establishmentOf(party, part.id);
      if (establishment.isClosed) conflict('establishment.closed');
      if (input.isPrincipal && establishment.isActive) assertPrincipalFree(party, establishment.id);
      if (establishment.isActive) assertDefaultPurposesFree(party, input.purposes, establishment.id);
      Object.assign(establishment, input, placedAt(context, stored(site), establishment), stored(site));
    },
  });
}

/** P-20 (reversible). */
export function deactivateEstablishment(context: MockContext, part: PartyPart, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => establishmentOf(party, part.id),
    apply: (party) => {
      const establishment = establishmentOf(party, part.id);
      if (establishment.isClosed) conflict('establishment.closed');
      if (!establishment.isActive) conflict('establishment.already_inactive');
      establishment.isActive = false;
    },
  });
}

/** P-21: exige la Party `Active`; reactivar un principal no puede dejar dos principales activos. */
export function reactivateEstablishment(context: MockContext, part: PartyPart, request: ReasonRequest, ifMatch: number): WriteResult {
  checkReason(request.reason);
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => establishmentOf(party, part.id),
    apply: (party) => {
      const establishment = establishmentOf(party, part.id);
      assertActive(party);
      if (establishment.isClosed) conflict('establishment.closed');
      if (establishment.isActive) conflict('establishment.already_active');
      if (establishment.isPrincipal) assertPrincipalFree(party, establishment.id);
      assertDefaultPurposesFree(party, establishment.purposes, establishment.id);
      establishment.isActive = true;
    },
  });
}

/**
 * P-22: cierra (terminal, `INV-PTY-10`). El código no se reutiliza. Cierra también sus lugares de llenado no cerrados y
 * desactiva sus zonas, en la misma escritura (`INV-PTY-22`, PROP-MDM-005).
 */
export function closeEstablishment(context: MockContext, part: PartyPart, ifMatch: number): WriteResult {
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => establishmentOf(party, part.id),
    apply: (party) => {
      const establishment = establishmentOf(party, part.id);
      if (establishment.isClosed) conflict('establishment.closed');
      const now = context.clock.now();
      Object.assign(establishment, { isClosed: true, isActive: false, closedAt: now, closedBy: context.actor });
      closeSitesOfEstablishment(context, part.partyId, establishment.id, now);
    },
  });
}
