import {
  TRADE_FUNCTIONS,
  UNECE_STATUSES,
  normalizeGeoCode,
  type CreatedResponse,
  type RegisterTradeLocationRequest,
  type TradeFunction,
  type UpdateTradeAttributesRequest,
  type WriteResult,
} from '@mdm/contracts';
import { optionalText, requireDate, requireText, type MockContext } from './context.ts';
import { conflict, invalid, unprocessable } from './errors.ts';
import { activePlaceParent, checkPlaceVersion, requireSource } from './geo-writes.ts';
import type { GeoPlaceRecord } from './geo-store.ts';

/*
 * Lugares de comercio exterior a mano (API-MDM-003 §3.6 y §5.5, 0.6.0 y 0.6.1): TL-02 y TL-04 son correcciones
 * puntuales con `geo.approve` y motivo; la carga normal es la importación de UNECE. Orden de evaluación de §2.2:
 * `400` → `404` → `412` → `422` → `409`.
 */

const UN_LOCODE = /^[A-Z]{2}[A-Z2-9]{3}$/;
const IATA = /^[A-Z]{3}$/;

function requireReason(reason: string): string {
  return requireText('reason', reason, 500, 'reason');
}

/** Al menos una función conocida y sin repetir (`400`); la frontera heredada no se asigna a mano (`422`). */
function requireFunctions(functions: readonly TradeFunction[]): readonly TradeFunction[] {
  if (functions.length === 0) invalid('functions', 'validation.functions_required');
  if (functions.some((item) => !TRADE_FUNCTIONS.includes(item)) || new Set(functions).size !== functions.length) invalid('functions', 'validation.function_invalid');
  return functions;
}

function checkFunctions(functions: readonly TradeFunction[]): void {
  if (functions.includes('BORDER_CROSSING')) unprocessable('geo.trade_location.function_deprecated');
}

function requireUneceStatus(value: string): RegisterTradeLocationRequest['uneceStatus'] {
  const status = UNECE_STATUSES.find((item) => item === value);
  return status ?? invalid('uneceStatus', 'validation.unece_status_invalid');
}

function optionalIata(value: string | null): string | null {
  const clean = optionalText('iataCode', value, 3, 'iata_code');
  if (clean !== null && !IATA.test(clean)) invalid('iataCode', 'validation.iata_code_invalid');
  return clean;
}

function isUnLocodeTaken(context: MockContext, unLocode: string): boolean {
  return [...context.store.geoPlaces.values()].some((place) => place.codes.some((code) => code.schemeCode === 'UN-LOCODE' && code.value === unLocode));
}

/** Padre de un lugar de comercio: una división o el país, del mismo país que el UN/LOCODE (§3.6). */
function tradeParent(context: MockContext, parentId: string, unLocode: string): GeoPlaceRecord {
  const parent = activePlaceParent(context, parentId);
  if (parent.type !== 'Country' && parent.type !== 'AdministrativeDivision') unprocessable('geo.place.parent_level_invalid');
  if (parent.countryCode !== unLocode.slice(0, 2)) unprocessable('geo.code.country_mismatch');
  return parent;
}

/** TL-02: nace activo y con `origin: Manual`; el código UN/LOCODE no se reutiliza, aunque su dueño esté inactivo. */
export function registerTradeLocation(context: MockContext, request: RegisterTradeLocationRequest): CreatedResponse {
  const unLocode = normalizeGeoCode(requireText('unLocode', request.unLocode, 5, 'un_locode'));
  const officialName = requireText('officialName', request.officialName, 200, 'place_name');
  const functions = requireFunctions(request.functions);
  const uneceStatus = requireUneceStatus(request.uneceStatus);
  const uneceStatusDate = requireDate('uneceStatusDate', request.uneceStatusDate, context.clock.today());
  const iataCode = optionalIata(request.iataCode);
  requireReason(request.reason);
  const sourceCode = requireSource(context, request.sourceCode);
  const sourceVersion = optionalText('sourceVersion', request.sourceVersion, 50, 'source_version');
  if (!UN_LOCODE.test(unLocode)) unprocessable('geo.code.invalid_format');
  const parent = tradeParent(context, request.parentId, unLocode);
  checkFunctions(functions);
  if (isUnLocodeTaken(context, unLocode)) conflict('geo.code.duplicate');
  const today = context.clock.today();
  const source = { code: sourceCode, version: sourceVersion };
  const internal = { redistribution: 'InternalOnly' as const, attributionText: null };
  const id = context.store.newId();
  const place: GeoPlaceRecord = {
    id,
    type: 'TradeLocation',
    status: 'Active',
    statusHistory: [{ status: 'Active', validFrom: today, validTo: null }],
    countryCode: parent.countryCode,
    level: null,
    levelLabel: null,
    officialName,
    canonicalCode: { schemeCode: 'UN-LOCODE', value: unLocode },
    parentId: parent.id,
    validFrom: today,
    validTo: null,
    version: 1,
    names: [{ nameId: context.store.newId(), name: officialName, languageCode: 'es', kind: 'Official', isPreferred: true, validFrom: today, validTo: null, isCurrent: true, source, license: internal }],
    codes: [{ codeId: context.store.newId(), schemeCode: 'UN-LOCODE', value: unLocode, authority: 'United Nations Economic Commission for Europe', isCanonical: true, validFrom: today, validTo: null, isCurrent: true, source, license: internal }],
    geoReference: null,
    tradeLocation: { unLocode, siteCode: null, siteKind: null, functions: [...functions], uneceStatus, uneceStatusDate, iataCode, usableInTradeDocuments: false, siteCount: 0, origin: 'Manual' },
    successions: [],
    license: internal,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
  context.store.geoPlaces.set(id, place);
  return { id, version: 1 };
}

/** TL-04: cambia funciones, estado UNECE, su fecha e IATA con la versión del lugar. El nombre y el padre van por PL-05 y PL-12. */
export function updateTradeAttributes(context: MockContext, placeId: string, request: UpdateTradeAttributesRequest, ifMatch: number): WriteResult {
  const functions = requireFunctions(request.functions);
  const uneceStatus = requireUneceStatus(request.uneceStatus);
  const iataCode = optionalIata(request.iataCode);
  requireReason(request.reason);
  const place = checkPlaceVersion(context, placeId, ifMatch);
  const trade = place.tradeLocation;
  if (trade === null) return unprocessable('geo.trade_location.not_trade_location');
  if (trade.unLocode === null) return unprocessable('geo.trade_location.not_trade_location');
  checkFunctions(functions);
  const uneceStatusDate = request.uneceStatusDate === null ? trade.uneceStatusDate : requireDate('uneceStatusDate', request.uneceStatusDate, context.clock.today());
  place.tradeLocation = { ...trade, functions: [...functions], uneceStatus, uneceStatusDate, iataCode };
  place.version += 1;
  place.updatedAt = context.clock.now();
  place.updatedBy = context.actor;
  return { version: place.version };
}
