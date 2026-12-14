import {
  MdmProblemError,
  type PlaceEstablishment,
  type PlaceEstablishmentPage,
  type PlaceEstablishmentQuery,
  type PlaceLinkCandidate,
  type PlaceLinkProposal,
  type PlaceLinkReport,
  type PlaceLinkRequest,
  type PlaceLinkReviewItem,
  type PlaceLinkSkipped,
} from '@mdm/contracts';
import { derivedTexts, hasAddressLadder, UBIGEO_SCHEME } from './address-places.ts';
import { badRequest, conflict, invalid, notFound, unprocessable } from './errors.ts';
import { writeParty, type MockContext } from './context.ts';
import type { GeoPlaceRecord } from './geo-store.ts';
import type { EstablishmentRecord, PartyRecord } from './store.ts';

/*
 * P-23 y P-24 (API-MDM-002 0.9.0, O9): el mismo informe y la misma regla de enlace seguro que mdm-api. Una sede sin
 * lugar de un país con escalera se enlaza sola solo si su ubigeo resuelve a UN lugar activo del nivel de dirección y los
 * nombres que guarda coinciden con los oficiales; todo lo demás va a revisión humana con su motivo.
 */

const MAX_LIMIT = 1000;

interface Unplaced {
  readonly party: PartyRecord;
  readonly establishment: EstablishmentRecord;
}

function normalize(value: string | null): string {
  return (value ?? '').trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleUpperCase('es');
}

function checkLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) invalid('limit', 'validation.limit_invalid');
  return limit;
}

function unplaced(context: MockContext): readonly Unplaced[] {
  return [...context.store.parties.values()]
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .flatMap((party) =>
      party.establishments
        .filter((establishment) => !establishment.isClosed && establishment.address.geoPlaceId === null && hasAddressLadder(context, establishment.address.countryCode))
        .toSorted((a, b) => a.code.localeCompare(b.code))
        .map((establishment) => ({ party, establishment })),
    );
}

function isAddressLevelPlace(context: MockContext, place: GeoPlaceRecord): boolean {
  return context.store.geoCountries.get(place.countryCode)?.schema?.levels.some((level) => level.order === place.level && level.isAddressLevel) ?? false;
}

function candidate(place: GeoPlaceRecord, active: boolean): PlaceLinkCandidate {
  return { id: place.id, officialName: place.officialName, status: active ? 'Active' : 'Inactive' };
}

function row(item: Unplaced): PlaceLinkReviewItem['establishment'] {
  const { party, establishment } = item;
  const { address } = establishment;
  return {
    partyId: party.id,
    partyName: party.legalName,
    establishmentId: establishment.id,
    code: establishment.code,
    name: establishment.name,
    isActive: establishment.isActive,
    countryCode: address.countryCode,
    ubigeo: address.ubigeo,
    department: address.department,
    province: address.province,
    district: address.district,
  };
}

function classify(context: MockContext, item: Unplaced): PlaceLinkProposal | PlaceLinkReviewItem {
  const establishment = row(item);
  const review = (reason: PlaceLinkReviewItem['reason'], candidates: readonly PlaceLinkCandidate[] = []): PlaceLinkReviewItem => ({ establishment, reason, candidates });
  const { ubigeo } = item.establishment.address;
  if (ubigeo === null) return review('ubigeo_missing');
  const found = [...context.store.geoPlaces.values()].filter((place) => place.canonicalCode?.schemeCode === UBIGEO_SCHEME && place.canonicalCode.value === ubigeo && place.countryCode === item.establishment.address.countryCode);
  if (found.length === 0) return review('ubigeo_unknown');
  const active = found.filter((place) => place.status === 'Active' && isAddressLevelPlace(context, place));
  if (active.length === 0) return review('place_not_active', found.map((place) => candidate(place, false)));
  const [only, ...others] = active;
  if (only === undefined) return review('place_not_active');
  if (others.length > 0) return review('ambiguous', active.map((place) => candidate(place, true)));
  const derived = derivedTexts(context.store.geoPlaces, only);
  const { department, province, district } = item.establishment.address;
  const agrees = [
    [department, derived.department],
    [province, derived.province],
    [district, derived.district],
  ].every(([sent, official]) => sent === null || normalize(sent ?? null) === normalize(official ?? null));
  return agrees ? { establishment, place: candidate(only, true) } : review('text_differs', [candidate(only, true)]);
}

function isProposal(value: PlaceLinkProposal | PlaceLinkReviewItem): value is PlaceLinkProposal {
  return 'place' in value;
}

function build(context: MockContext, limit: number): { readonly report: PlaceLinkReport; readonly linkable: readonly PlaceLinkProposal[] } {
  const classified = unplaced(context).map((item) => classify(context, item));
  const linkable = classified.filter(isProposal);
  const review = classified.filter((item): item is PlaceLinkReviewItem => !isProposal(item));
  const report: PlaceLinkReport = {
    dryRun: true,
    totalWithoutPlace: classified.length,
    linkableCount: linkable.length,
    reviewCount: review.length,
    linkedCount: 0,
    linkable: linkable.slice(0, limit),
    review: review.slice(0, limit),
    skipped: [],
  };
  return { report, linkable };
}

/** P-23: solo lectura; los conteos son exactos y las listas se recortan a `limit`. */
export function reportEstablishmentsWithoutPlace(context: MockContext, limit: number): PlaceLinkReport {
  return build(context, checkLimit(limit)).report;
}

/**
 * P-24: sin `apply` es la simulación. Aplicar exige `expectedLinkable` (400) igual al número vigente de enlazables
 * (409 `establishment.place_link_report_changed`) y enlaza solo ésas, cada una subiendo la versión de su Party.
 */
export function linkEstablishmentPlaces(context: MockContext, request: PlaceLinkRequest, limit: number): PlaceLinkReport {
  const checked = checkLimit(limit);
  const { report, linkable } = build(context, checked);
  if (!request.apply) return report;
  if (request.expectedLinkable === null || request.expectedLinkable < 0) invalid('expectedLinkable', 'validation.expected_linkable_required');
  if (request.expectedLinkable !== linkable.length) conflict('establishment.place_link_report_changed');
  const skipped: PlaceLinkSkipped[] = [];
  let linked = 0;
  for (const proposal of linkable) {
    const failure = linkOne(context, proposal);
    if (failure === null) linked += 1;
    else skipped.push({ partyId: proposal.establishment.partyId, establishmentId: proposal.establishment.establishmentId, code: failure });
  }
  return { ...report, dryRun: false, linkedCount: linked, skipped };
}

const MAX_PAGE_LIMIT = 200;
const CURSOR_VERSION = 1;

/** Cursor opaco de P-25: versión del formato, clave de la última fila y huella (el lugar), como en mdm-api. */
function encodeCursor(key: readonly string[], placeId: string): string {
  return btoa(JSON.stringify({ v: CURSOR_VERSION, k: key, f: placeId }));
}

/** La clave de tres partes de un cursor de este lugar y de este formato, o `null`. */
function keyOf(payload: unknown, placeId: string): readonly string[] | null {
  if (typeof payload !== 'object' || payload === null || !('v' in payload) || !('k' in payload) || !('f' in payload)) return null;
  const { v, k, f } = payload;
  return v === CURSOR_VERSION && f === placeId ? textKey(k) : null;
}

/** Una clave de tres textos. */
function textKey(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null;
  const parts: unknown[] = value;
  return parts.length === 3 && parts.every((part): part is string => typeof part === 'string') ? parts : null;
}

/** El contenido del cursor, o `null` si no es base64 ni JSON. */
function payloadOf(cursor: string): unknown {
  try {
    return JSON.parse(atob(cursor));
  } catch {
    // Ilegible: se trata igual que un cursor de otra versión o de otro lugar.
    return null;
  }
}

function decodeCursor(cursor: string, placeId: string): readonly string[] {
  return keyOf(payloadOf(cursor), placeId) ?? badRequest('validation.cursor_invalid');
}

function statusOf(establishment: EstablishmentRecord): PlaceEstablishment['status'] {
  if (establishment.isClosed) return 'closed';
  return establishment.isActive ? 'active' : 'inactive';
}

/** ¿El lugar `placeId` es `start` o uno de sus antecesores? */
function isWithin(context: MockContext, start: GeoPlaceRecord, placeId: string): boolean {
  const visited = new Set<string>();
  for (let current: GeoPlaceRecord | undefined = start; current !== undefined && !visited.has(current.id); current = current.parentId === null ? undefined : context.store.geoPlaces.get(current.parentId)) {
    if (current.id === placeId) return true;
    visited.add(current.id);
  }
  return false;
}

/**
 * P-25: las sedes cuyo lugar es `placeId` o uno de sus descendientes, en cualquier estado, por cursor y con el orden
 * de mdm-api: `(partyCode, code, id)`. `404` si el lugar no existe; `limit` de 1 a 200.
 */
export function listEstablishmentsByPlace(context: MockContext, placeId: string, query: PlaceEstablishmentQuery): PlaceEstablishmentPage {
  if (!context.store.geoPlaces.has(placeId)) notFound();
  if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > MAX_PAGE_LIMIT) unprocessable('validation.limit_out_of_range');
  const after = query.cursor === null ? null : decodeCursor(query.cursor, placeId);
  const rows = [...context.store.parties.values()].flatMap((party) =>
    party.establishments.flatMap((establishment) => {
      const place = establishment.address.geoPlaceId === null ? undefined : context.store.geoPlaces.get(establishment.address.geoPlaceId);
      if (place === undefined || !isWithin(context, place, placeId)) return [];
      const item: PlaceEstablishment = {
        partyId: party.id,
        partyCode: party.code,
        partyName: party.legalName,
        establishmentId: establishment.id,
        code: establishment.code,
        name: establishment.name,
        kindCode: establishment.kindCode,
        status: statusOf(establishment),
        isPrincipal: establishment.isPrincipal,
        placeId: place.id,
        placeName: place.officialName,
      };
      return [{ key: [party.code, establishment.code, establishment.id] as const, item }];
    }),
  );
  const ordered = rows.toSorted((a, b) => compareKeys(a.key, b.key));
  const rest = after === null ? ordered : ordered.filter((row) => compareKeys(row.key, after) > 0);
  const page = rest.slice(0, query.limit);
  const last = page.at(-1);
  const hasMore = rest.length > page.length;
  return { items: page.map((row) => row.item), nextCursor: hasMore && last !== undefined ? encodeCursor(last.key, placeId) : null, hasMore };
}

function compareKeys(a: readonly string[], b: readonly string[]): number {
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index] ?? '';
    const right = b[index] ?? '';
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

/** Enlaza una sede como P-19 (versión y auditoría de su Party); `null` si salió bien, el código del rechazo si no. */
function linkOne(context: MockContext, proposal: PlaceLinkProposal): string | null {
  const { partyId, establishmentId } = proposal.establishment;
  const place = context.store.geoPlaces.get(proposal.place.id);
  const party = context.store.parties.get(partyId);
  const current = party?.establishments.find((item) => item.id === establishmentId);
  if (party === undefined || place === undefined || current === undefined || current.isClosed || current.address.geoPlaceId !== null) return 'establishment.not_found';
  const derived = derivedTexts(context.store.geoPlaces, place);
  try {
    writeParty(context, partyId, party.version, {
      apply: () => {
        current.address = { ...current.address, ...derived, geoPlaceId: place.id };
      },
    });
    return null;
  } catch (error) {
    return error instanceof MdmProblemError ? error.problem.code : 'unknown';
  }
}
