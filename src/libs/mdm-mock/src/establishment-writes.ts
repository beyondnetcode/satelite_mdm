import { ESTABLISHMENT_PURPOSE_CODES, normalizeCode, type CreatedResponse, type EstablishmentInput, type EstablishmentPurpose, type OpenEstablishmentRequest, type ReasonRequest, type WriteResult } from '@mdm/contracts';
import { resolveAddress, type AddressRecord } from './address-places.ts';
import { ESTABLISHMENT_KINDS } from './catalogs.ts';
import { assertActive, checkReason, found, optionalText, requireCountry, requireText, writeParty, type MockContext, type PartyPart } from './context.ts';
import { conflict, invalid, unprocessable } from './errors.ts';
import { closeSitesOfEstablishment } from './filling-site-writes.ts';
import type { EstablishmentRecord, PartyRecord } from './store.ts';

function establishmentOf(party: PartyRecord, establishmentId: string): EstablishmentRecord {
  return found(party.establishments.find((establishment) => establishment.id === establishmentId));
}

/** Forma del cuerpo de P-18 y P-19 (`400`); también la de las sedes propias de un Tenant (T-11, T-12). */
export function checkInput(input: EstablishmentInput): EstablishmentInput {
  const name = requireText('name', input.name, 200, 'name');
  if (input.taxEstablishmentCode !== null && !/^[0-9]{4}$/.test(input.taxEstablishmentCode)) {
    invalid('taxEstablishmentCode', 'validation.tax_establishment_code_invalid');
  }
  const line1 = requireText('address.line1', input.address.line1, 200, 'address_line1');
  const countryCode = requireCountry('address.countryCode', input.address.countryCode);
  if (input.address.ubigeo !== null && !/^[0-9]{6}$/.test(input.address.ubigeo)) invalid('address.ubigeo', 'validation.ubigeo_invalid');
  // D-054: el ubigeo es el código del INEI; solo cabe en direcciones del Perú.
  if (input.address.ubigeo !== null && countryCode !== 'PE') invalid('address.ubigeo', 'validation.ubigeo_requires_pe');
  const line2 = optionalText('address.line2', input.address.line2, 200, 'address_line2');
  const { geoPlaceId } = input.address;
  if (geoPlaceId !== undefined && geoPlaceId !== null && !UUID.test(geoPlaceId)) invalid('address.geoPlaceId', 'validation.geo_place_id_invalid');
  return { ...input, name, address: { ...input.address, line1, line2, countryCode }, ...checkedPurposes(input.purposes) };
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
export function stored(address: AddressRecord | null): AddressRecord {
  if (address === null) throw new Error('La dirección se resuelve en validate, antes de apply');
  return address;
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

/** P-18: exige la Party `Active`; `INV-PTY-08` (código único, aunque esté cerrado) e `INV-PTY-09`. */
export function openEstablishment(context: MockContext, partyId: string, request: OpenEstablishmentRequest, ifMatch: number): CreatedResponse {
  const code = normalizeCode(requireText('code', request.code, 100, 'code'));
  const input = checkInput(request);
  const id = context.store.newId();
  let address: AddressRecord | null = null;
  const { version } = writeParty(context, partyId, ifMatch, {
    validate: () => {
      checkKind(input.kindCode, null);
      address = resolveAddress(context, input.address, { creating: true, current: null });
    },
    apply: (party) => {
      assertActive(party);
      if (party.establishments.some((item) => item.code === code)) conflict('establishment.code_not_unique');
      if (input.isPrincipal) assertPrincipalFree(party, null);
      assertDefaultPurposesFree(party, input.purposes, null);
      party.establishments.push({ id, code, ...input, address: stored(address), isActive: true, isClosed: false, closedAt: null, closedBy: null });
    },
  });
  return { id, version };
}

/** P-19: el código es inmutable. */
export function changeEstablishment(context: MockContext, part: PartyPart, request: EstablishmentInput, ifMatch: number): WriteResult {
  const input = checkInput(request);
  let address: AddressRecord | null = null;
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => establishmentOf(party, part.id),
    validate: (party) => {
      checkKind(input.kindCode, establishmentOf(party, part.id).kindCode);
      address = resolveAddress(context, input.address, { creating: false, current: establishmentOf(party, part.id).address });
    },
    apply: (party) => {
      const establishment = establishmentOf(party, part.id);
      if (establishment.isClosed) conflict('establishment.closed');
      if (input.isPrincipal && establishment.isActive) assertPrincipalFree(party, establishment.id);
      if (establishment.isActive) assertDefaultPurposesFree(party, input.purposes, establishment.id);
      Object.assign(establishment, input, { address: stored(address) });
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
